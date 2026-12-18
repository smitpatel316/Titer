/// <reference types="node" />
// Seq 946 (plane28 lane A, Helix 1.1.6 clean-room gap 1) pins: bulk table-data
// export (every table at once — one Excel workbook, or one CSV/TXT per table)
// and the axis number formats Helix 1.1.6 adds (powers of 10, uppercase E),
// on base origin/main d10d9438 (2.8.0), re-fetched at lane start.
// FAIL on base (the bulk API does not exist there; power/scientificE collapse
// to lowercase ".Ne"), PASS on head. Clean controls (single-table CSV/XLSX,
// decimal/scientific tickformats, sheet-name sanitizing, Excel limits) pass
// on both by design — pinned here so the lane cannot silently change them.
//
// Behaviour spec (public Helix v1.1.6 release note, user-visible only — no
// upstream code, text or fixtures consulted): "Export your data: a table, or
// every table of the project at once, as an Excel workbook or CSV" and "Each
// axis can write its numbers in full, as powers of 10 (10⁶) or in E notation
// (1E+6)". Expected Titer behaviour is documented per check below; bulk CSV
// writes one file per table into the chosen folder (a single CSV cannot hold
// named grids), bulk Excel writes one sheet per table into one workbook.
//
// Standalone: `node --import tsx tests/plane28/seq946-gap1.ts`.
import JSZip from "jszip";
import * as mx from "../../src/store/mcp-export";
import * as ph from "../../src/views/graphs/plot-helpers";
import type { GraphOptions, ProjectNode, TableData } from "../../src/store/types";

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail = ""): void {
  if (cond) {
    pass++;
    console.log(`ok   ${name}`);
  } else {
    fail++;
    console.log(`FAIL ${name} ${detail}`);
  }
}
function eq(name: string, got: unknown, want: unknown): void {
  check(name, got === want, `got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);
}
async function throws(name: string, fn: () => unknown, pattern: RegExp): Promise<void> {
  try {
    await fn();
    check(name, false, "did not throw");
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    check(name, pattern.test(msg), `threw ${JSON.stringify(msg)}`);
  }
}

const table = (id: string, name: string, data: TableData): ProjectNode => ({
  id,
  type: "table",
  name,
  tableType: "column",
  parentId: null,
  data,
});
const graph = (id: string, name: string): ProjectNode => ({ id, type: "graph", name, parentId: null });

const doseData: TableData = {
  columns: ["Title", "Ctrl", "Treated"],
  rows: [
    ["R1", "10", "14"],
    ["R2", "11", "15"],
  ],
  excluded: ["1,2"],
};
const state = {
  nodes: {
    t2: table("t2", "Dose", doseData),
    g1: graph("g1", "Graph"),
    t1: table("t1", "Dose", { columns: ["Title", "A"], rows: [["x", "42"]] }),
    t3: table("t3", "DOSE", { columns: ["Title", "B"], rows: [["y", "7"]] }),
  },
  rootOrder: ["t2", "g1", "t1", "t3"],
  childOrder: { t2: [], g1: [], t1: [], t3: [] },
  activeNodeId: "t2",
};

// ── Clean controls (pass on base and head) ────────────────────────────────
eq("sheetName strips Excel-illegal characters", mx.sheetName("A/B:C*D"), "ABCD");
eq("sheetName falls back to Table", mx.sheetName("[]:*?"), "Table");
eq("XLSX_MAX_ROWS is Excel's row limit", mx.XLSX_MAX_ROWS, 1_048_576);
eq("XLSX_MAX_COLUMNS is Excel's column limit", mx.XLSX_MAX_COLUMNS, 16_384);
eq("XLSX_MAX_CELL_CHARS is Excel's cell limit", mx.XLSX_MAX_CELL_CHARS, 32_767);
eq(
  "single-table CSV blanks excluded cells by default",
  mx.tableToCsv(doseData),
  "Title,Ctrl,Treated\nR1,10,14\nR2,11,",
);
eq("decimal tickformat keeps fixed places", ph.numberTickformat({ format: "decimal", decimals: 3 }), ".3f");
eq("scientific tickformat is lowercase e", ph.numberTickformat({ format: "scientific", decimals: 2 }), ".2e");
eq("automatic tickformat is Plotly's own", ph.numberTickformat({ format: "auto" }), undefined);
eq("absent tickformat is Plotly's own", ph.numberTickformat(undefined), undefined);

async function sheetXmls(bytes: Uint8Array): Promise<{ workbook: string; sheets: string[] }> {
  const zip = await JSZip.loadAsync(bytes);
  const workbook = (await zip.file("xl/workbook.xml")!.async("string")) ?? "";
  const names = [...workbook.matchAll(/<sheet name="([^"]+)"/g)].map((m) => m[1]);
  const sheets: string[] = [];
  for (let i = 1; i <= names.length; i++)
    sheets.push((await zip.file(`xl/worksheets/sheet${i}.xml`)!.async("string")) ?? "");
  return { workbook, sheets };
}

async function main(): Promise<void> {
  // ── Bulk planner (new on head) ──────────────────────────────────────────
  const planExportAllData = (mx as Record<string, unknown>).planExportAllData as
    | ((s: unknown, o: unknown) => {
        items: { id: string; name: string; sheetName: string; fileName: string }[];
        skipped: { id: string; name: string; reason: string }[];
        format: string;
        singleFile: boolean;
        combinedFileName: string | null;
      })
    | undefined;
  if (typeof planExportAllData !== "function") {
    check("planExportAllData exists", false, "(missing on this build)");
  } else {
    const xlsxPlan = planExportAllData(state, { format: "xlsx" });
    eq("xlsx plan is one file", xlsxPlan.singleFile, true);
    eq("xlsx plan default combined name", xlsxPlan.combinedFileName, "All tables.xlsx");
    eq(
      "xlsx plan keeps sidebar order, tables only",
      xlsxPlan.items.map((i) => i.id).join(","),
      "t2,t1,t3",
    );
    eq(
      "sheet names deduped, case-insensitively",
      xlsxPlan.items.map((i) => i.sheetName).join("|"),
      "Dose|Dose (2)|DOSE (3)",
    );
    const named = planExportAllData(state, { format: "xlsx", combinedFileName: "Proj" });
    eq("combined name gains .xlsx", named.combinedFileName, "Proj.xlsx");
    const csvPlan = planExportAllData(state, { format: "csv" });
    eq("csv plan is per-file", csvPlan.singleFile, false);
    eq("csv plan has no combined name", csvPlan.combinedFileName, null);
    eq(
      "csv file names deduped like sheets",
      csvPlan.items.map((i) => i.fileName).join("|"),
      "Dose.csv|Dose (2).csv|DOSE (3).csv",
    );
    // A 31-unit sheet name and its dedupe suffix stay within Excel's limit.
    const long = "A".repeat(40);
    const longState = {
      nodes: {
        a: table("a", long, { columns: ["Title", "A"], rows: [["r", "1"]] }),
        b: table("b", long, { columns: ["Title", "A"], rows: [["r", "2"]] }),
      },
      rootOrder: ["a", "b"],
      childOrder: { a: [], b: [] },
      activeNodeId: "a",
    };
    const longPlan = planExportAllData(longState, { format: "xlsx" });
    check("long sheet name cut to 31 units", longPlan.items[0].sheetName.length === 31, longPlan.items[0].sheetName);
    check(
      "deduped long sheet name still fits 31 with suffix",
      longPlan.items[1].sheetName.length <= 31 && longPlan.items[1].sheetName.endsWith(" (2)"),
      longPlan.items[1].sheetName,
    );
    // An Excel-oversize table is skipped by name in the plan, not fatal.
    const wide = {
      nodes: {
        ok: table("ok", "Ok", { columns: ["Title", "A"], rows: [["r", "1"]] }),
        big: table("big", "Big", {
          columns: ["Title", ...Array.from({ length: mx.XLSX_MAX_COLUMNS }, () => "c")],
          rows: [Array.from({ length: mx.XLSX_MAX_COLUMNS + 1 }, () => "1")],
        }),
      },
      rootOrder: ["ok", "big"],
      childOrder: { ok: [], big: [] },
      activeNodeId: "ok",
    };
    const widePlan = planExportAllData(wide, { format: "xlsx" });
    eq("oversize table left out of xlsx plan", widePlan.items.map((i) => i.id).join(","), "ok");
    check(
      "oversize skip names the column limit",
      widePlan.skipped.length === 1 && /columns/i.test(widePlan.skipped[0].reason),
      JSON.stringify(widePlan.skipped),
    );
    const wideCsv = planExportAllData(wide, { format: "csv" });
    eq("csv plan keeps the wide table", wideCsv.items.length, 2);
    await throws(
      "plan with no tables throws plainly",
      () => planExportAllData({ nodes: { g1: graph("g1", "G") }, rootOrder: ["g1"], childOrder: { g1: [] } }, { format: "csv" }),
      /no data tables/i,
    );
    await throws(
      "plan rejects an unknown format plainly",
      () => planExportAllData(state, { format: "pdf" }),
      /format/i,
    );
  }

  // ── Bulk workbook serializer (new on head) ──────────────────────────────
  const tablesToXlsx = (mx as Record<string, unknown>).tablesToXlsx as
    | ((t: { sheetName: string; data: TableData }[], s?: string, o?: unknown) => Promise<Uint8Array>)
    | undefined;
  if (typeof tablesToXlsx !== "function") {
    check("tablesToXlsx exists", false, "(missing on this build)");
  } else {
    const bytes = await tablesToXlsx([
      { sheetName: "Dose", data: doseData },
      { sheetName: "Second", data: { columns: ["Title", "A"], rows: [["x", "42"]] } },
    ]);
    const { workbook, sheets } = await sheetXmls(bytes);
    check("workbook lists both sheets", /name="Dose"/.test(workbook) && /name="Second"/.test(workbook), workbook);
    eq("two worksheet parts written", sheets.length, 2);
    check("second sheet writes numbers as numbers", sheets[1].includes("<v>42</v>"), sheets[1].slice(0, 300));
    check("header row is text", sheets[0].includes(">Ctrl</t>"), sheets[0].slice(0, 300));
    check("excluded cell stays blank in sheet", !sheets[0].includes("<v>15</v>"), sheets[0].slice(0, 400));
    await throws("bulk workbook refuses an empty table list", () => tablesToXlsx([]), /no tables/i);
    await throws(
      "bulk workbook refuses an over-long cell",
      () => tablesToXlsx([{ sheetName: "Big", data: { columns: ["Title", "A"], rows: [["r", "x".repeat(32_768)]] } }]),
      /Excel cell holds at most/i,
    );
    await throws(
      "bulk workbook refuses too many columns, naming the sheet",
      () =>
        tablesToXlsx([
          {
            sheetName: "Wide",
            data: {
              columns: ["Title", ...Array.from({ length: mx.XLSX_MAX_COLUMNS }, () => "c")],
              rows: [Array.from({ length: mx.XLSX_MAX_COLUMNS + 1 }, () => "1")],
            },
          },
        ]),
      /Wide.*columns|columns.*Wide/i,
    );
    // Sanitizing can collide distinct names ("A/B" and "AB" both → "AB"):
    // the serializer dedupes so Excel never sees two sheets with one name.
    const collide = await sheetXmls(
      await tablesToXlsx([
        { sheetName: "A/B", data: { columns: ["Title", "A"], rows: [["r", "1"]] } },
        { sheetName: "AB", data: { columns: ["Title", "A"], rows: [["r", "2"]] } },
      ]),
    );
    check(
      "serializer dedupes names that collide after sanitizing",
      /name="AB"/.test(collide.workbook) && /name="AB \(2\)"/.test(collide.workbook),
      collide.workbook,
    );
    // The one-at-a-time serializer is untouched: one sheet, table's name.
    const single = await sheetXmls(await mx.tableToXlsx(doseData, "Dose Groups"));
    check("single-table xlsx still one sheet", single.sheets.length === 1 && /name="Dose Groups"/.test(single.workbook), single.workbook);
  }

  // ── Bulk batch runner (new on head) ─────────────────────────────────────
  const runExportAllDataBatch = (mx as Record<string, unknown>).runExportAllDataBatch as
    | ((s: unknown, o: unknown, d: unknown) => Promise<{
        exported: { id: string; name: string; path: string }[];
        skipped: { id: string; name: string; reason: string }[];
        failed: { id: string; name: string; error: string }[];
        exported_count: number;
        skipped_count: number;
        failed_count: number;
        combined_path?: string;
      }>)
    | undefined;
  if (typeof runExportAllDataBatch !== "function") {
    check("runExportAllDataBatch exists", false, "(missing on this build)");
  } else {
    const writes = new Map<string, string | Uint8Array>();
    const io = {
      writeFile: async (path: string, data: string | Uint8Array) => {
        writes.set(path, data);
      },
    };
    const csvOut = await runExportAllDataBatch(state, { folder: "/out", format: "csv" }, { io });
    eq("csv batch exports every table", csvOut.exported_count, 3);
    eq("csv batch combined_path unset", csvOut.combined_path, undefined);
    check(
      "csv files land in the folder, deduped",
      writes.has("/out/Dose.csv") && writes.has("/out/Dose (2).csv") && writes.has("/out/DOSE (3).csv"),
      [...writes.keys()].join(","),
    );
    eq("csv file content matches the single-table serializer", writes.get("/out/Dose.csv"), mx.tableToCsv(doseData));
    const xlsxOut = await runExportAllDataBatch(state, { folder: "/out", format: "xlsx", combinedFileName: "Proj" }, { io });
    eq("xlsx batch reports one workbook", xlsxOut.combined_path, "/out/Proj.xlsx");
    eq("xlsx batch counts every included table", xlsxOut.exported_count, 3);
    check("xlsx batch wrote exactly the workbook", writes.has("/out/Proj.xlsx"));
    const { sheets } = await sheetXmls(writes.get("/out/Proj.xlsx") as Uint8Array);
    eq("xlsx batch workbook holds three sheets", sheets.length, 3);
    // A cell past Excel's limit skips only its own table; the rest export.
    const cellState = {
      nodes: {
        ok: table("ok", "Ok", { columns: ["Title", "A"], rows: [["r", "1"]] }),
        big: table("big", "Bigcell", { columns: ["Title", "A"], rows: [["r", "x".repeat(32_768)]] }),
      },
      rootOrder: ["ok", "big"],
      childOrder: { ok: [], big: [] },
      activeNodeId: "ok",
    };
    const cellOut = await runExportAllDataBatch(cellState, { folder: "/out", format: "xlsx" }, { io });
    eq("over-long cell table skipped, batch continues", cellOut.exported_count, 1);
    check(
      "cell skip reason names the limit",
      cellOut.skipped.length === 1 && /cell/i.test(cellOut.skipped[0].reason),
      JSON.stringify(cellOut.skipped),
    );
    // One failed CSV write is listed; siblings still export.
    const flaky = {
      writeFile: async (path: string, data: string | Uint8Array) => {
        if (path.includes("Dose (2)")) throw new Error("disk full (simulated)");
        writes.set(path, data);
      },
    };
    const flakyOut = await runExportAllDataBatch(state, { folder: "/out", format: "csv" }, { io: flaky });
    eq("failed write does not stop the batch", flakyOut.exported_count, 2);
    eq("failed write is listed once", flakyOut.failed_count, 1);
    await throws(
      "batch refuses an empty folder",
      () => runExportAllDataBatch(state, { folder: "  ", format: "csv" }, { io }),
      /folder/i,
    );
    const txtOut = await runExportAllDataBatch(state, { folder: "/out", format: "txt" }, { io });
    eq("txt batch exports every table", txtOut.exported_count, 3);
    check("txt file uses the tab serializer", String(writes.get("/out/Dose.txt")).includes("\t"));
  }

  // ── Axis number formats: powers of 10 + uppercase E (new on head) ───────
  const numberExponentformat = (ph as Record<string, unknown>).numberExponentformat as
    | ((f: unknown) => string | undefined)
    | undefined;
  if (typeof numberExponentformat !== "function") {
    check("numberExponentformat exists", false, "(missing on this build)");
  } else {
    eq("power picks Plotly's power exponent format", numberExponentformat({ format: "power" }), "power");
    eq("scientificE picks Plotly's E exponent format", numberExponentformat({ format: "scientificE" }), "E");
    eq("decimal has no exponent format", numberExponentformat({ format: "decimal", decimals: 2 }), undefined);
    eq("scientific keeps the tickformat path", numberExponentformat({ format: "scientific", decimals: 2 }), undefined);
    eq("power needs no tickformat", ph.numberTickformat({ format: "power" } as never), undefined);
    eq("scientificE needs no tickformat", ph.numberTickformat({ format: "scientificE" } as never), undefined);
  }
  const lay = (extra: Record<string, unknown>) => ({
    layout: { xaxis: { type: "linear", exponentformat: "none", tickformat: ".9f", ...extra } },
  });
  const figPower = lay({});
  ph.applyNumberFormats(figPower as never, { xNumberFormat: { format: "power", decimals: 2 } } as GraphOptions);
  const xPower = (figPower.layout as Record<string, Record<string, unknown>>).xaxis;
  eq("linear power axis takes exponentformat power", xPower.exponentformat, "power");
  check("linear power axis drops the tickformat", !("tickformat" in xPower), JSON.stringify(xPower));
  const figE = lay({});
  ph.applyNumberFormats(figE as never, { xNumberFormat: { format: "scientificE", decimals: 2 } } as GraphOptions);
  const xE = (figE.layout as Record<string, Record<string, unknown>>).xaxis;
  eq("linear E axis takes exponentformat E", xE.exponentformat, "E");
  check("linear E axis drops the tickformat", !("tickformat" in xE), JSON.stringify(xE));
  const figDec = lay({ exponentformat: "power" });
  ph.applyNumberFormats(figDec as never, { xNumberFormat: { format: "decimal", decimals: 3 } } as GraphOptions);
  const xDec = (figDec.layout as Record<string, Record<string, unknown>>).xaxis;
  eq("decimal axis keeps its tickformat", xDec.tickformat, ".3f");
  // Log axes relabel their listed powers in the chosen format (seq 404 path).
  const logFig = (fmt: unknown) => {
    const fig = { layout: { yaxis: { type: "log", tickvals: [100, 10_000_000] } } };
    ph.applyNumberFormats(fig as never, { yNumberFormat: fmt } as GraphOptions);
    return (fig.layout.yaxis as unknown as { ticktext: string[] }).ticktext;
  };
  eq("log E labels use uppercase E", logFig({ format: "scientificE", decimals: 2 }).join("|"), "1.00E+2|1.00E+7");
  eq("log power labels write plain then powers", logFig({ format: "power" }).join("|"), "100|10<sup>7</sup>");
  eq("log decimal labels keep fixed places", logFig({ format: "decimal", decimals: 1 }).join("|"), "100.0|10000000.0");
}

await main();
console.log(`\nplane28/seq946-gap1: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);

