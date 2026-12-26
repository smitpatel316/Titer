// `.prism` writer tests — plan prism-format-work, regression test C-06
// (round-trip .prism → .hlx → .prism) plus the writer's identity rules.
//
//   C-06  tables cell-identical, analyses present with identical parameters
//   W3    the written file is honestly Titer's: fresh UUIDs, createdBy Titer,
//         no graphs/layouts, no results.json
//   W4    a minimal one-table project writes exactly the required entries
//   W5    (superseded by W15, seq 162): a Nested table used to refuse the
//         whole write; it now writes as a Column table (see W15).
//
// `npm test` runs this after tests/prism.ts. The demo file lives in
// tests/testdata/prism/ (a copy of the public prism2R demo — Mansi's files
// are never test material).
/// <reference types="node" />
import { readFile } from "node:fs/promises";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
import { convertPrism } from "../src/lib/prism";
import { formatWriteReport, writePrism } from "../src/lib/prism-write";
import { formatPzfxWriteReport, writePzfx } from "../src/lib/pzfx-write";
import { writeLossReport } from "../src/lib/import-loss-summary";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const DEMO = join(HERE, "testdata", "prism", "prism2R-demo_dataset.prism");

let failures = 0;
let checks = 0;
function check(name: string, ok: boolean, detail: string) {
  checks++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name} — ${detail}`);
  if (!ok) failures++;
}

const input = await readFile(DEMO);
const zip = await JSZip.loadAsync(input);
const { project } = await convertPrism(new Uint8Array(input), "prism2R-demo_dataset.prism");
const tables = project.rootOrder.map((id) => project.nodes[id]).filter((n) => n?.type === "table");
const analyses = Object.values(project.nodes).filter((n) => n.type === "analysis");

// W1+W2 (C-06): round-trip .prism → .hlx → .prism on the demo file — tables
// cell-identical, analyses present with identical parameters.
{
  const written = await writePrism(project, "1.0.7");
  const back = await convertPrism(written.bytes, "round-trip.prism");
  const backTables = back.project.rootOrder.map((id) => back.project.nodes[id]).filter((n) => n?.type === "table");
  const tablesIdentical =
    backTables.length === tables.length &&
    backTables.every((t, i) => JSON.stringify(t.data) === JSON.stringify(tables[i].data));
  check("W1 round-trip tables", tablesIdentical, `${backTables.length} tables, cell-identical in order`);
  const backAnalyses = Object.values(back.project.nodes).filter((n) => n.type === "analysis");
  const paramsMatch = (a: (typeof analyses)[number]) => {
    const b = backAnalyses.find((x) => x.name === a.name);
    if (!b || b.analysisType !== a.analysisType) return false;
    return JSON.stringify(b.analysisParams ?? null) === JSON.stringify(a.analysisParams ?? null);
  };
  check(
    "W2 round-trip analyses",
    backAnalyses.length === analyses.length && analyses.every(paramsMatch),
    `${backAnalyses.length} nodes: ${backAnalyses.map((a) => `${a.name} (${a.analysisType})`).join("; ")}`,
  );
  // W3: the written file is honestly Titer's — fresh UUIDs, createdBy Titer,
  // no graphs/layouts, no results.json (Titer stores params, never results).
  const writtenZip = await JSZip.loadAsync(written.bytes);
  const writtenDoc = JSON.parse((await writtenZip.file("document.json")!.async("string")) as string) as {
    createdBy?: { name?: string; version?: string };
    formatVersion?: string;
  };
  const writtenPaths = Object.keys(writtenZip.files);
  const sourceUuids = new Set(
    Object.keys(zip.files)
      .map((p) => /^data\/sheets\/([^/]+)\//.exec(p)?.[1] ?? /^analyses\/([^/]+)\//.exec(p)?.[1])
      .filter((u): u is string => !!u),
  );
  const writtenUuids = new Set(
    writtenPaths
      .map((p) => /^data\/sheets\/([^/]+)\//.exec(p)?.[1] ?? /^analyses\/([^/]+)\//.exec(p)?.[1])
      .filter((u): u is string => !!u),
  );
  const uuidsFresh = [...writtenUuids].every((u) => !sourceUuids.has(u));
  check(
    "W3 written file identity",
    writtenDoc.createdBy?.name === "Titer" &&
      writtenDoc.createdBy?.version === "1.0.7" &&
      writtenDoc.formatVersion === "1-4-1" &&
      uuidsFresh &&
      !writtenPaths.some((p) => p.startsWith("graphs/") || p.startsWith("layouts/")) &&
      !writtenPaths.some((p) => p.endsWith("results.json")),
    `createdBy ${writtenDoc.createdBy?.name} ${writtenDoc.createdBy?.version}, format ${writtenDoc.formatVersion}, ${writtenUuids.size} fresh UUIDs, ${writtenPaths.length} entries`,
  );
  // W6: the demo's info sheet round-trips — written as `info/<uid>/sheet.json`
  // and listed in document.json's sheets.info, and read back as the same
  // info node with the same constants.
  const writtenInfoPaths = writtenPaths.filter((p) => p.startsWith("info/") && p.endsWith("sheet.json"));
  const writtenInfoDoc =
    writtenInfoPaths.length === 1
      ? (JSON.parse((await writtenZip.file(writtenInfoPaths[0])!.async("string")) as string) as {
          "@class"?: string;
          title?: string;
          notesText?: string;
          constants?: { name?: string; value?: string }[];
        })
      : null;
  const backInfos = Object.values(back.project.nodes).filter((n) => n.type === "info");
  const sourceInfo = Object.values(project.nodes).find((n) => n.type === "info");
  // Constant ids are fresh per import, so the round-trip compares name/value pairs only.
  const pairs = (n: (typeof backInfos)[number] | undefined) =>
    JSON.stringify((n?.info?.constants ?? []).map((c) => [c.name, c.value]));
  check(
    "W6 round-trip info sheet",
    written.report.infoSheets.join(", ") === "Project info 1" &&
      writtenInfoPaths.length === 1 &&
      writtenInfoDoc?.["@class"] === "InfoSheet" &&
      writtenInfoDoc?.title === "Project info 1" &&
      (writtenDoc as { sheets?: { info?: string[] } }).sheets?.info?.length === 1 &&
      backInfos.length === 1 &&
      backInfos[0].name === "Project info 1" &&
      pairs(backInfos[0]) === pairs(sourceInfo),
    `written ${writtenInfoPaths.length} info sheet.json; back: ${backInfos.map((i) => i.name).join(", ")}`,
  );
  // W4: a minimal one-table project writes exactly the required entries.
  const minimal = await writePrism(
    {
      nodes: {
        table_1: {
          id: "table_1",
          type: "table",
          name: "Minimal",
          parentId: null,
          tableType: "column",
          data: {
            columns: ["Title", "A"],
            rows: [
              [null, "1"],
              [null, "2"],
            ],
          },
        },
      },
      rootOrder: ["table_1"],
      childOrder: { table_1: [] },
      activeNodeId: "table_1",
    },
    "1.0.7",
  );
  const minimalPaths = Object.values((await JSZip.loadAsync(minimal.bytes)).files)
    .filter((f) => !f.dir)
    .map((f) => f.name)
    .sort();
  const minimalOk =
    minimalPaths.filter((p) => p === "document.json").length === 1 &&
    minimalPaths.filter((p) => p.startsWith("data/sheets/")).length === 1 &&
    minimalPaths.filter((p) => p.startsWith("data/tables/")).length === 2 &&
    minimalPaths.filter((p) => p.startsWith("data/sets/")).length === 1 &&
    minimalPaths.length === 5;
  check("W4 minimal file", minimalOk, minimalPaths.join(", "));
  // W15 (seq 162): nested/multiple tables write as Column tables — the
  // whole write no longer fails when a project holds one, values and column
  // names survive verbatim, and the report discloses the type change. The
  // fixtures are generated, never Mansi's files. The nested table uses the
  // valid "Group:Subgroup:R1" shape (2 groups x 2 subgroups x 2 reps) with
  // row titles and one excluded cell; the multiple table holds plain
  // variable columns. Round-trip contract: columns + rows + excluded cells
  // identical; the table comes back as Column (its groups/replicates/
  // subgroups metadata has nowhere to live in a Column table), and the
  // nested t test attached to it is registered as not written.
  const nestedData = {
    columns: ["Title", "A:S1:R1", "A:S1:R2", "A:S2:R1", "A:S2:R2", "B:S1:R1", "B:S1:R2", "B:S2:R1", "B:S2:R2"],
    rows: [
      ["Day 1", "10", "11", "12", "13", "20", "21", "22", "23"],
      ["Day 2", "14", "15", "16", "17", "24", "25", "26", "27"],
    ],
    groups: 2,
    subgroups: 2,
    replicates: 2,
    excluded: ["0,1"],
  };
  const multiData = {
    columns: ["Title", "Age", "Weight", "Score"],
    rows: [
      [null, "34", "72.5", "88"],
      [null, "29", "68.0", "91"],
    ],
  };
  const seq162Project = {
    nodes: {
      t_nested: {
        id: "t_nested",
        type: "table",
        name: "Nested data",
        parentId: null,
        tableType: "nested",
        data: nestedData,
      },
      t_multi: {
        id: "t_multi",
        type: "table",
        name: "Multi var",
        parentId: null,
        tableType: "multiple",
        data: multiData,
      },
      t_col: {
        id: "t_col",
        type: "table",
        name: "Plain",
        parentId: null,
        tableType: "column",
        data: { columns: ["Title", "C"], rows: [[null, "5"]] },
      },
      a_nested_t: {
        id: "a_nested_t",
        type: "analysis",
        name: "Nested t test",
        parentId: "t_nested",
        analysisType: "nested-t-test",
        analysisParams: {},
      },
    },
    rootOrder: ["t_nested", "t_multi", "t_col"],
    childOrder: { t_nested: ["a_nested_t"], t_multi: [], t_col: [], a_nested_t: [] },
    activeNodeId: "t_nested",
  };
  const seq162Written = await writePrism(seq162Project as never, "1.0.7");
  const seq162Zip = await JSZip.loadAsync(seq162Written.bytes);
  const seq162Sheets = new Map<string, { format?: string; "@class"?: string }>();
  for (const p of Object.keys(seq162Zip.files)) {
    if (!p.startsWith("data/sheets/") || !p.endsWith("sheet.json") || seq162Zip.files[p].dir) continue;
    const d = JSON.parse(await seq162Zip.file(p)!.async("string")) as {
      title?: string;
      table?: { format?: string; "@class"?: string };
    };
    if (d.title) seq162Sheets.set(d.title, d.table ?? {});
  }
  const seq162Back = await convertPrism(seq162Written.bytes, "seq162-round-trip.prism");
  const seq162BackTables = seq162Back.project.rootOrder
    .map((id) => seq162Back.project.nodes[id])
    .filter((n) => n?.type === "table");
  const backByName = (name: string) => seq162BackTables.find((t) => t.name === name);
  const nestedBack = backByName("Nested data");
  const multiBack = backByName("Multi var");
  const seq162Warnings = seq162Written.report.issues.filter((i) => i.severity === "warning").map((i) => i.message);
  check(
    "W15a nested table writes as Column, values verbatim (seq 162)",
    seq162Sheets.get("Nested data")?.format === "column" &&
      seq162Sheets.get("Nested data")?.["@class"] === "DataTable" &&
      nestedBack?.tableType === "column" &&
      JSON.stringify(nestedBack?.data?.columns) === JSON.stringify(nestedData.columns) &&
      JSON.stringify(nestedBack?.data?.rows) === JSON.stringify(nestedData.rows) &&
      JSON.stringify(nestedBack?.data?.excluded ?? []) === JSON.stringify(nestedData.excluded),
    `back type ${nestedBack?.tableType}, columns ${JSON.stringify(nestedBack?.data?.columns)}, excluded ${JSON.stringify(nestedBack?.data?.excluded)}`,
  );
  check(
    "W15b multiple table writes as multivariable, values verbatim (seq 162, sweep 161)",
    seq162Sheets.get("Multi var")?.format === "multivariable" &&
      multiBack?.tableType === "multiple" &&
      JSON.stringify(multiBack?.data?.columns) === JSON.stringify(multiData.columns) &&
      JSON.stringify(multiBack?.data?.rows) === JSON.stringify(multiData.rows),
    `back type ${multiBack?.tableType}, columns ${JSON.stringify(multiBack?.data?.columns)}`,
  );
  check(
    "W15c mixed project writes all three tables (seq 162)",
    JSON.stringify(seq162Written.report.tables) === JSON.stringify(["Nested data", "Multi var", "Plain"]) &&
      seq162BackTables.length === 3,
    `written: ${seq162Written.report.tables.join(", ")}; back: ${seq162BackTables.map((t) => t.name).join(", ")}`,
  );
  check(
    "W15d flattening is disclosed in the report, naming each table (seq 162)",
    seq162Warnings.some(
      (m) => m.includes("“Nested data”") && m.includes("Nested table") && m.includes("Column table"),
    ) &&
      !seq162Warnings.some((m) => m.includes("“Multi var”")) &&
      !seq162Warnings.some((m) => m.includes("“Plain”")),
    seq162Warnings.join(" | "),
  );
  check(
    "W15e nested t test is registered, not written (seq 162)",
    seq162Written.report.analysesNotWritten.some(
      (s) => s.startsWith("Nested t test") && s.includes("nested-t-test"),
    ),
    seq162Written.report.analysesNotWritten.join(" | "),
  );
  // W17 (seq 303): a Nested table whose columns form uniform replicate
  // groups ("Group A_1"… — the shape the reader produces from a real
  // nested file, and the shape the 1.8.0 re-proof gate builds) writes as
  // format "nested" with replicatesCount, mirroring the grouped mapping
  // and the verified syn-nested-a layout (one y_replicates dataset per
  // group, one replicate range per run). The fixture is generated, never
  // Mansi's files. A nested table whose columns do NOT form uniform
  // replicate groups (the W15 "A:S1:R1" shape) still flattens to Column
  // with the warning — W15a/W15d pin that fallback.
  const nested303Data = {
    columns: ["Title", "Group A_1", "Group A_2", "Group A_3", "Group B_1", "Group B_2", "Group B_3"],
    rows: [
      ["Subject 1", "19.5628", "20.9799", "20.4958", "27.258", "29.1169", "26.0203"],
      ["Subject 2", "18.7037", "20.7438", "20.1286", "27.3459", "25.4777", "26.6056"],
      ["Subject 3", "22.2965", "17.7747", "20.2864", "27.9999", "27.2516", "25.6835"],
      ["Subject 4", "20.5919", "23.5256", "18.599", "27.0333", "26.5249", "28.8154"],
      ["Subject 5", null, null, null, null, null, null],
      ["Subject 6", null, null, null, null, null, null],
      ["Subject 7", null, null, null, null, null, null],
      ["Subject 8", null, null, null, null, null, null],
    ],
    groups: 2,
    subgroups: 3,
    replicates: 3,
    excluded: ["0,1"],
  };
  const seq303Project = {
    nodes: {
      t_nested303: {
        id: "t_nested303",
        type: "table",
        name: "Nested 303",
        parentId: null,
        tableType: "nested",
        data: nested303Data,
      },
    },
    rootOrder: ["t_nested303"],
    childOrder: { t_nested303: [] },
    activeNodeId: "t_nested303",
  };
  const seq303Written = await writePrism(seq303Project as never, "1.0.7");
  const seq303Zip = await JSZip.loadAsync(seq303Written.bytes);
  const seq303SheetPath = Object.keys(seq303Zip.files).find(
    (p) => p.startsWith("data/sheets/") && p.endsWith("sheet.json") && !seq303Zip.files[p].dir,
  )!;
  const seq303Sheet = JSON.parse(await seq303Zip.file(seq303SheetPath)!.async("string")) as {
    title?: string;
    table?: {
      format?: string;
      dataFormat?: string;
      replicatesCount?: number;
      dataSets?: string[];
      "@class"?: string;
      rowTitlesDataSet?: string;
    };
  };
  type Seq303Set = {
    format?: string;
    title?: string;
    "replicate ranges"?: {
      range?: string;
      replicate?: { firstRow?: number; lastRow?: number; cellAttributes?: { rows?: string; attributes?: string[] }[] };
    }[];
  };
  const seq303Sets: Seq303Set[] = [];
  for (const uid of seq303Sheet.table?.dataSets ?? []) {
    seq303Sets.push(JSON.parse(await seq303Zip.file(`data/sets/${uid}.json`)!.async("string")) as Seq303Set);
  }
  const groupA303 = seq303Sets.find((s) => s.title === "Group A");
  const groupB303 = seq303Sets.find((s) => s.title === "Group B");
  check(
    "W17a nested table writes format nested + replicatesCount 3 (seq 303)",
    seq303Sheet.table?.format === "nested" &&
      seq303Sheet.table?.dataFormat === "y_replicates" &&
      seq303Sheet.table?.replicatesCount === 3 &&
      seq303Sheet.table?.["@class"] === "DataTable" &&
      (seq303Sheet.table?.dataSets?.length ?? 0) === 2 &&
      !!seq303Sheet.table?.rowTitlesDataSet &&
      groupA303?.format === "y_replicates" &&
      groupB303?.format === "y_replicates" &&
      JSON.stringify(groupA303?.["replicate ranges"]?.map((r) => r.range)) === JSON.stringify(["0", "1~2"]) &&
      JSON.stringify(groupB303?.["replicate ranges"]?.map((r) => r.range)) === JSON.stringify(["0~2"]) &&
      (groupA303?.["replicate ranges"]?.every((r) => r.replicate?.firstRow === 0 && r.replicate?.lastRow === 3) ??
        false) &&
      (groupB303?.["replicate ranges"]?.every((r) => r.replicate?.firstRow === 0 && r.replicate?.lastRow === 3) ??
        false),
    `format ${seq303Sheet.table?.format}/${seq303Sheet.table?.dataFormat}/rc=${seq303Sheet.table?.replicatesCount}; A ranges ${JSON.stringify(groupA303?.["replicate ranges"]?.map((r) => r.range))}, B ranges ${JSON.stringify(groupB303?.["replicate ranges"]?.map((r) => r.range))}`,
  );
  check(
    "W17b nested excluded cell rides the split replicate range (seq 303)",
    JSON.stringify(groupA303?.["replicate ranges"]?.[0]?.replicate?.cellAttributes) ===
      JSON.stringify([{ rows: "0", attributes: ["EXCLUDED"] }]) &&
      (groupA303?.["replicate ranges"]?.[1]?.replicate?.cellAttributes ?? []).length === 0 &&
      (groupB303?.["replicate ranges"]?.[0]?.replicate?.cellAttributes ?? []).length === 0,
    `A[0] attrs ${JSON.stringify(groupA303?.["replicate ranges"]?.[0]?.replicate?.cellAttributes)}, A[1] attrs ${JSON.stringify(groupA303?.["replicate ranges"]?.[1]?.replicate?.cellAttributes)}, B[0] attrs ${JSON.stringify(groupB303?.["replicate ranges"]?.[0]?.replicate?.cellAttributes)}`,
  );
  const seq303Back = await convertPrism(seq303Written.bytes, "seq303-round-trip.prism");
  const seq303BackTables = seq303Back.project.rootOrder
    .map((id) => seq303Back.project.nodes[id])
    .filter((n) => n?.type === "table");
  const back303 = seq303BackTables.find((t) => t.name === "Nested 303");
  check(
    "W17c nested round-trips verbatim; reader still maps nested to Column (seq 303)",
    back303?.tableType === "column" &&
      JSON.stringify(back303?.data?.columns) === JSON.stringify(nested303Data.columns) &&
      JSON.stringify(back303?.data?.rows) === JSON.stringify(nested303Data.rows) &&
      JSON.stringify(back303?.data?.excluded ?? []) === JSON.stringify(nested303Data.excluded),
    `back type ${back303?.tableType}, columns ${JSON.stringify(back303?.data?.columns)}, excluded ${JSON.stringify(back303?.data?.excluded)}`,
  );
  check(
    "W17d no Column-flattening warning for a genuine nested table (seq 303)",
    !seq303Written.report.issues.some((i) => i.message.includes("Nested 303") && i.message.includes("Column table")),
    seq303Written.report.issues.map((i) => i.message).join(" | ") || "(no issues)",
  );
  // W7 (BUG-9): a mixed-format xy table round-trips with its MEAN/SD/N
  // names intact. The writer groups Ya/Yb into y_sd_n datasets but the
  // "XX error" column is y_single, so the table-level dataFormat is
  // y_single — the reader must name subcolumns from each dataset's own
  // format, or Ya_MEAN/Ya_SD/Ya_N come back as Ya_1/Ya_2/Ya_3.
  const sdnColumns = ["Title", "XX", "XX error", "Ya_MEAN", "Ya_SD", "Ya_N", "Yb_MEAN", "Yb_SD", "Yb_N"];
  const sdnWritten = await writePrism(
    {
      nodes: {
        table_1: {
          id: "table_1",
          type: "table",
          name: "Data 1",
          parentId: null,
          tableType: "xy",
          data: {
            columns: sdnColumns,
            rows: [
              ["A", "1", "2", "100", "50", "5", "1", "10", "4"],
              ["B", "2", "3", "90", "60", "6", "2", "9", "3"],
              ["C", "3", "4", "80", "70", "7", "3", "8", "2"],
            ],
          },
        },
      },
      rootOrder: ["table_1"],
      childOrder: { table_1: [] },
      activeNodeId: "table_1",
    },
    "1.0.7",
  );
  const sdnBack = await convertPrism(sdnWritten.bytes, "sdn-round-trip.prism");
  const sdnTable = Object.values(sdnBack.project.nodes).find((n) => n?.type === "table" && n.name === "Data 1");
  check(
    "W7 mixed-format MEAN/SD/N round-trip",
    JSON.stringify(sdnTable?.data?.columns) === JSON.stringify(sdnColumns),
    `back: ${JSON.stringify(sdnTable?.data?.columns)}`,
  );
  // W8 (BUG-10): excluded cells survive a .prism round-trip, written in
  // real Prism's own representation — `cellAttributes` EXCLUDED entries
  // on the replicate — with `y_replicates` ranges split where
  // per-subcolumn exclusion patterns differ (Ya_1+Ya_2 excluded at row
  // 1, Yb_1 excluded but Yb_2 live: Yb must become ranges "0" and "1",
  // not one "0~1" range with EXCLUDED row 1). The column table covers
  // the non-replicates (`replicates` array) branch.
  const bug10Project = {
    nodes: {
      table_1: {
        id: "table_1",
        type: "table",
        name: "Data 1",
        parentId: null,
        tableType: "xy",
        data: {
          columns: ["Title", "XX", "Ya_1", "Ya_2", "Yb_1", "Yb_2"],
          rows: [
            ["A", "1.", "80.", "50.", "1.", "8."],
            ["B", "2.", "90.", "60.", "2.", "9."],
            ["C", "3.", "70.", "40.", "3.", "7."],
          ],
          excluded: ["1,2", "1,3", "1,4"],
        },
      },
      table_2: {
        id: "table_2",
        type: "table",
        name: "Col",
        parentId: null,
        tableType: "column",
        data: {
          columns: ["Title", "C"],
          rows: [
            [null, "5"],
            [null, "6"],
          ],
          excluded: ["1,1"],
        },
      },
    },
    rootOrder: ["table_1", "table_2"],
    childOrder: { table_1: [], table_2: [] },
    activeNodeId: "table_1",
  };
  const bug10Written = await writePrism(bug10Project as never, "1.0.7");
  const bug10Zip = await JSZip.loadAsync(bug10Written.bytes);
  const setsByTitle = new Map<string, Record<string, unknown>>();
  for (const p of Object.keys(bug10Zip.files)) {
    if (!p.startsWith("data/sets/") || bug10Zip.files[p].dir) continue;
    const d = JSON.parse(await bug10Zip.file(p)!.async("string")) as Record<string, unknown>;
    setsByTitle.set(String(d.title), d);
  }
  const ya = setsByTitle.get("Ya") as {
    "replicate ranges"?: { range?: string; replicate?: { cellAttributes?: unknown[] } }[];
  };
  const yb = setsByTitle.get("Yb") as {
    "replicate ranges"?: { range?: string; replicate?: { cellAttributes?: unknown[] } }[];
  };
  const cset = setsByTitle.get("C") as { replicates?: { cellAttributes?: unknown[] }[] };
  check(
    "W8 writer emits Prism EXCLUDED cellAttributes",
    JSON.stringify(ya?.["replicate ranges"]) ===
      JSON.stringify([
        {
          range: "0~1",
          replicate: {
            "@class": "DriverReplicate",
            valueType: "real",
            commonAttributes: ["NUMERIC"],
            decimalsLength: 1,
            significantDigitsCount: 7,
            lastRow: 2,
            firstRow: 0,
            cellAttributes: [{ rows: "1", attributes: ["EXCLUDED"] }],
          },
        },
      ]) &&
      (yb?.["replicate ranges"]?.length ?? 0) === 2 &&
      yb?.["replicate ranges"]?.[0]?.range === "0" &&
      (yb?.["replicate ranges"]?.[0]?.replicate?.cellAttributes?.length ?? 0) === 1 &&
      yb?.["replicate ranges"]?.[1]?.range === "1" &&
      (yb?.["replicate ranges"]?.[1]?.replicate?.cellAttributes?.length ?? 0) === 0 &&
      JSON.stringify(cset?.replicates?.[0]?.cellAttributes) ===
        JSON.stringify([{ rows: "1", attributes: ["EXCLUDED"] }]),
    `Ya ${JSON.stringify(ya?.["replicate ranges"])}; Yb ${JSON.stringify(yb?.["replicate ranges"])}; C ${JSON.stringify(cset?.replicates)}`,
  );
  const bug10Back = await convertPrism(bug10Written.bytes, "bug10-round-trip.prism");
  const bug10BackTables = bug10Back.project.rootOrder
    .map((id) => bug10Back.project.nodes[id])
    .filter((n) => n?.type === "table");
  const backExcluded = (name: string) => bug10BackTables.find((t) => t.name === name)?.data?.excluded ?? [];
  check(
    "W8 .prism round-trip preserves exclusions",
    JSON.stringify(backExcluded("Data 1")) === JSON.stringify(["1,2", "1,3", "1,4"]) &&
      JSON.stringify(backExcluded("Col")) === JSON.stringify(["1,1"]),
    `Data 1 ${JSON.stringify(backExcluded("Data 1"))}; Col ${JSON.stringify(backExcluded("Col"))}`,
  );
  // W9: a project with no exclusions writes no cellAttributes anywhere —
  // the common case keeps its exact previous output shape.
  const cleanWritten = await writePrism(
    {
      nodes: {
        table_1: {
          id: "table_1",
          type: "table",
          name: "Clean",
          parentId: null,
          tableType: "column",
          data: { columns: ["Title", "A", "B_1", "B_2"], rows: [[null, "1", "2", "3"]] },
        },
      },
      rootOrder: ["table_1"],
      childOrder: { table_1: [] },
      activeNodeId: "table_1",
    },
    "1.0.7",
  );
  const cleanZip = await JSZip.loadAsync(cleanWritten.bytes);
  let cellAttrs = 0;
  for (const p of Object.keys(cleanZip.files)) {
    if (!p.endsWith(".json") || cleanZip.files[p].dir) continue;
    if ((await cleanZip.file(p)!.async("string")).includes("cellAttributes")) cellAttrs++;
  }
  check("W9 no exclusions, no cellAttributes", cellAttrs === 0, `${cellAttrs} file(s) mention cellAttributes`);
  // W10: duplicate group names stay two datasets (BUG-1/BUG-3) — the writer
  // groups by runs, not by name, so the second "Group" set isn't merged
  // into the first with its values shifted.
  const dupData = {
    columns: ["Title", "Group:Y1", "Group:Y2", "Group:Y1", "Group:Y2"],
    rows: [["r1", "1", "2", "3", "4"]],
    groups: 2,
    replicates: 2,
  };
  const dupWritten = await writePrism(
    {
      nodes: {
        table_1: {
          id: "table_1",
          type: "table",
          name: "Dup groups",
          parentId: null,
          tableType: "grouped",
          data: dupData,
        },
      },
      rootOrder: ["table_1"],
      childOrder: { table_1: [] },
      activeNodeId: "table_1",
    },
    "1.0.7",
  );
  const dupBack = await convertPrism(dupWritten.bytes, "dup-groups.prism");
  const dupTable = Object.values(dupBack.project.nodes).find((n) => n?.type === "table");
  check(
    "W10 duplicate groups round-trip",
    JSON.stringify(dupTable?.data) === JSON.stringify(dupData),
    `back columns: ${JSON.stringify(dupTable?.data?.columns)}`,
  );
  // W11 (BUG-20): every written data sheet's table carries "@class" —
  // real Prism 11.2.0 dispatches on it and dereferences it unconditionally,
  // so omitting it crashes Prism on open (SIGSEGV in NSDocument init).
  // Real Prism files write "XYDataTable" for xy/survival tables and
  // "DataTable" for column/grouped/contingency.
  const classProject = {
    nodes: {
      t_col: {
        id: "t_col",
        type: "table",
        name: "Col",
        parentId: null,
        tableType: "column",
        data: { columns: ["Title", "A", "B"], rows: [[null, "1", "2"]] },
      },
      t_xy: {
        id: "t_xy",
        type: "table",
        name: "XY",
        parentId: null,
        tableType: "xy",
        data: { columns: ["Title", "X", "Y_1", "Y_2"], rows: [[null, "0.1", "10", "11"]] },
      },
      t_surv: {
        id: "t_surv",
        type: "table",
        name: "Surv",
        parentId: null,
        tableType: "survival",
        data: { columns: ["Title", "Time", "GrpA", "GrpB"], rows: [[null, "0", "100", "90"]] },
      },
      t_grouped: {
        id: "t_grouped",
        type: "table",
        name: "Grouped",
        parentId: null,
        tableType: "grouped",
        data: {
          columns: ["Title", "G1:Y1", "G1:Y2", "G2:Y1", "G2:Y2"],
          rows: [[null, "1", "2", "3", "4"]],
        },
      },
      t_cont: {
        id: "t_cont",
        type: "table",
        name: "Cont",
        parentId: null,
        tableType: "contingency",
        data: { columns: ["Title", "A", "B"], rows: [[null, "5", "6"]] },
      },
    },
    rootOrder: ["t_col", "t_xy", "t_surv", "t_grouped", "t_cont"],
    childOrder: { t_col: [], t_xy: [], t_surv: [], t_grouped: [], t_cont: [] },
    activeNodeId: "t_col",
  };
  const classWritten = await writePrism(classProject as never, "1.0.7");
  const classZip = await JSZip.loadAsync(classWritten.bytes);
  const classByTitle = new Map<string, unknown>();
  for (const p of Object.keys(classZip.files)) {
    if (!p.startsWith("data/sheets/") || !p.endsWith("sheet.json") || classZip.files[p].dir) continue;
    const d = JSON.parse(await classZip.file(p)!.async("string")) as {
      title?: string;
      table?: { "@class"?: string };
    };
    if (d.title) classByTitle.set(d.title, d.table?.["@class"]);
  }
  const expectedClasses: [string, string][] = [
    ["Col", "DataTable"],
    ["XY", "XYDataTable"],
    ["Surv", "XYDataTable"],
    ["Grouped", "DataTable"],
    ["Cont", "DataTable"],
  ];
  check(
    "W11 tables carry @class (BUG-20)",
    expectedClasses.every(([title, cls]) => classByTitle.get(title) === cls),
    [...classByTitle.entries()].map(([t, c]) => `${t}=${String(c)}`).join(", "),
  );
  // W12 (seq 175, regression on 1.6.2): every written info sheet carries
  // selectedCellsRange — real Prism 11.2.0 dereferences it unconditionally
  // on open, so omitting it crashes Prism (EXC_BAD_ACCESS / SIGSEGV,
  // KERN_INVALID_ADDRESS at 0x0, thread 0 in NSDocument
  // initWithContentsOfURL). Bisection (Nov 18, 24 files in real Prism):
  // selectedCellsRange-only variant opens clean; uiState-only still
  // crashes; experimentDate / trailing empty constant / notesText all
  // exonerated. Value is the real-Prism default: cells (0,0)–(0,0).
  const infoProject = {
    nodes: {
      t_info: {
        id: "t_info",
        type: "table",
        name: "T",
        parentId: null,
        tableType: "column",
        data: { columns: ["Title", "A"], rows: [[null, "1"]] },
      },
      i_full: {
        id: "i_full",
        type: "info",
        name: "Project info 1",
        parentId: null,
        info: { notes: "notes\r\n", constants: [{ name: "Experiment ID", value: "E1" }] },
      },
      i_bare: { id: "i_bare", type: "info", name: "Project info 2", parentId: null },
    },
    rootOrder: ["t_info", "i_full", "i_bare"],
    childOrder: { t_info: [], i_full: [], i_bare: [] },
    activeNodeId: "t_info",
  };
  const infoWritten = await writePrism(infoProject as never, "1.0.7");
  const infoZip = await JSZip.loadAsync(infoWritten.bytes);
  const infoRanges: string[] = [];
  for (const p of Object.keys(infoZip.files)) {
    if (!p.startsWith("info/") || !p.endsWith("sheet.json") || infoZip.files[p].dir) continue;
    const d = JSON.parse(await infoZip.file(p)!.async("string")) as {
      title?: string;
      selectedCellsRange?: unknown;
    };
    infoRanges.push(`${d.title ?? "?"}:${JSON.stringify(d.selectedCellsRange)}`);
  }
  const expectedRange = JSON.stringify({
    endCell: { row: 0, column: 0 },
    startCell: { row: 0, column: 0 },
  });
  check(
    "W12 info sheets carry selectedCellsRange (seq 175)",
    infoRanges.length === 2 && infoRanges.every((r) => r.endsWith(expectedRange)),
    infoRanges.join("; ") || "no info sheets written",
  );
  // W13 (seq 247): every written analysis sheet loads in real Prism 11.2.0.
  // Proven by bisection in real Prism (Nov 18): numeric input idx →
  // "damaged or truncated" (J6); missing sheet identity → SIGSEGV on load
  // (L1/L2); constants version 1 (number) → "damaged or truncated" (L3);
  // missing initialValueRules → "Cannot open file… structure has been
  // corrupted" (M1/P2). Pre-fix FAIL: the old writer emitted numeric idx,
  // title-keyed (colliding) uids, no sheet identity, version 1, and rules
  // only for 4PL-x.
  const w13Written = await writePrism(project, "1.0.7");
  const w13Zip = await JSZip.loadAsync(w13Written.bytes);
  const dataSetUids = new Set<string>();
  for (const p of Object.keys(w13Zip.files)) {
    if (!p.startsWith("data/sets/") || !p.endsWith(".json") || w13Zip.files[p].dir) continue;
    const d = JSON.parse(await w13Zip.file(p)!.async("string")) as { uid?: string };
    if (d.uid) dataSetUids.add(d.uid);
  }
  const w13Problems: string[] = [];
  // Positional letter of every written dataset within its parent table
  // (A…Z, then AA, AB…): real Prism writes the dataset's TABLE letter,
  // not its ordinal within the analysis's input list — verified across
  // the public .prism corpus (2021/2021 inputs match positional, 139
  // decisive for positional, 0 for ordinal; e.g. an analysis taking only
  // a table's 2nd dataset writes input 0 idx "B"). The old check here
  // asserted input i → letter(i), which contradicts that: the demo's
  // Treated-only NLREG (params.y "Treated", dataset position 1) must
  // write idx "B", and the R2-26 writer does. Same lettering as the
  // writer's datasetLetterIdx, duplicated so the check stays independent.
  const w13LetterIdx = (i: number): string => {
    let n = i + 1;
    let s = "";
    while (n > 0) {
      const r = (n - 1) % 26;
      s = String.fromCharCode(65 + r) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  };
  const w13DatasetLetter = new Map<string, string>();
  for (const p of Object.keys(w13Zip.files)) {
    if (!p.startsWith("data/sheets/") || !p.endsWith("/sheet.json") || w13Zip.files[p].dir) continue;
    const d = JSON.parse(await w13Zip.file(p)!.async("string")) as { table?: { dataSets?: string[] } };
    (d.table?.dataSets ?? []).forEach((uid, pos) => w13DatasetLetter.set(uid, w13LetterIdx(pos)));
  }
  let w13Nlreg = 0;
  let w13Survival = 0;
  let w13Mtt = 0;
  const w13FenIDs = new Set<number>();
  for (const p of Object.keys(w13Zip.files)) {
    if (!p.startsWith("analyses/") || !p.endsWith("/sheet.json") || w13Zip.files[p].dir) continue;
    const dirUid = p.split("/")[1];
    const sheet = JSON.parse(await w13Zip.file(p)!.async("string")) as {
      uid?: string;
      fenID?: number;
      $id?: string;
      minRequiredVersion?: { major?: number; minor?: number; subminor?: number; build?: number };
      analysisClass?: string;
      inputDataSets?: { uid?: string; idx?: unknown }[];
    };
    const params = JSON.parse(
      await w13Zip.file(`analyses/${dirUid}/parameters.json`)!.async("string"),
    ) as {
      $id?: string;
      version?: unknown;
      content?: { model?: { equation?: { parameters?: string[]; initialValueRules?: Record<string, { value: number; rule: string }> } } };
    };
    const constants = JSON.parse(
      await w13Zip.file(`analyses/${dirUid}/constants.json`)!.async("string"),
    ) as { version?: unknown };
    const isNlreg = sheet.analysisClass === "NONLINEAR_REGRESSION";
    const isMtt = sheet.analysisClass === "MULTIPLE_TWO_SAMPLE_TESTS";
    if (isNlreg) w13Nlreg++;
    else if (sheet.analysisClass === "SURVIVAL") w13Survival++;
    else if (isMtt) w13Mtt++;
    if (sheet.uid !== dirUid) w13Problems.push(`${dirUid}: sheet uid ${sheet.uid ?? "?"} != dir`);
    // Seq 289: fenID is sheet position, not a per-class constant — every
    // analysis sheet gets a distinct one (2+ MTT analyses sharing fenID 0
    // crash Prism 11.2.0 on Results navigation, live-proven Dec 4, 2026).
    if (typeof sheet.fenID !== "number") w13Problems.push(`${dirUid}: fenID ${JSON.stringify(sheet.fenID)}`);
    else if (w13FenIDs.has(sheet.fenID)) w13Problems.push(`${dirUid}: duplicate fenID ${sheet.fenID}`);
    else w13FenIDs.add(sheet.fenID);
    if (sheet.$id !== "analyses/sheet.schema.json") w13Problems.push(`${dirUid}: sheet $id ${sheet.$id ?? "?"}`);
    const mrv = sheet.minRequiredVersion;
    const wantMrv = isNlreg ? "8.2.0.0" : isMtt ? "10.0.0.0" : "0.0.0.0";
    if (`${mrv?.major}.${mrv?.minor}.${mrv?.subminor}.${mrv?.build}` !== wantMrv)
      w13Problems.push(`${dirUid}: MRV ${JSON.stringify(mrv)}`);
    const expectedParamsId = isNlreg
      ? "analyses/nonlinear_regression/parameters.schema.json"
      : isMtt
        ? "analyses/multiple_two_sample_tests/parameters.schema.json"
        : "analyses/survival/parameters.schema.json";
    if (params.$id !== expectedParamsId) w13Problems.push(`${dirUid}: params $id ${params.$id ?? "?"}`);
    if (params.version !== "0.0.0") w13Problems.push(`${dirUid}: params version ${JSON.stringify(params.version)}`);
    if (constants.version !== "0.0.0") w13Problems.push(`${dirUid}: constants version ${JSON.stringify(constants.version)}`);
    const inputs = sheet.inputDataSets ?? [];
    const seenUids = new Set<string>();
    inputs.forEach((inp, i) => {
      // idx is the input dataset's positional letter in its parent table
      // (see the w13DatasetLetter note above), not letter(i).
      if (typeof inp.idx !== "string" || inp.idx !== w13DatasetLetter.get(inp.uid ?? ""))
        w13Problems.push(`${dirUid}: input ${i} idx ${JSON.stringify(inp.idx)}`);
      if (!inp.uid || !dataSetUids.has(inp.uid)) w13Problems.push(`${dirUid}: input ${i} uid not a dataset`);
      if (inp.uid && seenUids.has(inp.uid)) w13Problems.push(`${dirUid}: duplicate input uid ${inp.uid}`);
      if (inp.uid) seenUids.add(inp.uid);
    });
    if (isNlreg) {
      const eq = params.content?.model?.equation;
      const rules = eq?.initialValueRules ?? {};
      const ruleKeys = Object.keys(rules).sort();
      const paramKeys = [...(eq?.parameters ?? [])].sort();
      if (JSON.stringify(ruleKeys) !== JSON.stringify(paramKeys))
        w13Problems.push(`${dirUid}: rules ${ruleKeys.join(",")} != params ${paramKeys.join(",")}`);
      if (dirUid && eq?.parameters?.includes("IC50")) {
        // 4PL-x rules are verbatim from the real demo file.
        if (rules.Bottom?.rule !== "*YMIN" || rules.Top?.rule !== "*YMAX" || rules.IC50?.rule !== "X_AT_YMID")
          w13Problems.push(`${dirUid}: 4PL-x rules not the real values`);
      }
    }
  }
  check(
    "W13a analysis sheets carry Prism identity (seq 247)",
    w13Problems.length === 0 && w13Nlreg >= 1 && w13Survival >= 1,
    `${w13Nlreg} NLREG + ${w13Survival} survival + ${w13Mtt} MTT; ${w13Problems.join("; ") || "all identity fields exact"}`,
  );
  // W13b: duplicate titles stay distinct inputs — an xy table with two "Y"
  // columns (the seq 247 F0 case: three "Y" datasets collapsed to one uid
  // by the title-keyed map) writes two inputs with distinct positional
  // uids and letter idx A/B, and the one-phase-decay equation carries
  // initialValueRules (P2-proven: Y0 *YMAX, Plateau *YMIN, K *YMAX).
  const dupXYWritten = await writePrism(
    {
      nodes: {
        t_xy: {
          id: "t_xy",
          type: "table",
          name: "XY dup",
          parentId: null,
          tableType: "xy",
          data: { columns: ["Title", "X", "Y", "Y"], rows: [["r1", "0", "1", "2"], ["r2", "1", "3", "4"]] },
        },
        a_opd: {
          id: "a_opd",
          type: "analysis",
          name: "One phase decay",
          parentId: "t_xy",
          analysisType: "nonlinear-regression",
          analysisParams: { model: "one-phase-decay" },
        },
      },
      rootOrder: ["t_xy"],
      childOrder: { t_xy: ["a_opd"], a_opd: [] },
      activeNodeId: "t_xy",
    },
    "1.0.7",
  );
  const dupXYZip = await JSZip.loadAsync(dupXYWritten.bytes);
  const dupXYProblems: string[] = [];
  const dupXYSetUids = new Set<string>();
  for (const p of Object.keys(dupXYZip.files)) {
    if (!p.startsWith("data/sets/") || !p.endsWith(".json") || dupXYZip.files[p].dir) continue;
    const d = JSON.parse(await dupXYZip.file(p)!.async("string")) as { uid?: string };
    if (d.uid) dupXYSetUids.add(d.uid);
  }
  let dupXYInputs: { uid?: string; title?: string; idx?: unknown }[] = [];
  let dupXYRules: Record<string, { value: number; rule: string }> = {};
  for (const p of Object.keys(dupXYZip.files)) {
    if (!p.startsWith("analyses/") || !p.endsWith("/sheet.json") || dupXYZip.files[p].dir) continue;
    const dirUid = p.split("/")[1];
    const sheet = JSON.parse(await dupXYZip.file(p)!.async("string")) as {
      inputDataSets?: { uid?: string; title?: string; idx?: unknown }[];
    };
    dupXYInputs = sheet.inputDataSets ?? [];
    const params = JSON.parse(
      await dupXYZip.file(`analyses/${dirUid}/parameters.json`)!.async("string"),
    ) as { content?: { model?: { equation?: { initialValueRules?: Record<string, { value: number; rule: string }> } } } };
    dupXYRules = params.content?.model?.equation?.initialValueRules ?? {};
  }
  if (dupXYInputs.length !== 2) dupXYProblems.push(`${dupXYInputs.length} inputs, want 2`);
  if (dupXYInputs[0]?.idx !== "A" || dupXYInputs[1]?.idx !== "B")
    dupXYProblems.push(`idx ${JSON.stringify(dupXYInputs.map((i) => i.idx))}`);
  if (dupXYInputs[0]?.uid === dupXYInputs[1]?.uid) dupXYProblems.push("inputs share one uid");
  if (!dupXYInputs.every((i) => i.uid && dupXYSetUids.has(i.uid))) dupXYProblems.push("input uid not a dataset");
  if (Object.keys(dupXYRules).sort().join(",") !== "K,Plateau,Y0")
    dupXYProblems.push(`rules ${Object.keys(dupXYRules).join(",")}`);
  if (dupXYRules.Y0?.rule !== "*YMAX" || dupXYRules.Plateau?.rule !== "*YMIN" || dupXYRules.K?.rule !== "*YMAX")
    dupXYProblems.push("one-phase-decay rules not the P2-proven values");
  // W14 (seq 289): grouped tables with unequal replicates per row write
  // replicate ranges by row occupancy, not one range spanning all rows.
  // "Paired" mirrors copy_2's paired tables (WT 3 replicates, SKG 7,
  // plus a wholly-blank row): subcols 0–2 are occupied in rows 0–1, so
  // range "0~2" gets firstRow 0, lastRow 1; subcols 3–6 only in row 1,
  // so "3~6" gets firstRow 1, lastRow 1 — the blank row must NOT extend
  // the span. "WT-only" mirrors the WT-only copies (SKG row entirely
  // blank): "0~2" gets [0, 0] and the wholly-blank "3~6" gets the
  // sentinel firstRow -1, lastRow -1. The old writer emitted one "0~6"
  // [0, lastRow] range for both — 32 of 58 grouped ranges in copy_2
  // violated Prism's invariant and Prism 11 refuses the file. Also pins
  // the row-titles replicate (one string DriverReplicate, firstRow 0,
  // lastRow <last>) and distinct info fenIDs (0, 2 — the original's
  // pattern), both fixed in the same pass. Generated fixtures only —
  // Mansi's files are repro-only, never test material.
  const seq289Project = {
    nodes: {
      t_paired: {
        id: "t_paired",
        type: "table",
        name: "Paired",
        parentId: null,
        tableType: "grouped",
        data: {
          columns: ["Title", "Cond:Y1", "Cond:Y2", "Cond:Y3", "Cond:Y4", "Cond:Y5", "Cond:Y6", "Cond:Y7"],
          rows: [
            ["WT", "1.23", "0.8", "0.57", null, null, null, null],
            ["SKG", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6", "2.7"],
            [null, null, null, null, null, null, null, null],
          ],
        },
      },
      t_wtonly: {
        id: "t_wtonly",
        type: "table",
        name: "WT-only",
        parentId: null,
        tableType: "grouped",
        data: {
          columns: ["Title", "Cond:Y1", "Cond:Y2", "Cond:Y3", "Cond:Y4", "Cond:Y5", "Cond:Y6", "Cond:Y7"],
          rows: [
            ["WT", "1.23", "0.8", "0.57", null, null, null, null],
            ["SKG", null, null, null, null, null, null, null],
          ],
        },
      },
      i_1: { id: "i_1", type: "info", name: "Project info 1", parentId: null },
      i_2: { id: "i_2", type: "info", name: "*Project info 1", parentId: null },
    },
    rootOrder: ["t_paired", "t_wtonly", "i_1", "i_2"],
    childOrder: { t_paired: [], t_wtonly: [], i_1: [], i_2: [] },
    activeNodeId: "t_paired",
  };
  const seq289Written = await writePrism(seq289Project as never, "1.0.7");
  const seq289Zip = await JSZip.loadAsync(seq289Written.bytes);
  const seq289Problems: string[] = [];
  const seq289Sets = new Map<string, Record<string, unknown>>();
  for (const p of Object.keys(seq289Zip.files)) {
    if (!p.startsWith("data/sets/") || !p.endsWith(".json") || seq289Zip.files[p].dir) continue;
    const d = JSON.parse(await seq289Zip.file(p)!.async("string")) as Record<string, unknown>;
    seq289Sets.set(String(d.uid), d);
  }
  const seq289Ranges = async (title: string) => {
    for (const p of Object.keys(seq289Zip.files)) {
      if (!p.startsWith("data/sheets/") || !p.endsWith("sheet.json") || seq289Zip.files[p].dir) continue;
      const sheet = JSON.parse(await seq289Zip.file(p)!.async("string")) as {
        title?: string;
        table?: { dataSets?: string[]; rowTitlesDataSet?: string };
      };
      if (sheet.title !== title) continue;
      const dsUid = sheet.table?.dataSets?.[0];
      const rtUid = sheet.table?.rowTitlesDataSet;
      return {
        ranges: (seq289Sets.get(dsUid ?? "") as { "replicate ranges"?: unknown } | undefined)?.[
          "replicate ranges"
        ],
        rowTitles: seq289Sets.get(rtUid ?? "") as { replicates?: unknown[] } | undefined,
      };
    }
    return { ranges: undefined, rowTitles: undefined };
  };
  const paired = await seq289Ranges("Paired");
  const wtOnly = await seq289Ranges("WT-only");
  const rangeShape = (ranges: unknown) =>
    JSON.stringify(
      (ranges as { range?: string; replicate?: { firstRow?: number; lastRow?: number } }[] | undefined)?.map(
        (r) => `${r.range ?? "?"}:[${r.replicate?.firstRow ?? "?"}..${r.replicate?.lastRow ?? "?"}]`,
      ),
    );
  if (rangeShape(paired.ranges) !== JSON.stringify(["0~2:[0..1]", "3~6:[1..1]"]))
    seq289Problems.push(`Paired ranges ${rangeShape(paired.ranges)}, want ["0~2:[0..1]","3~6:[1..1]"]`);
  if (rangeShape(wtOnly.ranges) !== JSON.stringify(["0~2:[0..0]", "3~6:[-1..-1]"]))
    seq289Problems.push(`WT-only ranges ${rangeShape(wtOnly.ranges)}, want ["0~2:[0..0]","3~6:[-1..-1]"]`);
  const rtShape = (rt: { replicates?: unknown[] } | undefined) => {
    const reps = (rt?.replicates ?? []) as { valueType?: string; firstRow?: number; lastRow?: number }[];
    return reps.length === 1
      ? `${reps[0].valueType ?? "?"}:[${reps[0].firstRow ?? "?"}..${reps[0].lastRow ?? "?"}]`
      : `${reps.length} replicates`;
  };
  if (rtShape(paired.rowTitles) !== "string:[0..2]")
    seq289Problems.push(`Paired row titles ${rtShape(paired.rowTitles)}, want string:[0..2]`);
  if (rtShape(wtOnly.rowTitles) !== "string:[0..1]")
    seq289Problems.push(`WT-only row titles ${rtShape(wtOnly.rowTitles)}, want string:[0..1]`);
  const seq289FenIDs: string[] = [];
  for (const p of Object.keys(seq289Zip.files)) {
    if (!p.startsWith("info/") || !p.endsWith("sheet.json") || seq289Zip.files[p].dir) continue;
    const d = JSON.parse(await seq289Zip.file(p)!.async("string")) as { title?: string; fenID?: number };
    seq289FenIDs.push(`${d.title ?? "?"}:${d.fenID ?? "?"}`);
  }
  if (JSON.stringify(seq289FenIDs.sort()) !== JSON.stringify(["*Project info 1:2", "Project info 1:0"]))
    seq289Problems.push(`info fenIDs ${seq289FenIDs.join(", ")}, want Project info 1:0, *Project info 1:2`);
  check(
    "W14 grouped ranges split by row occupancy (seq 289)",
    seq289Problems.length === 0,
    seq289Problems.join("; ") ||
      `Paired ${rangeShape(paired.ranges)}, WT-only ${rangeShape(wtOnly.ranges)}, row titles ${rtShape(paired.rowTitles)} / ${rtShape(wtOnly.rowTitles)}, info ${seq289FenIDs.sort().join(", ")}`,
  );
  const seq289Back = await convertPrism(seq289Written.bytes, "seq289-round-trip.prism");
  const seq289BackTables = seq289Back.project.rootOrder
    .map((id) => seq289Back.project.nodes[id])
    .filter((n) => n?.type === "table");
  const seq289Source = [seq289Project.nodes.t_paired, seq289Project.nodes.t_wtonly];
  // Compare columns + rows only: the importer derives groups/replicates
  // on grouped tables, so the re-imported data object carries fields the
  // fixture doesn't — the cell-identity question is columns and rows.
  const seq289RoundTrip =
    seq289BackTables.length === 2 &&
    seq289BackTables.every(
      (t, i) =>
        JSON.stringify(t.data?.columns) === JSON.stringify(seq289Source[i].data.columns) &&
        JSON.stringify(t.data?.rows) === JSON.stringify(seq289Source[i].data.rows),
    );
  check(
    "W14 .prism round-trip stays cell-identical (seq 289)",
    seq289RoundTrip,
    seq289BackTables.map((t) => `${t.name}: ${JSON.stringify(t.data?.rows)}`).join("; "),
  );
  check(
    "W13b duplicate-title inputs stay distinct with letter idx (seq 247)",
    dupXYProblems.length === 0,
    dupXYProblems.join("; ") || "2 inputs A/B, distinct dataset uids, Y0/Plateau/K rules exact",
  );
}

// W14 (seq 289, 1.8 M1): multiple-t-tests analyses write as
// MULTIPLE_TWO_SAMPLE_TESTS, params-only like NLREG/survival — the test
// enum + correction Prism recomputes per row (t, df, p) on open. Fixtures
// are generated, never Mansi's files. The grouped table mirrors her shape
// (two groups, unequal replicates per row are a data-table matter, not an
// analysis one). Expected: Welch + Holm (defaults) → EQUAL_SD + STATISTICAL/
// HOLM_SIDAK; paired + FDR → PAIRED + FDR/BKY; non-parametric → WILCOXON /
// MANN_WHITNEY; pooled SD and no-correction are registered, not written;
// a 3-group table with sets [G1, G3] writes inputs A and C (positional
// letters, skipping B — the real-file pattern).
{
  const mttProject = {
    nodes: {
      t_panel: {
        id: "t_panel",
        type: "table",
        name: "Panel",
        parentId: null,
        tableType: "grouped",
        data: {
          columns: ["Title", "WT:Y1", "WT:Y2", "WT:Y3", "SKG:Y1", "SKG:Y2", "SKG:Y3"],
          rows: [
            ["Row1", "1.2", "1.1", "1.3", "2.1", "2.0", "2.2"],
            ["Row2", "0.8", "0.9", "0.7", "1.5", "1.6", "1.4"],
            ["Row3", "3.0", "3.1", "2.9", "3.2", "3.3", "3.1"],
          ],
          groups: 2,
          replicates: 3,
        },
      },
      t_three: {
        id: "t_three",
        type: "table",
        name: "Three groups",
        parentId: null,
        tableType: "grouped",
        data: {
          columns: ["Title", "G1:Y1", "G1:Y2", "G2:Y1", "G2:Y2", "G3:Y1", "G3:Y2"],
          rows: [["r1", "1", "2", "3", "4", "5", "6"]],
          groups: 3,
          replicates: 2,
        },
      },
      a_welch: {
        id: "a_welch",
        type: "analysis",
        name: "WT unpaired t-test",
        parentId: "t_panel",
        analysisType: "multiple-t-tests",
        analysisParams: {},
      },
      a_paired_fdr: {
        id: "a_paired_fdr",
        type: "analysis",
        name: "WT paired t-test",
        parentId: "t_panel",
        analysisType: "multiple-t-tests",
        analysisParams: { paired: true, correction: "fdr" },
      },
      a_mw: {
        id: "a_mw",
        type: "analysis",
        name: "MW test",
        parentId: "t_panel",
        analysisType: "multiple-t-tests",
        analysisParams: { gaussian: false },
      },
      a_wilcox: {
        id: "a_wilcox",
        type: "analysis",
        name: "Wilcoxon test",
        parentId: "t_panel",
        analysisType: "multiple-t-tests",
        analysisParams: { gaussian: false, paired: true },
      },
      a_pooled: {
        id: "a_pooled",
        type: "analysis",
        name: "Pooled test",
        parentId: "t_panel",
        analysisType: "multiple-t-tests",
        analysisParams: { pooledSd: true },
      },
      a_none: {
        id: "a_none",
        type: "analysis",
        name: "No correction test",
        parentId: "t_panel",
        analysisType: "multiple-t-tests",
        analysisParams: { correction: "none" },
      },
      a_sets: {
        id: "a_sets",
        type: "analysis",
        name: "G1 vs G3 test",
        parentId: "t_three",
        analysisType: "multiple-t-tests",
        analysisParams: { sets: ["G1", "G3"] },
      },
    },
    rootOrder: ["t_panel", "t_three"],
    childOrder: {
      t_panel: ["a_welch", "a_paired_fdr", "a_mw", "a_wilcox", "a_pooled", "a_none"],
      t_three: ["a_sets"],
    },
    activeNodeId: "t_panel",
  };
  const mttWritten = await writePrism(mttProject as never, "1.0.7");
  const mttZip = await JSZip.loadAsync(mttWritten.bytes);
  const mttPaths = Object.keys(mttZip.files);
  const setUidByTitle = new Map<string, string>();
  for (const p of mttPaths) {
    if (!p.startsWith("data/sets/") || !p.endsWith(".json") || mttZip.files[p].dir) continue;
    const d = JSON.parse(await mttZip.file(p)!.async("string")) as { uid?: string; title?: string };
    if (d.uid && d.title) setUidByTitle.set(`${d.title}`, d.uid);
  }
  type MttSheet = {
    uid?: string;
    fenID?: number;
    $id?: string;
    minRequiredVersion?: { major?: number; minor?: number; subminor?: number; build?: number };
    analysisClass?: string;
    title?: string;
    inputDataSets?: { uid?: string; title?: string; idx?: string }[];
    resultSheets?: unknown[];
    isCalculated?: boolean;
  };
  type MttParams = {
    $id?: string;
    version?: unknown;
    content?: {
      test?: string;
      multipleComparisons?: {
        type?: string;
        statistical?: { test?: string; options?: { significanceLevel?: number } };
        fdr?: { test?: string; options?: { discoveryLevel?: number } };
        noCorrection?: { options?: { significanceLevel?: number } };
      };
    };
  };
  const mttByTitle = new Map<
    string,
    { dirUid: string; sheet: MttSheet; params: MttParams; constants: { version?: unknown } }
  >();
  for (const p of mttPaths) {
    if (!p.startsWith("analyses/") || !p.endsWith("/sheet.json") || mttZip.files[p].dir) continue;
    const dirUid = p.split("/")[1];
    const sheet = JSON.parse(await mttZip.file(p)!.async("string")) as MttSheet;
    const params = JSON.parse(await mttZip.file(`analyses/${dirUid}/parameters.json`)!.async("string")) as MttParams;
    const constants = JSON.parse(await mttZip.file(`analyses/${dirUid}/constants.json`)!.async("string")) as {
      version?: unknown;
    };
    if (sheet.title) mttByTitle.set(sheet.title, { dirUid, sheet, params, constants });
  }
  const mttProblems: string[] = [];
  const mttFenIDs = new Set<number>();
  const expectMtt = (
    name: string,
    test: string,
    mcType: string,
    mcTest: string,
    inputs: [string, string][],
  ) => {
    const got = mttByTitle.get(name);
    if (!got) {
      mttProblems.push(`${name}: not written`);
      return;
    }
    const { dirUid, sheet, params, constants } = got;
    if (sheet.uid !== dirUid) mttProblems.push(`${name}: sheet uid ${sheet.uid ?? "?"} != dir ${dirUid}`);
    if (sheet.analysisClass !== "MULTIPLE_TWO_SAMPLE_TESTS")
      mttProblems.push(`${name}: class ${sheet.analysisClass ?? "?"}`);
    // Seq 289: analysis fenIDs are allocated distinct (sharing fenID 0
    // across 2+ analyses crashes Prism 11.2.0 on Results navigation).
    if (typeof sheet.fenID !== "number") mttProblems.push(`${name}: fenID ${JSON.stringify(sheet.fenID)}`);
    else if (mttFenIDs.has(sheet.fenID)) mttProblems.push(`${name}: duplicate fenID ${sheet.fenID}`);
    else mttFenIDs.add(sheet.fenID);
    if (sheet.$id !== "analyses/sheet.schema.json") mttProblems.push(`${name}: sheet $id ${sheet.$id ?? "?"}`);
    const mrv = sheet.minRequiredVersion;
    if (`${mrv?.major}.${mrv?.minor}.${mrv?.subminor}.${mrv?.build}` !== "10.0.0.0")
      mttProblems.push(`${name}: MRV ${JSON.stringify(mrv)}`);
    if (sheet.isCalculated !== false) mttProblems.push(`${name}: isCalculated ${String(sheet.isCalculated)}`);
    if ((sheet.resultSheets ?? []).length !== 0) mttProblems.push(`${name}: resultSheets not empty`);
    if (params.$id !== "analyses/multiple_two_sample_tests/parameters.schema.json")
      mttProblems.push(`${name}: params $id ${params.$id ?? "?"}`);
    if (params.version !== "0.0.0") mttProblems.push(`${name}: params version ${JSON.stringify(params.version)}`);
    if (constants.version !== "0.0.0")
      mttProblems.push(`${name}: constants version ${JSON.stringify(constants.version)}`);
    if (params.content?.test !== test) mttProblems.push(`${name}: test ${params.content?.test ?? "?"}`);
    const mc = params.content?.multipleComparisons;
    if (mc?.type !== mcType) mttProblems.push(`${name}: mc type ${mc?.type ?? "?"}`);
    const mcTestGot = mcType === "STATISTICAL" ? mc?.statistical?.test : mc?.fdr?.test;
    if (mcTestGot !== mcTest) mttProblems.push(`${name}: mc test ${mcTestGot ?? "?"}`);
    const gotInputs = (sheet.inputDataSets ?? []).map((i) => [i.title ?? "?", i.idx ?? "?"]);
    if (JSON.stringify(gotInputs) !== JSON.stringify(inputs))
      mttProblems.push(`${name}: inputs ${JSON.stringify(gotInputs)}`);
    for (const inp of sheet.inputDataSets ?? []) {
      if (!inp.uid || setUidByTitle.get(inp.title ?? "") !== inp.uid)
        mttProblems.push(`${name}: input ${inp.title ?? "?"} uid not a dataset`);
    }
  };
  expectMtt("WT unpaired t-test", "MULTIPLE_UNPAIRED_TWO_SAMPLE_EQUAL_SD_TESTS", "STATISTICAL", "HOLM_SIDAK", [
    ["WT", "A"],
    ["SKG", "B"],
  ]);
  expectMtt("WT paired t-test", "MULTIPLE_PAIRED_TWO_SAMPLE_TESTS", "FDR", "BENJAMINI_KRIEGER_YEKUTIELI", [
    ["WT", "A"],
    ["SKG", "B"],
  ]);
  expectMtt("MW test", "MULTIPLE_MANN_WHITNEY_TESTS", "STATISTICAL", "HOLM_SIDAK", [
    ["WT", "A"],
    ["SKG", "B"],
  ]);
  expectMtt("Wilcoxon test", "MULTIPLE_WILCOXON_TESTS", "STATISTICAL", "HOLM_SIDAK", [
    ["WT", "A"],
    ["SKG", "B"],
  ]);
  expectMtt("G1 vs G3 test", "MULTIPLE_UNPAIRED_TWO_SAMPLE_EQUAL_SD_TESTS", "STATISTICAL", "HOLM_SIDAK", [
    ["G1", "A"],
    ["G3", "C"],
  ]);
  check(
    "W14a multiple-t-tests write MULTIPLE_TWO_SAMPLE_TESTS (seq 289)",
    mttProblems.length === 0 && mttByTitle.size === 5,
    mttProblems.join("; ") || "5 written: Welch/paired/MW/Wilcoxon + G1-vs-G3 (A/C)",
  );
  const notWritten = mttWritten.report.analysesNotWritten;
  check(
    "W14b pooled SD + no correction are registered, not written (seq 289)",
    notWritten.length === 2 &&
      notWritten.some((s) => s.startsWith("Pooled test") && s.includes("pooled SD across rows")) &&
      notWritten.some((s) => s.startsWith("No correction test") && s.includes("no correction")) &&
      !mttByTitle.has("Pooled test") &&
      !mttByTitle.has("No correction test"),
    notWritten.join(" | "),
  );
  const mttReportText = [
    ...mttWritten.report.analyses,
    ...mttWritten.report.issues.map((i) => i.message),
  ].join("\n");
  check(
    "W14c correction substitutions are disclosed in the report (seq 289)",
    mttWritten.report.analyses.length === 5 &&
      mttReportText.includes("Holm-Šídák") &&
      mttReportText.includes("Benjamini-Krieger-Yekutieli"),
    `written: ${mttWritten.report.analyses.join(", ")}`,
  );
  check(
    "W14d multiple-t-tests write no results.json (params only, W3)",
    !mttPaths.some((p) => p.endsWith("results.json")),
    `${mttPaths.filter((p) => p.startsWith("analyses/")).length} analysis entries, none results.json`,
  );
}

// W15 (seq 197): a Parts-of-Whole table writes as format parts_of_whole and
// reads back as the native type, cell-identical — not as Column.
{
  const powProject = {
    nodes: {
      table_1: {
        id: "table_1",
        type: "table",
        name: "Mendel peas",
        parentId: null,
        tableType: "parts-of-whole",
        data: {
          columns: ["Title", "# of seeds", "Expected"],
          rows: [
            ["Round and yellow", "315", "312.75"],
            ["Round and green", "108", "104.25"],
            ["Angular and yellow", "101", "104.25"],
            ["Angular and green", "32", "34.75"],
          ],
        },
      },
    },
    rootOrder: ["table_1"],
    childOrder: { table_1: [] },
    activeNodeId: "table_1",
  };
  const powWritten = await writePrism(powProject as never, "1.0.7");
  const powZip = await JSZip.loadAsync(powWritten.bytes);
  const powSheet = JSON.parse(
    (await powZip
      .file(Object.keys(powZip.files).find((p) => p.startsWith("data/sheets/") && p.endsWith("sheet.json"))!)!
      .async("string")) as string,
  ) as { table?: { format?: string } };
  const powBack = await convertPrism(powWritten.bytes, "pow-round-trip.prism");
  const powTable = Object.values(powBack.project.nodes).find((n) => n?.type === "table");
  check(
    "W15 Parts-of-Whole .prism round-trip keeps the native type",
    powSheet.table?.format === "parts_of_whole" &&
      powTable?.tableType === "parts-of-whole" &&
      JSON.stringify(powTable?.data) === JSON.stringify(powProject.nodes.table_1.data),
    `format ${powSheet.table?.format}, back as ${powTable?.tableType}`,
  );
}

// W16 (seq 302): data sheets carry Prism identity — uid (= sheet id),
// $id, fenID (sheet position), and the nested table carries its $id.
// Without them Prism opens the file but hides the data table in the
// navigator (the table is in the file, just unreachable in the UI).
// Two generated tables pin distinct fenIDs (0, 1).
{
  const w16Project = {
    nodes: {
      table_1: {
        id: "table_1",
        type: "table",
        name: "First",
        parentId: null,
        tableType: "column",
        data: { columns: ["Title", "A"], rows: [[null, "1"], [null, "2"]] },
      },
      table_2: {
        id: "table_2",
        type: "table",
        name: "Second",
        parentId: null,
        tableType: "column",
        data: { columns: ["Title", "B"], rows: [[null, "3"], [null, "4"]] },
      },
    },
    rootOrder: ["table_1", "table_2"],
    childOrder: { table_1: [], table_2: [] },
    activeNodeId: "table_1",
  };
  const w16Written = await writePrism(w16Project as never, "1.0.7");
  const w16Zip = await JSZip.loadAsync(w16Written.bytes);
  const w16Problems: string[] = [];
  const w16Fen = new Map<string, unknown>();
  for (const p of Object.keys(w16Zip.files)) {
    if (!p.startsWith("data/sheets/") || !p.endsWith("sheet.json") || w16Zip.files[p].dir) continue;
    const dirUid = p.split("/")[2]; // data/sheets/<uid>/sheet.json
    const sheet = JSON.parse(await w16Zip.file(p)!.async("string")) as {
      "@class"?: string;
      $id?: string;
      uid?: string;
      fenID?: unknown;
      title?: string;
      table?: { "@class"?: string; $id?: string; uid?: string };
    };
    if (sheet["@class"] !== "DataSheet") w16Problems.push(`${sheet.title}: @class ${sheet["@class"]}`);
    if (sheet.uid !== dirUid) w16Problems.push(`${sheet.title}: uid ${sheet.uid} != dir ${dirUid}`);
    if (sheet.$id !== "sheets/data_sheet/data_sheet.schema.json")
      w16Problems.push(`${sheet.title}: $id ${sheet.$id}`);
    if (typeof sheet.fenID !== "number") w16Problems.push(`${sheet.title}: fenID ${JSON.stringify(sheet.fenID)}`);
    else w16Fen.set(sheet.title ?? "", sheet.fenID);
    if (sheet.table?.$id !== "sheets/data_sheet/data_table/data_table.schema.json")
      w16Problems.push(`${sheet.title}: table $id ${sheet.table?.$id}`);
    if (!sheet.table?.uid) w16Problems.push(`${sheet.title}: table uid missing`);
  }
  const w16Ordered = [...w16Fen.entries()].sort((a, b) => (a[1] as number) - (b[1] as number));
  if (w16Ordered.length !== 2 || w16Ordered[0][1] !== 0 || w16Ordered[1][1] !== 1)
    w16Problems.push(`fenIDs ${JSON.stringify(w16Ordered)}, want [["First", 0], ["Second", 1]]`);
  check(
    "W16 data sheets carry Prism identity (seq 302)",
    w16Problems.length === 0,
    w16Problems.join("; ") || "uid/$id/fenID on both sheets, table $id on both",
  );
}

// W18 (seq 289 remainder): graphs/layouts are still never written (the
// PCFFGRA4 data.bin blob is undocumented and a fake one is forbidden), but
// they must be NAMED, not covered by one generic warning — and a project
// with no graphs/layouts must not warn about them at all. Analyses that
// cannot be written because their table was skipped, or that sit under no
// written table, are named too; a plugin analysis is named by its plugin
// id, never "undefined".
{
  const w18Project = {
    nodes: {
      t1: {
        id: "t1",
        type: "table",
        name: "Data 1",
        parentId: null,
        tableType: "column",
        data: { columns: ["Title", "A", "B"], rows: [[null, "1", "2"], [null, "3", "4"]] },
      },
      g1: { id: "g1", type: "graph", name: "Dose curve", parentId: "t1" },
      g2: { id: "g2", type: "graph", name: "Bars", parentId: "t1" },
      f1: { id: "f1", type: "figure", name: "Figure 1", parentId: null },
      t_empty: {
        id: "t_empty",
        type: "table",
        name: "Empty",
        parentId: null,
        tableType: "column",
        data: { columns: ["Title"], rows: [[null]] },
      },
      a_skipped: {
        id: "a_skipped",
        type: "analysis",
        name: "Skipped fit",
        parentId: "t_empty",
        analysisType: "nonlinear-regression",
        analysisParams: { model: "sigmoidal-4pl-logx" },
      },
      a_orphan: {
        id: "a_orphan",
        type: "analysis",
        name: "Orphan test",
        parentId: null,
        analysisType: "multiple-t-tests",
        analysisParams: {},
      },
      a_plugin: {
        id: "a_plugin",
        type: "analysis",
        name: "Plugin fit",
        parentId: "t1",
        pluginAnalysisId: "plugin:acme:fit",
      },
    },
    rootOrder: ["t1", "f1", "t_empty"],
    childOrder: { t1: ["g1", "a_plugin", "g2"], t_empty: ["a_skipped"] },
    activeNodeId: "t1",
  };
  const w18 = await writePrism(w18Project as never, "1.0.7");
  const w18Problems: string[] = [];
  if (JSON.stringify(w18.report.graphsNotWritten) !== JSON.stringify(["Dose curve", "Bars"]))
    w18Problems.push(`graphsNotWritten ${JSON.stringify(w18.report.graphsNotWritten)}`);
  if (JSON.stringify(w18.report.layoutsNotWritten) !== JSON.stringify(["Figure 1"]))
    w18Problems.push(`layoutsNotWritten ${JSON.stringify(w18.report.layoutsNotWritten)}`);
  const w18Issue = w18.report.issues.find((i) => i.message.includes("not written"))?.message ?? "";
  if (!w18Issue.includes("Dose curve") || !w18Issue.includes("Bars") || !w18Issue.includes("Figure 1"))
    w18Problems.push(`issue does not name every graph/layout: ${w18Issue}`);
  const w18Text = formatWriteReport(w18.report);
  if (!w18Text.includes("Graphs not written: 2 — Dose curve, Bars"))
    w18Problems.push(`summary misses graphs line: ${w18Text}`);
  if (!w18Text.includes("Layouts not written: 1 — Figure 1"))
    w18Problems.push(`summary misses layouts line: ${w18Text}`);
  for (const want of ["Skipped fit", "Orphan test", "Plugin fit (plugin:acme:fit"]) {
    if (!w18.report.analysesNotWritten.some((a) => a.includes(want)))
      w18Problems.push(`analysesNotWritten misses ${want}: ${w18.report.analysesNotWritten.join("; ")}`);
  }
  if (w18.report.analysesNotWritten.some((a) => a.includes("undefined")))
    w18Problems.push(`analysesNotWritten says undefined: ${w18.report.analysesNotWritten.join("; ")}`);
  check(
    "W18a graphs/layouts named, not silently dropped (seq 289)",
    w18Problems.length === 0,
    w18Problems.join("; ") || `${w18Issue} | not written: ${w18.report.analysesNotWritten.join("; ")}`,
  );

  const w18Clean = await writePrism(
    {
      nodes: {
        t1: {
          id: "t1",
          type: "table",
          name: "Data 1",
          parentId: null,
          tableType: "column",
          data: { columns: ["Title", "A"], rows: [[null, "1"]] },
        },
      },
      rootOrder: ["t1"],
      childOrder: { t1: [] },
      activeNodeId: "t1",
    } as never,
    "1.0.7",
  );
  const w18CleanProblems: string[] = [];
  if (JSON.stringify(w18Clean.report.graphsNotWritten) !== "[]")
    w18CleanProblems.push(`graphsNotWritten ${JSON.stringify(w18Clean.report.graphsNotWritten)}`);
  if (JSON.stringify(w18Clean.report.layoutsNotWritten) !== "[]")
    w18CleanProblems.push(`layoutsNotWritten ${JSON.stringify(w18Clean.report.layoutsNotWritten)}`);
  if (w18Clean.report.issues.some((i) => /graph|layout/i.test(i.message)))
    w18CleanProblems.push(
      `graphless project still warns: ${w18Clean.report.issues.map((i) => i.message).join("; ")}`,
    );
  check(
    "W18b graphless project gets no graphs/layouts warning (seq 289)",
    w18CleanProblems.length === 0,
    w18CleanProblems.join("; ") || "no warning, empty graphs/layouts lists",
  );
}

// L3 (fuzz/prism-warning-accuracy): every dropped category/item in a rich
// project is NAMED in the write report — graphs, layouts (figure nodes,
// PR #42's naming), saved layout style presets, scripts, flow samples,
// frozen sheets, cell backgrounds, display decimals, factor-C row bands,
// orphaned/skipped-table analyses, info-sheet links and info-constant
// notes. FAILS on base (orphaned analysis, layout, preset, script, sample,
// frozen state, cell colors, decimals, row bands, info link and constant
// notes were all silent; plugin analyses were named "undefined"). Pins
// below marked FINDING assert exact current lossy behaviour and stay
// green by design.
{
  const rich = await writePrism(
    {
      nodes: {
        t1: {
          id: "t1", type: "table", name: "Main", parentId: null, tableType: "column", frozen: true,
          notes: "NODE-NOTE-MARKER", tags: ["red"],
          data: {
            columns: ["Title", "A"],
            rows: [["r1", "1"], ["r2", "2"]],
            cellBackgrounds: { "0,1": "yellow" },
            decimals: { A: 2 },
            notes: "DATA-NOTE-MARKER",
          },
        },
        tg: {
          id: "tg", type: "table", name: "Grouped", parentId: null, tableType: "grouped",
          data: {
            columns: ["Title", "WT:Y1", "KO:Y1"],
            rows: [["a", "1", "3"]],
            groups: 2, replicates: 1,
            rowGroups: [{ name: "Batch1", count: 1 }],
          },
        },
        ts: {
          id: "ts", type: "table", name: "Surv", parentId: null, tableType: "survival",
          data: { columns: ["Title", "X", "G"], rows: [[null, "10", "1"]] },
        },
        tskip: {
          id: "tskip", type: "table", name: "Title only", parentId: null, tableType: "column",
          data: { columns: ["Title"], rows: [["x"]] },
        },
        a_surv: {
          id: "a_surv", type: "analysis", name: "Frozen log-rank", parentId: "ts",
          analysisType: "survival", analysisParams: { curveTest: "logrank", correction: "holm" }, frozen: true,
        },
        a_plugin: {
          id: "a_plugin", type: "analysis", name: "Plugin thing", parentId: "t1",
          pluginAnalysisId: "plugin:acme:thing", pluginAnalysisParams: {},
        },
        a_orphan: {
          id: "a_orphan", type: "analysis", name: "Orphaned t", parentId: null,
          analysisType: "ttest", analysisParams: {}, orphaned: true, sourceTableName: "Gone",
        },
        a_skipped: {
          id: "a_skipped", type: "analysis", name: "Under skipped", parentId: "tskip",
          analysisType: "ttest", analysisParams: {},
        },
        g1: { id: "g1", type: "graph", name: "My Graph", parentId: "t1", graphType: "column-scatter", graphOptions: {} },
        f1: {
          id: "f1", type: "figure", name: "My Figure", parentId: null,
          panels: [
            { graphId: "g1", label: "A", title: "", row: 0, col: 0, rowSpan: 1, colSpan: 1 },
            { graphId: "", kind: "image", imageData: "data:image/png;base64,iVBORw0KGgo=", imageName: "gel.png", label: "B", title: "", row: 0, col: 1, rowSpan: 1, colSpan: 1 },
          ],
        },
        i1: {
          id: "i1", type: "info", name: "Info sheet", parentId: null,
          info: { constants: [{ id: "c1", name: "Dose", value: "5 mg", notes: "CONST-NOTES-MARKER" }], notes: "n", linkedTableId: "t1" },
        },
        s1: { id: "s1", type: "sample", name: "SampleNode", parentId: null },
      },
      rootOrder: ["t1", "tg", "ts", "tskip", "a_orphan", "f1", "i1", "s1"],
      childOrder: { t1: ["a_plugin", "g1"], tg: [], ts: ["a_surv"], tskip: ["a_skipped"] },
      activeNodeId: "t1",
      savedLayouts: [{ id: "lay1", name: "JournalStyle", style: {} }],
      scripts: [{ id: "sc1", name: "MyScript", text: "// hi", runOnOpen: false, runOnClose: false }],
    } as never,
    "1.0.7",
  );
  const msgs = rich.report.issues.map((i) => i.message).join("\n");
  const notWritten = rich.report.analysesNotWritten.join("\n");
  check(
    "L3W1 every dropped category/item is named (graphs, layouts, style presets, scripts, samples, frozen, colors, decimals, row bands, info link, constant notes)",
    msgs.includes("“My Graph” (graph on “Main”)") &&
      msgs.includes("“My Figure” (figure/layout)") &&
      !msgs.includes("Graphs not written (1):") &&
      !msgs.includes("Layouts not written (1):") &&
      msgs.includes("Flow samples not written (1): SampleNode") &&
      !msgs.includes("JournalStyle") &&
      JSON.stringify(rich.report.savedLayoutsNotWritten) === JSON.stringify(["JournalStyle"]) &&
      formatWriteReport(rich.report).split("JournalStyle").length === 2 &&
      msgs.includes("Project scripts not written (1): MyScript") &&
      msgs.includes("Frozen sheets were written without their freeze state (2): Main; Frozen log-rank") &&
      msgs.includes("“Main” has 1 cell background color") &&
      msgs.includes("“Main” has per-column decimal places (A)") &&
      msgs.includes("“Grouped” has factor-C row bands (Batch1)") &&
      msgs.includes("“Info sheet” is linked to one table") &&
      msgs.includes("“Info sheet” has notes on 1 info constant (Dose) — constant notes are not written to .prism"),
    msgs.replace(/\n/g, " | "),
  );
  check(
    "L3W1b orphaned + skipped-table analyses registered; plugin named by id, never undefined",
    notWritten.includes("Orphaned t (ttest — orphaned") &&
      notWritten.includes("Under skipped (ttest — its table “Title only” was left out") &&
      notWritten.includes("Plugin thing (plugin:acme:thing — not yet supported in Prism)") &&
      !notWritten.includes("undefined"),
    notWritten.replace(/\n/g, " | "),
  );
  // Constant notes are NOT written: no verified Prism file carries a
  // `notes` field on an info constant (real Prism 11 corpus constants are
  // name + value only), so the writer must not invent one — it warns and
  // names the constant instead (L3W1). The written sheet.json carries no
  // marker and no notes key; name/value and the sheet notes round-trip.
  const richZip = await JSZip.loadAsync(rich.bytes);
  const infoEntry = Object.keys(richZip.files).find((p) => /^info\/[^/]+\/sheet\.json$/.test(p));
  const infoSheetText = infoEntry ? await richZip.file(infoEntry)!.async("string") : "";
  const richBack = await convertPrism(rich.bytes, "l3-rich.prism");
  const richInfo = Object.values(richBack.project.nodes).find((n) => n.type === "info");
  check(
    "L3W2 info constant notes not written (no invented field), named in warning; value + sheet notes round-trip",
    !infoSheetText.includes("CONST-NOTES-MARKER") &&
      msgs.includes("“Info sheet” has notes on 1 info constant (Dose) — constant notes are not written to .prism") &&
      !infoSheetText.includes('"notes"') &&
      richInfo?.info?.constants?.[0]?.notes === undefined &&
      richInfo?.info?.constants?.[0]?.value === "5 mg" &&
      richInfo?.info?.notes === "n" &&
      richInfo?.info?.linkedTableId === null,
    `sheet.json ${infoSheetText.replace(/\s+/g, " ").slice(0, 200)} constants ${JSON.stringify(richInfo?.info?.constants)} linked=${JSON.stringify(richInfo?.info?.linkedTableId)}`,
  );
}
// FINDING (coercion, pinned-only): a typed cell "1,5" / "1,234" is written
// verbatim by the writer, then the reader's file-level comma rule (m6: a
// single comma is a decimal separator absent thousands-mode) coerces it to
// "1.5" / "1.234" with no warning on either side. Other spellings round-trip
// byte-exact. .prism has no text-typed numeric cells in Titer's verified
// shape, so this asserts the exact current lossy behaviour.
{
  const comma = await writePrism(
    {
      nodes: {
        t: {
          id: "t", type: "table", name: "Comma", parentId: null, tableType: "column",
          data: {
            columns: ["Title", "A"],
            rows: [["r", "1,5"], ["r", "1,234"], ["r", "hello, world"], ["r", "-0"], ["r", "NaN"], ["r", "Infinity"], ["r", "1e3"], ["r", " 42 "]],
          },
        },
      },
      rootOrder: ["t"], childOrder: { t: [] }, activeNodeId: "t",
    } as never,
    "1.0.7",
  );
  const commaBack = await convertPrism(comma.bytes, "l3-comma.prism");
  const commaTable = Object.values(commaBack.project.nodes).find((n) => n.type === "table");
  const got = (commaTable?.data?.rows ?? []).map((r) => r[1]);
  check(
    "L3W3 FINDING comma-decimal cells coerce silently on round-trip; other spellings exact",
    JSON.stringify(got) === JSON.stringify(["1.5", "1.234", "hello, world", "-0", "NaN", "Infinity", "1e3", " 42 "]) &&
      !commaBack.report.issues.some((i) => i.message.toLowerCase().includes("comma")),
    `got ${JSON.stringify(got)}; issues: ${commaBack.report.issues.map((i) => i.message).join(" | ") || "none"}`,
  );
}
// FINDING (cosmetic false alarm, pinned-only): the generic graphs/layouts
// warning fires unconditionally — even for a project holding no graphs or
// layouts at all. checks.ts (Mansi P0 #6) pins its presence on a graph-less
// project, so the warning text/condition cannot change without breaking that
// pin; the itemised warnings above carry the accurate per-item accounting.
{
  const bare = await writePrism(
    {
      nodes: {
        t: {
          id: "t", type: "table", name: "Bare", parentId: null, tableType: "column",
          data: { columns: ["Title", "A"], rows: [[null, "1"]] },
        },
      },
      rootOrder: ["t"], childOrder: { t: [] }, activeNodeId: "t",
    } as never,
    "1.0.7",
  );
  check(
    "L3W4 no graphs/layouts warning with zero graphs in the project (seq 289)",
    !bare.report.issues.some((i) => /graph|layout/i.test(i.message)),
    bare.report.issues.map((i) => i.message).join(" | "),
  );
}
// Table node notes, data notes, tags, highlight and floating notes are
// Titer-local presentation with no .prism home: they are named by
// category (never by content — the markers stay out of the report) so
// the drop is never silent.
{
  const noted = await writePrism(
    {
      nodes: {
        t: {
          id: "t", type: "table", name: "Noted", parentId: null, tableType: "column",
          notes: "NODE-NOTE-MARKER", tags: ["red"], highlight: "yellow",
          floatingNotes: [{ id: "fn1", text: "FLOAT-MARKER", color: "pink", x: 1, y: 2 }],
          data: { columns: ["Title", "A"], rows: [[null, "1"]], notes: "DATA-NOTE-MARKER" },
        },
      },
      rootOrder: ["t"], childOrder: { t: [] }, activeNodeId: "t",
    } as never,
    "1.0.7",
  );
  const allText = [...noted.report.issues.map((i) => i.message), ...noted.report.analysesNotWritten].join("\n");
  check(
    "L3W5 table notes/tags/highlight/floating notes named by category, content never echoed",
    allText.includes("“Noted” has its note; its tags (red); its highlight; 1 floating note — not written to .prism.") &&
      allText.includes("“Noted” has its provenance note — not written to .prism; every value is written.") &&
      !allText.includes("NODE-NOTE-MARKER") &&
      !allText.includes("DATA-NOTE-MARKER") &&
      !allText.includes("FLOAT-MARKER"),
    allText.replace(/\n/g, " | ") || "(no issues)",
  );
}
// Remaining Titer-only drops named (adversarial review): linked-paste
// link, simulation spec, widths, frozen title column, SD error format,
// row-title heading, transform link, MV extras (formulas/variable
// types/level orders/label variable), written-analysis result-cell
// colors, a frozen info sheet written unfrozen, and tables/info sheets
// missing from rootOrder left out entirely. Values stay written; only
// the report grows.
{
  const extra = await writePrism(
    {
      nodes: {
        t: {
          id: "t", type: "table", name: "Extras", parentId: null, tableType: "column",
          transform: { from: "other", kind: "log10" },
          data: {
            columns: ["Title", "A"], rows: [[null, "1"]], rowTitleHeader: "My Rows",
            widths: { A: 120 }, freezeTitle: true, errorFormat: "sd",
            notes: "PROV-MARKER",
            simulation: { distribution: "gaussian", mean: 0, sd: 1, n: 1, datasets: 1, seed: 7 },
            linkedPaste: { sourcePath: "/tmp/x.csv", sourceName: "x.csv", kind: "csv", row: 0, col: 1, rows: 1, cols: 1, autoUpdate: true },
          },
        },
        mv: {
          id: "mv", type: "table", name: "MVx", parentId: null, tableType: "multiple",
          data: {
            columns: ["Title", "Dose", "Resp"], rows: [[null, "1", "2"]],
            calculated: [{ name: "Double", formula: "=Resp * 2" }],
            variableTypes: { Dose: { type: "categorical", manual: true } },
            levelOrder: { Dose: ["a", "b"] }, labelVariable: "Dose",
          },
        },
        ts: {
          id: "ts", type: "table", name: "SurvX", parentId: null, tableType: "survival",
          data: { columns: ["Title", "X", "G"], rows: [[null, "10", "1"]] },
        },
        a: {
          id: "a", type: "analysis", name: "LRx", parentId: "ts", analysisType: "survival",
          analysisParams: { curveTest: "logrank" }, resultCellBackgrounds: { "Statistics|0|0": "yellow" },
        },
        i1: {
          id: "i1", type: "info", name: "FrozenInfo", parentId: null, frozen: true,
          info: { constants: [], notes: "" },
        },
        ghost: {
          id: "ghost", type: "table", name: "GhostTable", parentId: null, tableType: "column",
          data: { columns: ["Title", "A"], rows: [[null, "9"]] },
        },
        gi: {
          id: "gi", type: "info", name: "GhostInfo", parentId: null,
          info: { constants: [], notes: "" },
        },
      },
      rootOrder: ["t", "mv", "ts", "i1"],
      childOrder: { t: [], mv: [], ts: ["a"], i1: [] },
      activeNodeId: "t",
    } as never,
    "1.0.7",
  );
  const emsgs = extra.report.issues.map((i) => i.message).join("\n");
  check(
    "L3W6 linked/sim/widths/freezeTitle/SD/heading/transform/MV extras/result colors/frozen info/unvisited named",
    emsgs.includes("its linked-paste link") &&
      emsgs.includes("its simulation spec") &&
      emsgs.includes("its provenance note") &&
      emsgs.includes("custom column widths") &&
      emsgs.includes("its frozen title column") &&
      emsgs.includes("its SD error format") &&
      emsgs.includes("its row-title heading “My Rows”") &&
      emsgs.includes("its transform link") &&
      emsgs.includes("calculated variables (Double)") &&
      // Sweep 161: per-column variable types now write as
      // VariableDataSet currentTypes — no longer a named loss.
      !emsgs.includes("per-column variable types") &&
      emsgs.includes("categorical level orders") &&
      emsgs.includes("its label variable “Dose”") &&
      emsgs.includes("“LRx” has 1 colored result cell") &&
      emsgs.includes("FrozenInfo") &&
      emsgs.includes("“GhostTable” is missing from the project order") &&
      emsgs.includes("“GhostInfo” is missing from the project order") &&
      !emsgs.includes("PROV-MARKER"),
    emsgs.replace(/\n/g, " | "),
  );
}


// W16 (seq 963): linear-regression + compare-two-groups write to .prism
// (SIMPLE_LINEAR_REGRESSION / T_TESTS_AND_NONPARAMETRIC, corpus-verbatim
// params) and read back as the same analysis types; one-tailed compare
// registers not-written instead of guessing an enum.
{
  const proj = {
    nodes: {
      t_xy: { id: "t_xy", type: "table", name: "XY", parentId: null, tableType: "xy",
        data: { columns: ["Title", "X", "Y1", "Y2"], rows: [["r1","1","2","3"],["r2","2","4","5"],["r3","3","6","8"]] } },
      t_col: { id: "t_col", type: "table", name: "Cols", parentId: null, tableType: "column",
        data: { columns: ["Title", "A", "B", "C"], rows: [["r1","1","4","9"],["r2","2","5","8"],["r3","3","6","7"]] } },
      a_lr: { id: "a_lr", type: "analysis", name: "Line (Y1)", parentId: "t_xy", analysisType: "linear-regression",
        analysisParams: { y: "Y1", forceOrigin: true, runsTest: true, interpolateX: 1.5 } },
      a_tt: { id: "a_tt", type: "analysis", name: "Welch A B", parentId: "t_col", analysisType: "compare-two-groups",
        analysisParams: { paired: false, gaussian: true, equalVariance: false, tails: "two-sided", sets: ["A", "C"] } },
      a_mw: { id: "a_mw", type: "analysis", name: "MW A B", parentId: "t_col", analysisType: "compare-two-groups",
        analysisParams: { paired: false, gaussian: false, tails: "two-sided", sets: ["A", "B"] } },
      a_one: { id: "a_one", type: "analysis", name: "One tail", parentId: "t_col", analysisType: "compare-two-groups",
        analysisParams: { paired: true, gaussian: true, tails: "greater", sets: ["A", "B"] } },
    },
    rootOrder: ["t_xy", "t_col"],
    childOrder: { t_xy: ["a_lr"], t_col: ["a_tt", "a_mw", "a_one"] },
    activeNodeId: "t_xy",
  };
  const written = await writePrism(proj as never, "2.15.14");
  const z = await JSZip.loadAsync(written.bytes);
  const byClass = new Map<string, { sheet: any; params: any }>();
  for (const path of Object.keys(z.files)) {
    if (!path.startsWith("analyses/") || !path.endsWith("/sheet.json")) continue;
    const uid = path.split("/")[1];
    const sheet = JSON.parse(await z.file(path)!.async("string"));
    const params = JSON.parse(await z.file(`analyses/${uid}/parameters.json`)!.async("string"));
    byClass.set(`${sheet.analysisClass}:${sheet.title}`, { sheet, params });
  }
  const lr = byClass.get("SIMPLE_LINEAR_REGRESSION:Line");
  const tt = byClass.get("T_TESTS_AND_NONPARAMETRIC:Welch A B");
  const mw = byClass.get("T_TESTS_AND_NONPARAMETRIC:MW A B");
  check("W16a linear-regression writes SIMPLE_LINEAR_REGRESSION (seq 963)",
    !!lr && lr.params.$id === "analyses/simple_linear_regression/parameters.schema.json" &&
    lr.params.content.model.constrainLineToFixedPoint === true &&
    lr.params.content.calc.departureFromLinearityTest === true &&
    lr.params.content.calc.yCI.enabled === true && lr.params.content.calc.yCI.x === 1.5 &&
    lr.sheet.isCalculated === false && lr.sheet.resultSheets.length === 0,
    JSON.stringify(lr?.params.content ?? null));
  check("W16b compare-two-groups writes designs + positional inputs (seq 963)",
    !!tt && tt.params.content.experimentalDesign === "WELCH_T_TEST" &&
    tt.params.content.options.swapDirection === false &&
    JSON.stringify(tt.sheet.inputDataSets.map((i: any) => [i.title, i.idx])) === JSON.stringify([["A","A"],["C","C"]]) &&
    !!mw && mw.params.content.experimentalDesign === "MANN_WHITNEY_TEST",
    JSON.stringify([tt?.params.content.experimentalDesign, mw?.params.content.experimentalDesign]));
  check("W16c one-tailed compare registers, not guessed (seq 963)",
    written.report.analysesNotWritten.some((x) => x.startsWith("One tail") && x.includes("one-tailed")) &&
    ![...byClass.keys()].some((k) => k.includes("One tail")),
    written.report.analysesNotWritten.join(" | "));
  const back = await convertPrism(written.bytes, "w16.prism");
  const backTypes = Object.values(back.project.nodes).filter((n) => n.type === "analysis").map((n) => `${n.name}:${n.analysisType}`).sort();
  check("W16d written analyses read back (round-trip, seq 963)",
    backTypes.some((x) => x.includes("linear-regression")) &&
    backTypes.filter((x) => x.includes("compare-two-groups")).length === 2,
    backTypes.join("; "));
}

// W17 (seq 963): anova / kruskal-wallis / one-sample-t write to .prism
// (ONE_WAY_ANOVA / ONE_SAMPLE_TESTS, seq701 specimen shapes) and read
// back; unobserved variants register instead of guessing.
{
  const proj = {
    nodes: {
      t_col: { id: "t_col", type: "table", name: "Cols", parentId: null, tableType: "column",
        data: { columns: ["Title", "A", "B", "C"], rows: [["r1","1","4","9"],["r2","2","5","8"],["r3","3","6","7"],["r4","2","5","8"]] } },
      a_anova: { id: "a_anova", type: "analysis", name: "ANOVA Tukey", parentId: "t_col", analysisType: "anova",
        analysisParams: { posthoc: "tukey", effectSizes: true, sets: ["A", "B", "C"] } },
      a_welch: { id: "a_welch", type: "analysis", name: "Welch ANOVA", parentId: "t_col", analysisType: "anova",
        analysisParams: { posthoc: "t3", equalSd: false, sets: ["A", "B", "C"] } },
      a_kw: { id: "a_kw", type: "analysis", name: "Kruskal Dunn", parentId: "t_col", analysisType: "kruskal-wallis",
        analysisParams: { posthoc: "dunn", sets: ["A", "B", "C"] } },
      a_none: { id: "a_none", type: "analysis", name: "ANOVA none", parentId: "t_col", analysisType: "anova",
        analysisParams: { posthoc: "none", sets: ["A", "B"] } },
      a_dun: { id: "a_dun", type: "analysis", name: "Dunnett vs A", parentId: "t_col", analysisType: "anova",
        analysisParams: { posthoc: "dunnett", control: "A", sets: ["A", "B", "C"] } },
      a_one: { id: "a_one", type: "analysis", name: "One sample", parentId: "t_col", analysisType: "one-sample-t",
        analysisParams: { hypotheticalValue: 10, tails: "two-sided", gaussian: true, sets: ["A"] } },
      a_wil: { id: "a_wil", type: "analysis", name: "One Wilcoxon", parentId: "t_col", analysisType: "one-sample-t",
        analysisParams: { hypotheticalValue: 0, tails: "two-sided", gaussian: false, sets: ["B"] } },
      a_log: { id: "a_log", type: "analysis", name: "Lognormal ANOVA", parentId: "t_col", analysisType: "anova",
        analysisParams: { posthoc: "tukey", lognormal: true, sets: ["A", "B", "C"] } },
      a_ds: { id: "a_ds", type: "analysis", name: "Dunn Sidak", parentId: "t_col", analysisType: "kruskal-wallis",
        analysisParams: { posthoc: "dunn-sidak", sets: ["A", "B", "C"] } },
    },
    rootOrder: ["t_col"],
    childOrder: { t_col: ["a_anova", "a_welch", "a_kw", "a_none", "a_dun", "a_one", "a_wil", "a_log", "a_ds"] },
    activeNodeId: "t_col",
  };
  const written = await writePrism(proj as never, "2.15.15");
  const z = await JSZip.loadAsync(written.bytes);
  const byTitle = new Map<string, { sheet: any; params: any }>();
  for (const path of Object.keys(z.files)) {
    if (!path.startsWith("analyses/") || !path.endsWith("/sheet.json")) continue;
    const uid = path.split("/")[1];
    const sheet = JSON.parse(await z.file(path)!.async("string"));
    const params = JSON.parse(await z.file(`analyses/${uid}/parameters.json`)!.async("string"));
    byTitle.set(sheet.title, { sheet, params });
  }
  const anova = byTitle.get("ANOVA Tukey");
  check("W17a anova writes ONE_WAY_ANOVA + Tukey (seq 963)",
    !!anova && anova.sheet.analysisClass === "ONE_WAY_ANOVA" &&
    anova.params.$id === "analyses/one_way_anova/parameters.schema.json" &&
    anova.params.version === "0.0.2" &&
    anova.params.content.experimentalDesign === "ORDINARY_ANOVA" &&
    anova.params.content.postTests.pairwiseTests.multipleComparisons.statistical.test === "TUKEY" &&
    anova.params.content.report.effectSizes === true &&
    JSON.stringify(anova.sheet.inputDataSets.map((i: any) => [i.title, i.idx])) === JSON.stringify([["A","A"],["B","B"],["C","C"]]) &&
    anova.sheet.isCalculated === false && anova.sheet.resultSheets.length === 0,
    JSON.stringify(anova?.params.content.postTests ?? null));
  const welch = byTitle.get("Welch ANOVA");
  const kw = byTitle.get("Kruskal Dunn");
  check("W17b Brown-Forsythe + Kruskal designs (seq 963)",
    welch?.params.content.experimentalDesign === "BROWN_FORSYTHE_ANOVA" &&
    welch?.params.content.postTests.pairwiseTests.multipleComparisons.statistical.test === "DUNNET_T3" &&
    welch?.sheet.minRequiredVersion.major === 8 &&
    kw?.params.content.experimentalDesign === "KRUSKAL_WALLIS_TEST" &&
    kw?.params.content.postTests.pairwiseTests.multipleComparisons.statistical.test === "DUNN",
    JSON.stringify([welch?.params.content.experimentalDesign, kw?.params.content.experimentalDesign]));
  const none = byTitle.get("ANOVA none");
  const dun = byTitle.get("Dunnett vs A");
  check("W17c no-posthoc + Dunnett control design (seq 963)",
    none?.params.content.postTests.type === "NO_TESTS" &&
    dun?.params.content.postTests.pairwiseTests.pairwiseDesign.type === "ALL_VS_CONTROL" &&
    dun?.params.content.postTests.pairwiseTests.pairwiseDesign.controlID.col.title === "A" &&
    dun?.params.content.postTests.pairwiseTests.multipleComparisons.statistical.test === "DUNNETT",
    JSON.stringify([none?.params.content.postTests.type, dun?.params.content.postTests.pairwiseTests.pairwiseDesign]));
  const one = byTitle.get("One sample");
  const wil = byTitle.get("One Wilcoxon");
  check("W17d one-sample writes ONE_SAMPLE_TESTS (seq 963)",
    one?.sheet.analysisClass === "ONE_SAMPLE_TESTS" &&
    one?.params.content.experimentalDesign === "ONE_SAMPLE_T_TEST" &&
    one?.params.content.calc.hypotheticalValue === 10 &&
    wil?.params.content.experimentalDesign === "WILCOXON_SIGNED_RANK_TEST",
    JSON.stringify([one?.params.content, wil?.params.content.experimentalDesign]));
  check("W17e unobserved variants register, not guessed (seq 963)",
    written.report.analysesNotWritten.some((x) => x.startsWith("Lognormal ANOVA") && x.includes("lognormal")) &&
    written.report.analysesNotWritten.some((x) => x.startsWith("Dunn Sidak") && x.includes("Dunn correction")) &&
    !byTitle.has("Lognormal ANOVA") && !byTitle.has("Dunn Sidak"),
    written.report.analysesNotWritten.join(" | "));
  const fenIDs = [...byTitle.values()].map((x) => x.sheet.fenID);
  check("W17f distinct fenIDs (seq 289)", new Set(fenIDs).size === fenIDs.length, fenIDs.join(","));
  const back = await convertPrism(written.bytes, "w17.prism");
  const backTypes = Object.values(back.project.nodes).filter((n) => n.type === "analysis").map((n) => `${n.name}:${n.analysisType}`).sort();
  check("W17g written analyses read back (round-trip, seq 963)",
    backTypes.filter((x) => x.includes(":anova")).length === 4 &&
    backTypes.some((x) => x.includes("kruskal-wallis")) &&
    backTypes.filter((x) => x.includes("one-sample-t")).length === 2,
    backTypes.join("; "));
  const backAnova = Object.values(back.project.nodes).find((n) => n.name === "ANOVA Tukey") as any;
  const backWelch = Object.values(back.project.nodes).find((n) => n.name === "Welch ANOVA") as any;
  const backOne = Object.values(back.project.nodes).find((n) => n.name === "One sample") as any;
  check("W17h round-trip params preserved (seq 963)",
    backAnova?.analysisParams?.posthoc === "tukey" &&
    backWelch?.analysisParams?.equalSd === false && backWelch?.analysisParams?.posthoc === "t3" &&
    backOne?.analysisParams?.hypotheticalValue === 10,
    JSON.stringify([backAnova?.analysisParams, backWelch?.analysisParams, backOne?.analysisParams]));
}

// Sweep 159 (PRISM write): linear-regression inputs/settings, compare
// effectSizes/inert flags/malformed sets, saved-layout single naming.
{
  const xy = (id: string, cols: string[]) => ({
    id, type: "table", name: id, parentId: null, tableType: "xy",
    data: { columns: cols, rows: [["r1", ...cols.slice(1).map((_, i) => String(i + 1))], ["r2", ...cols.slice(1).map((_, i) => String(i + 2))], ["r3", ...cols.slice(1).map((_, i) => String(i + 4))]] },
  });
  const col = {
    id: "t_col159", type: "table", name: "Cols159", parentId: null, tableType: "column",
    data: { columns: ["Title", "A", "B", "C"], rows: [["r1", "1", "4", "9"], ["r2", "2", "5", "8"], ["r3", "3", "6", "7"]] },
  };
  const lr = (id: string, parentId: string, analysisParams: unknown) => ({
    id, type: "analysis", name: id, parentId, analysisType: "linear-regression", analysisParams,
  });
  const cmp = (id: string, analysisParams: unknown) => ({
    id, type: "analysis", name: id, parentId: "t_col159", analysisType: "compare-two-groups", analysisParams,
  });
  const nodes: Record<string, unknown> = {
    t_xy159: xy("t_xy159", ["Title", "X", "Y1", "Y2"]),
    t_dup159: xy("t_dup159", ["Title", "X", "Y", "Y"]),
    t_zero159: xy("t_zero159", ["Title", "X"]),
    t_col159: col,
    lr_omitted: lr("lr_omitted", "t_xy159", {}),
    lr_ys: lr("lr_ys", "t_xy159", { ys: ["Y2", "Y1"] }),
    lr_zero: lr("lr_zero", "t_zero159", {}),
    lr_warn: lr("lr_warn", "t_xy159", { y: "Y1", weights: "1/y", compareSlopes: true }),
    lr_x: lr("lr_x", "t_xy159", { x: "X", y: "Y1" }),
    lr_fixed: lr("lr_fixed", "t_xy159", { y: "Y1", forceOrigin: true, fixedPoint: { x: 2, y: 3 } }),
    lr_nan: lr("lr_nan", "t_xy159", { y: "Y1", interpolateX: Number.NaN }),
    lr_inf: lr("lr_inf", "t_xy159", { y: "Y1", fixedPoint: { x: Number.POSITIVE_INFINITY, y: 1 } }),
    lr_missing_coord: lr("lr_missing_coord", "t_xy159", { y: "Y1", fixedPoint: { x: 1 } }),
    lr_pin: lr("lr_pin", "t_dup159", { y: "Y", yColumn: 2 }),
    lr_pin_bad: lr("lr_pin_bad", "t_dup159", { y: "Y", yColumn: 99 }),
    lr_pin_moved: lr("lr_pin_moved", "t_dup159", { y: "Z", yColumn: 1 }),
    cmp_default: cmp("cmp_default", { sets: ["A", "B"] }),
    cmp_no_effect: cmp("cmp_no_effect", { sets: ["A", "B"], effectSizes: false }),
    cmp_inert_ratio: cmp("cmp_inert_ratio", { sets: ["A", "B"], paired: false, gaussian: true, ratio: true }),
    cmp_inert_lognormal: cmp("cmp_inert_lognormal", { sets: ["A", "B"], paired: true, gaussian: true, lognormal: true }),
    cmp_inert_bayes_tost: cmp("cmp_inert_bayes_tost", { sets: ["A", "B"], gaussian: false, bayesFactor: true, equivalenceLower: -1, equivalenceUpper: 1 }),
    cmp_inert_welch_bayes: cmp("cmp_inert_welch_bayes", { sets: ["A", "B"], gaussian: true, equalVariance: false, bayesFactor: true }),
    cmp_ratio: cmp("cmp_ratio", { sets: ["A", "B"], paired: true, gaussian: true, ratio: true }),
    cmp_lognormal: cmp("cmp_lognormal", { sets: ["A", "B"], paired: false, gaussian: true, lognormal: true }),
    cmp_bayes: cmp("cmp_bayes", { sets: ["A", "B"], gaussian: true, equalVariance: true, bayesFactor: true }),
    cmp_tost: cmp("cmp_tost", { sets: ["A", "B"], gaussian: true, equivalenceLower: -1, equivalenceUpper: 1 }),
    cmp_sets_bad: cmp("cmp_sets_bad", { sets: ["A", 2] }),
  };
  const proj159 = {
    nodes,
    rootOrder: ["t_xy159", "t_dup159", "t_zero159", "t_col159"],
    childOrder: {
      t_xy159: ["lr_omitted", "lr_ys", "lr_warn", "lr_x", "lr_fixed", "lr_nan", "lr_inf", "lr_missing_coord"],
      t_dup159: ["lr_pin", "lr_pin_bad", "lr_pin_moved"],
      t_zero159: ["lr_zero"],
      t_col159: ["cmp_default", "cmp_no_effect", "cmp_inert_ratio", "cmp_inert_lognormal", "cmp_inert_bayes_tost", "cmp_inert_welch_bayes", "cmp_ratio", "cmp_lognormal", "cmp_bayes", "cmp_tost", "cmp_sets_bad"],
    },
    activeNodeId: "t_xy159",
    savedLayouts: [{ id: "lay159", name: "Preset159", style: {} }],
  };
  const written = await writePrism(proj159 as never, "2.15.14");
  const z = await JSZip.loadAsync(written.bytes);
  const byTitle = new Map<string, { sheet: any; params: any }>();
  for (const path of Object.keys(z.files)) {
    if (!path.startsWith("analyses/") || !path.endsWith("/sheet.json")) continue;
    const uid = path.split("/")[1];
    const sheet = JSON.parse(await z.file(path)!.async("string"));
    const params = JSON.parse(await z.file(`analyses/${uid}/parameters.json`)!.async("string"));
    byTitle.set(sheet.title, { sheet, params });
  }
  const inputsOf = (name: string) => (byTitle.get(name)?.sheet.inputDataSets ?? []).map((i: any) => [i.title, i.idx]);
  const notWritten = written.report.analysesNotWritten.join("\n");
  const msgs = written.report.issues.map((i) => i.message).join("\n");
  check("S159a omitted y inputs first Y only; ys inputs in order; zero Y registers",
    JSON.stringify(inputsOf("lr_omitted")) === JSON.stringify([["Y1", "A"]]) &&
    JSON.stringify(inputsOf("lr_ys")) === JSON.stringify([["Y2", "B"], ["Y1", "A"]]) &&
    !byTitle.has("lr_zero") && notWritten.includes("lr_zero") && notWritten.includes("no Y datasets"),
    `${JSON.stringify(inputsOf("lr_omitted"))} ${JSON.stringify(inputsOf("lr_ys"))} | ${notWritten.replace(/\n/g, " | ")}`);
  check("S159b weights/compareSlopes warned, x registers",
    byTitle.has("lr_warn") && msgs.includes("lr_warn") && msgs.includes("its weights (1/y)") &&
    msgs.includes("its slope comparison") && !byTitle.has("lr_x") && notWritten.includes("lr_x"),
    msgs.replace(/\n/g, " | "));
  check("S159c fixedPoint wins over forceOrigin; non-finite/missing coords register",
    JSON.stringify(byTitle.get("lr_fixed")?.params.content.model.fixedPoint) === JSON.stringify({ x: 2, y: 3 }) &&
    !byTitle.has("lr_nan") && !byTitle.has("lr_inf") && !byTitle.has("lr_missing_coord") &&
    notWritten.includes("lr_nan") && notWritten.includes("lr_inf") && notWritten.includes("lr_missing_coord"),
    `${JSON.stringify(byTitle.get("lr_fixed")?.params.content.model)} | ${notWritten.replace(/\n/g, " | ")}`);
  check("S159d yColumn pin resolves duplicate title by position; bad/moved pins register",
    JSON.stringify(inputsOf("lr_pin")) === JSON.stringify([["Y", "B"]]) &&
    !byTitle.has("lr_pin_bad") && !byTitle.has("lr_pin_moved") &&
    notWritten.includes("lr_pin_bad") && notWritten.includes("lr_pin_moved"),
    `${JSON.stringify(inputsOf("lr_pin"))} | ${notWritten.replace(/\n/g, " | ")}`);
  check("S159e effectSizes defaults true, explicit false kept",
    byTitle.get("cmp_default")?.params.content.report.effectSizes === true &&
    byTitle.get("cmp_no_effect")?.params.content.report.effectSizes === false,
    JSON.stringify([byTitle.get("cmp_default")?.params.content.report, byTitle.get("cmp_no_effect")?.params.content.report]));
  check("S159f inert compare flags write; applicable ratio/lognormal/Bayes/TOST register",
    ["cmp_inert_ratio", "cmp_inert_lognormal", "cmp_inert_bayes_tost", "cmp_inert_welch_bayes"].every((n) => byTitle.has(n)) &&
    ["cmp_ratio", "cmp_lognormal", "cmp_bayes", "cmp_tost"].every((n) => !byTitle.has(n) && notWritten.includes(n)),
    notWritten.replace(/\n/g, " | "));
  check("S159g malformed sets registers instead of first-two fallback",
    !byTitle.has("cmp_sets_bad") && notWritten.includes("cmp_sets_bad") && notWritten.includes("malformed"),
    notWritten.replace(/\n/g, " | "));
  const pzfx159 = writePzfx(proj159 as never, "2.15.14");
  const loss159 = writeLossReport(written.report, "s159.hlx", "s159.prism");
  check("S159h saved-layout preset named once in prism/pzfx reports and loss summary",
    !msgs.includes("Preset159") &&
    formatWriteReport(written.report).split("Preset159").length === 2 &&
    formatPzfxWriteReport(pzfx159.report).split("Preset159").length === 2 &&
    loss159.dropped.filter((d) => d.includes("Preset159")).length === 1 &&
    !loss159.warnings.some((w) => w.message.includes("Preset159")),
    `${formatWriteReport(written.report).split("\n").filter((l) => l.includes("Preset159")).join(" | ")} || ${loss159.dropped.join(" | ")}`);
}



// W18 (seq 963 remainder): two-way-anova / chi-square / correlation /
// multiple-regression write to .prism (TWO_WAY_ANOVA / CONTINGENCY_TABLE
// / CORRELATION / MULTIPLE_LINEAR_REGRESSION, seq701 specimen shapes)
// and read back; unobserved variants register instead of guessing.
// (Descriptive/ROC/Spearman/Yates/trend/RM shapes landed with the
// seq963 specimens — W19 below; Yates therefore writes here, and
// descriptive/ROC on this MV table still register: column only.)
{
  const proj = {
    nodes: {
      t_grp: { id: "t_grp", type: "table", name: "Grouped", parentId: null, tableType: "grouped",
        data: { columns: ["Title", "Control:Y1", "Control:Y2", "Treated:Y1", "Treated:Y2"],
          rows: [["r1","1","2","5","6"],["r2","2","3","6","7"],["r3","3","4","7","8"]] } },
      t_cont: { id: "t_cont", type: "table", name: "Cont", parentId: null, tableType: "contingency",
        data: { columns: ["Title", "Event", "NoEvent"], rows: [["A","10","20"],["B","15","5"]] } },
      t_mv: { id: "t_mv", type: "table", name: "MV", parentId: null, tableType: "multiple",
        data: { columns: ["Title", "Y", "X1", "X2", "Cat"],
          rows: [["r1","0","1","2","a"],["r2","0","2","1","b"],["r3","1","3","4","a"],["r4","1","4","3","b"]] } },
      a_2way: { id: "a_2way", type: "analysis", name: "2way Sidak", parentId: "t_grp", analysisType: "two-way-anova",
        analysisParams: { design: "ordinary", posthoc: "sidak", posthocTarget: "groups", posthocFamily: "single", effectSizes: true } },
      a_2none: { id: "a_2none", type: "analysis", name: "2way none", parentId: "t_grp", analysisType: "two-way-anova",
        analysisParams: { design: "ordinary", posthoc: "none", posthocTarget: "groups" } },
      a_2rows: { id: "a_2rows", type: "analysis", name: "2way rows Tukey", parentId: "t_grp", analysisType: "two-way-anova",
        analysisParams: { design: "ordinary", posthoc: "tukey", posthocTarget: "rows" } },
      a_2np: { id: "a_2np", type: "analysis", name: "2way nonparametric", parentId: "t_grp", analysisType: "two-way-anova",
        analysisParams: { design: "nonparametric", posthoc: "none", posthocTarget: "groups" } },
      a_2cells: { id: "a_2cells", type: "analysis", name: "2way cells", parentId: "t_grp", analysisType: "two-way-anova",
        analysisParams: { design: "ordinary", posthoc: "tukey", posthocTarget: "cells" } },
      a_fisher: { id: "a_fisher", type: "analysis", name: "Fisher BP", parentId: "t_cont", analysisType: "chi-square",
        analysisParams: { test: "fisher", oddsRatio: "baptista-pike" } },
      a_chi: { id: "a_chi", type: "analysis", name: "Chi square", parentId: "t_cont", analysisType: "chi-square",
        analysisParams: { test: "chi-square" } },
      a_yates: { id: "a_yates", type: "analysis", name: "Yates", parentId: "t_cont", analysisType: "chi-square",
        analysisParams: { test: "yates" } },
      a_corr: { id: "a_corr", type: "analysis", name: "Pearson corr", parentId: "t_mv", analysisType: "correlation-matrix",
        analysisParams: { method: "pearson" } },
      a_spear: { id: "a_spear", type: "analysis", name: "Spearman corr", parentId: "t_mv", analysisType: "correlation",
        analysisParams: { method: "spearman" } },
      a_mlr: { id: "a_mlr", type: "analysis", name: "MLR", parentId: "t_mv", analysisType: "multiple-regression",
        analysisParams: { dependent: "Y", predictors: ["X1", "X2"] } },
      a_mlr_cat: { id: "a_mlr_cat", type: "analysis", name: "MLR categorical", parentId: "t_mv", analysisType: "multiple-regression",
        analysisParams: { dependent: "Y", predictors: ["X1", "Cat"] } },
      a_logi: { id: "a_logi", type: "analysis", name: "Logistic", parentId: "t_mv", analysisType: "multiple-logistic-regression",
        analysisParams: { dependent: "Y", predictors: ["X1", "X2"], ciMethod: "profile" } },
      a_desc: { id: "a_desc", type: "analysis", name: "Descriptives", parentId: "t_mv", analysisType: "descriptive-statistics",
        analysisParams: {} },
      a_roc: { id: "a_roc", type: "analysis", name: "ROC", parentId: "t_mv", analysisType: "roc-curve",
        analysisParams: {} },
      t_xy963: { id: "t_xy963", type: "table", name: "XY963", parentId: null, tableType: "xy",
        data: { columns: ["Title", "X", "MethodA:Y1", "MethodB:Y1"],
          rows: [[null,"1","10.2","10.6"],[null,"2","20.1","20.9"],[null,"3","29.8","30.4"],[null,"4","40.3","41.2"]] } },
      a_ba: { id: "a_ba", type: "analysis", name: "BA", parentId: "t_xy963", analysisType: "bland-altman",
        analysisParams: { sets: ["MethodA", "MethodB"] } },
      a_deming: { id: "a_deming", type: "analysis", name: "Deming", parentId: "t_xy963", analysisType: "deming-regression",
        analysisParams: { y: "MethodB", lambda: 4 } },
      a_auc: { id: "a_auc", type: "analysis", name: "AUC", parentId: "t_xy963", analysisType: "area-under-curve",
        analysisParams: { baseline: 0, ignorePeaksBelow: 0, peaksAboveBaselineOnly: false } },
    },
    rootOrder: ["t_grp", "t_cont", "t_mv", "t_xy963"],
    childOrder: {
      t_grp: ["a_2way", "a_2none", "a_2rows", "a_2np", "a_2cells"],
      t_cont: ["a_fisher", "a_chi", "a_yates"],
      t_mv: ["a_corr", "a_spear", "a_mlr", "a_mlr_cat", "a_logi", "a_desc", "a_roc"],
      t_xy963: ["a_ba", "a_deming", "a_auc"],
    },
    activeNodeId: "t_grp",
  };
  const written = await writePrism(proj as never, "2.15.17");
  const z = await JSZip.loadAsync(written.bytes);
  const byTitle = new Map<string, { sheet: any; params: any }>();
  for (const path of Object.keys(z.files)) {
    if (!path.startsWith("analyses/") || !path.endsWith("/sheet.json")) continue;
    const uid = path.split("/")[1];
    const sheet = JSON.parse(await z.file(path)!.async("string"));
    const params = JSON.parse(await z.file(`analyses/${uid}/parameters.json`)!.async("string"));
    byTitle.set(sheet.title, { sheet, params });
  }
  const tw = byTitle.get("2way Sidak");
  check("W18a two-way writes TWO_WAY_ANOVA + Sidak single-family (seq 963)",
    !!tw && tw.sheet.analysisClass === "TWO_WAY_ANOVA" &&
    tw.params.$id === "analyses/two_way_anova/parameters.schema.json" &&
    tw.params.version === "0.0.2" &&
    tw.params.content.experimentalDesign === "ORDINARY_ANOVA" &&
    tw.params.content.postTests.pairwiseTests.meansDesignType === "COMPARE_CELLS_BY_COLUMNS_WITHIN_ROWS_SINGLE_FAMILY" &&
    tw.params.content.postTests.pairwiseTests.multipleComparisons.statistical.test === "BONFERRONI_SIDAK" &&
    tw.params.content.report.effectSizes === true &&
    tw.params.content.options.includeInteractionTerm === true &&
    JSON.stringify(tw.sheet.inputDataSets.map((i: any) => [i.title, i.idx])) === JSON.stringify([["Control","A"],["Treated","B"]]) &&
    tw.sheet.isCalculated === false && tw.sheet.resultSheets.length === 0,
    JSON.stringify(tw?.params.content.postTests ?? null));
  const twn = byTitle.get("2way none");
  const twr = byTitle.get("2way rows Tukey");
  check("W18b two-way no-posthoc + rows target (seq 963)",
    twn?.params.content.postTests.type === "NO_TESTS" &&
    twr?.params.content.postTests.pairwiseTests.meansDesignType === "COMPARE_CELLS_BY_ROWS_WITHIN_COLUMNS" &&
    twr?.params.content.postTests.pairwiseTests.multipleComparisons.statistical.test === "TUKEY",
    JSON.stringify([twn?.params.content.postTests.type, twr?.params.content.postTests.pairwiseTests.meansDesignType]));
  const fisher = byTitle.get("Fisher BP");
  const chi = byTitle.get("Chi square");
  check("W18c contingency writes CONTINGENCY_TABLE methods (seq 963)",
    fisher?.sheet.analysisClass === "CONTINGENCY_TABLE" &&
    fisher?.params.content.calc.method === "FISHER_EXACT_TEST" &&
    fisher?.params.content.calc.oddsRatio.calculate === true &&
    fisher?.params.content.calc.oddsRatio.ciMethod === "CI_ODDS_RATIO_METHOD_BAPTISTA_PIKE" &&
    chi?.params.content.calc.method === "CHI_SQUARE_TEST" &&
    chi?.params.content.calc.oddsRatio.calculate === false,
    JSON.stringify([fisher?.params.content.calc, chi?.params.content.calc.method]));
  const corr = byTitle.get("Pearson corr");
  check("W18d correlation-matrix writes CORRELATION parametric, Cat excluded (seq 963, sweep 161)",
    corr?.sheet.analysisClass === "CORRELATION" &&
    corr?.params.content.experimentalDesign === "PARAMETRIC" &&
    corr?.params.content.pairwiseDesign.type === "ALL_VS_ALL" &&
    JSON.stringify(corr?.sheet.inputDataSets.map((i: any) => i.title)) === JSON.stringify(["Y", "X1", "X2"]) &&
    written.report.issues.some((i) => i.message.includes("Pearson corr") && i.message.includes("“Cat”")),
    JSON.stringify(corr?.params.content ?? null));
  const mlr = byTitle.get("MLR");
  check("W18e multiple regression writes MULTIPLE_LINEAR_REGRESSION (seq 963)",
    mlr?.sheet.analysisClass === "MULTIPLE_LINEAR_REGRESSION" &&
    mlr?.params.version === "0.1.0" &&
    mlr?.params.content.model.regressionType === "LS" &&
    mlr?.params.content.model.dependentVariable.col.title === "Y" &&
    JSON.stringify(mlr?.params.content.model.modelDef.map((c: any) => [c.componentType, c.variables.map((v: any) => v.col.title)])) ===
      JSON.stringify([["INTERCEPT", []], ["ADDITIVE", ["X1"]], ["ADDITIVE", ["X2"]]]) &&
    mlr?.params.content.model.weighting.type === "NO_WEIGHTING" &&
    JSON.stringify(mlr?.sheet.inputDataSets.map((i: any) => i.title)) === JSON.stringify(["Y", "X1", "X2"]),
    JSON.stringify(mlr?.params.content.model ?? null));
  const logi = byTitle.get("Logistic");
  check("W18e2 multiple logistic writes MULTIPLE_LOGISTIC_REGRESSION (seq963d specimen)",
    logi?.sheet.analysisClass === "MULTIPLE_LOGISTIC_REGRESSION" &&
    logi?.params.$id === "analyses/multiple_logistic_regression/parameters.schema.json" &&
    logi?.params.content.model.dependentVariable.col.title === "Y" &&
    logi?.params.content.model.outcome0.value === "0" &&
    logi?.params.content.model.outcome1.value === "1" &&
    logi?.params.content.confidence.ciMethod === "PROFILE_LIKELIHOOD" &&
    logi?.params.content.diagnostics.roc === true &&
    JSON.stringify(logi?.sheet.inputDataSets.map((i: any) => i.title)) === JSON.stringify(["Y", "X1", "X2"]),
    JSON.stringify(logi?.params.content.model ?? null));
  const ba = byTitle.get("BA");
  const dem = byTitle.get("Deming");
  const auc963 = byTitle.get("AUC");
  check("W18e3 BA/Deming/AUC write seq963d specimen shapes",
    ba?.sheet.analysisClass === "BLAND_ALTMAN" &&
    ba?.params.content.calc.type === "A_MINUS_B" &&
    ba?.params.content.data.methodAID.col.title === "MethodA:Y1" &&
    dem?.sheet.analysisClass === "DEMING_REGRESSION" &&
    dem?.params.content.model.sdType === "DIFFERENT_SD" &&
    dem?.params.content.model.ySD === 2 &&
    dem?.params.content.graph.regressionLineRange.minX.value === 1 &&
    auc963?.sheet.analysisClass === "AREA_UNDER_CURVE" &&
    auc963?.params.content.calc.peak.height.minimumAmplitudePercentage === 0 &&
    auc963?.params.content.calc.peak.calcPositivePeaksOnly === false,
    JSON.stringify([ba?.params.content, dem?.params.content.model, auc963?.params.content.calc]));
  check("W18f unobserved variants register, not guessed (seq 963)",
    written.report.analysesNotWritten.some((x) => x.startsWith("2way nonparametric") && x.includes("nonparametric")) &&
    written.report.analysesNotWritten.some((x) => x.startsWith("2way cells") && x.includes("cells")) &&
    byTitle.get("Yates")?.params.content.calc.method === "YATES_CONTINUITY_CORRECTED_CHI_SQUARE_TEST" &&
    written.report.analysesNotWritten.some((x) => x.startsWith("Spearman corr") && x.includes("not an XY table")) &&
    written.report.analysesNotWritten.some((x) => x.startsWith("MLR categorical") && x.includes("categorical")) &&
    written.report.analysesNotWritten.some((x) => x.startsWith("Descriptives")) &&
    written.report.analysesNotWritten.some((x) => x.startsWith("ROC")) &&
    !byTitle.has("2way nonparametric") && !byTitle.has("MLR categorical"),
    written.report.analysesNotWritten.join(" | "));
  const fenIDs = [...byTitle.values()].map((x) => x.sheet.fenID);
  check("W18g distinct fenIDs (seq 289)", new Set(fenIDs).size === fenIDs.length, fenIDs.join(","));
  const back = await convertPrism(written.bytes, "w18.prism");
  const backNodes = Object.values(back.project.nodes).filter((n) => n.type === "analysis") as any[];
  const backTypes = backNodes.map((n) => `${n.name}:${n.analysisType}`).sort();
  check("W18h written analyses read back (round-trip, seq 963)",
    backTypes.filter((x) => x.includes(":two-way-anova")).length === 3 &&
    backTypes.filter((x) => x.includes(":chi-square")).length === 3 &&
    backTypes.some((x) => x.includes(":correlation-matrix")) &&
    backTypes.some((x) => x.includes(":multiple-regression")) &&
    backTypes.some((x) => x.includes(":multiple-logistic-regression")) &&
    backTypes.some((x) => x.includes(":bland-altman")) &&
    backTypes.some((x) => x.includes(":deming-regression")) &&
    backTypes.some((x) => x.includes(":area-under-curve")),
    backTypes.join("; "));
  const back2 = backNodes.find((n) => n.name === "2way Sidak");
  const backFisher = backNodes.find((n) => n.name === "Fisher BP");
  const backMlr = backNodes.find((n) => n.name === "MLR");
  const backCorr = backNodes.find((n) => n.name === "Pearson corr");
  check("W18i round-trip params preserved (seq 963)",
    back2?.analysisParams?.posthoc === "sidak" &&
    back2?.analysisParams?.posthocTarget === "groups" &&
    back2?.analysisParams?.posthocFamily === "single" &&
    backFisher?.analysisParams?.test === "fisher" &&
    backFisher?.analysisParams?.oddsRatio === "baptista-pike" &&
    backMlr?.analysisParams?.dependent === "Y" &&
    JSON.stringify(backMlr?.analysisParams?.predictors) === JSON.stringify(["X1", "X2"]) &&
    JSON.stringify(backMlr?.analysisParams?.sets) === JSON.stringify(["Y", "X1", "X2"]) &&
    JSON.stringify(backCorr?.analysisParams?.sets) === JSON.stringify(["Y", "X1", "X2"]) &&
    JSON.stringify(backFisher?.analysisParams?.sets) === JSON.stringify(["Event", "NoEvent"]) &&
    backFisher?.analysisParams?.effectSizes === false,
    JSON.stringify([back2?.analysisParams, backFisher?.analysisParams, backMlr?.analysisParams, backCorr?.analysisParams]));
}


// Sweep 160 (PRISM write): ANOVA/KW effectSizes default, compared only
// narrows pair corrections, malformed/kind-mismatched params register,
// one-sample inert extras, prototype posthoc.
{
  const col = {
    id: "t_col160", type: "table", name: "Cols160", parentId: null, tableType: "column",
    data: { columns: ["Title", "A", "B", "C"], rows: [["r1", "1", "4", "9"], ["r2", "2", "5", "8"], ["r3", "3", "6", "7"]] },
  };
  const ana = (id: string, analysisType: string, analysisParams: unknown) => ({
    id, type: "analysis", name: id, parentId: "t_col160", analysisType, analysisParams,
  });
  const nodes: Record<string, unknown> = {
    t_col160: col,
    anova_default: ana("anova_default", "anova", { posthoc: "tukey", sets: ["A", "B", "C"] }),
    anova_no_effect: ana("anova_no_effect", "anova", { posthoc: "none", effectSizes: false, sets: ["A", "B"] }),
    kw_default: ana("kw_default", "kruskal-wallis", { posthoc: "dunn", sets: ["A", "B", "C"] }),
    kw_no_effect: ana("kw_no_effect", "kruskal-wallis", { posthoc: "none", effectSizes: false, sets: ["A", "B", "C"] }),
    tukey_compared: ana("tukey_compared", "anova", { posthoc: "tukey", compared: ["A\u0000B"], sets: ["A", "B", "C"] }),
    bonf_compared: ana("bonf_compared", "anova", { posthoc: "bonferroni", compared: ["A\u0000B"], sets: ["A", "B", "C"] }),
    dun_compared: ana("dun_compared", "anova", { posthoc: "dunnett", control: "A", compared: ["A\u0000B"], sets: ["A", "B", "C"] }),
    none_compared: ana("none_compared", "anova", { posthoc: "none", compared: ["A\u0000B"], sets: ["A", "B"] }),
    wil_inert: ana("wil_inert", "one-sample-t", { hypotheticalValue: 0, gaussian: false, lognormal: true, bayesFactor: true, equivalenceLower: -1, equivalenceUpper: 1, sets: ["A"] }),
    bad_sets: ana("bad_sets", "anova", { posthoc: "none", sets: ["A", 2] }),
    bad_compared: ana("bad_compared", "anova", { posthoc: "bonferroni", compared: "A\u0000B", sets: ["A", "B", "C"] }),
    bad_posthoc: ana("bad_posthoc", "anova", { posthoc: 3, sets: ["A", "B", "C"] }),
    kw_tukey: ana("kw_tukey", "kruskal-wallis", { posthoc: "tukey", sets: ["A", "B", "C"] }),
    anova_dunn: ana("anova_dunn", "anova", { posthoc: "dunn", sets: ["A", "B", "C"] }),
    t3_equal: ana("t3_equal", "anova", { posthoc: "t3", sets: ["A", "B", "C"] }),
    gh_equal: ana("gh_equal", "anova", { posthoc: "games-howell", equalSd: true, sets: ["A", "B", "C"] }),
    bad_hypo: ana("bad_hypo", "one-sample-t", { hypotheticalValue: "5", sets: ["A"] }),
    ctor_posthoc: ana("ctor_posthoc", "anova", { posthoc: "constructor", sets: ["A", "B", "C"] }),
  };
  const proj160 = {
    nodes,
    rootOrder: ["t_col160"],
    childOrder: { t_col160: Object.keys(nodes).filter((k) => k !== "t_col160") },
    activeNodeId: "t_col160",
  };
  const written = await writePrism(proj160 as never, "2.15.16");
  const z = await JSZip.loadAsync(written.bytes);
  const byTitle = new Map<string, { sheet: any; params: any }>();
  for (const path of Object.keys(z.files)) {
    if (!path.startsWith("analyses/") || !path.endsWith("/sheet.json")) continue;
    const uid = path.split("/")[1];
    const sheet = JSON.parse(await z.file(path)!.async("string"));
    const params = JSON.parse(await z.file(`analyses/${uid}/parameters.json`)!.async("string"));
    byTitle.set(sheet.title, { sheet, params });
  }
  const notWritten = written.report.analysesNotWritten.join("\n");
  const designOf = (name: string) =>
    byTitle.get(name)?.params.content.postTests?.pairwiseTests?.pairwiseDesign;
  check("S160a ANOVA/KW effectSizes defaults true, explicit false kept",
    byTitle.get("anova_default")?.params.content.report.effectSizes === true &&
    byTitle.get("anova_no_effect")?.params.content.report.effectSizes === false &&
    byTitle.get("kw_default")?.params.content.report.effectSizes === true &&
    byTitle.get("kw_no_effect")?.params.content.report.effectSizes === false,
    JSON.stringify(["anova_default", "anova_no_effect", "kw_default", "kw_no_effect"].map((n) => byTitle.get(n)?.params.content.report)));
  check("S160b compared narrows only pair corrections (tukey all-pairs, bonferroni selected)",
    designOf("tukey_compared")?.type === "ALL_VS_ALL" &&
    designOf("bonf_compared")?.type === "SELECTED_PAIRS" &&
    designOf("bonf_compared")?.selectedPairIDList.length === 1,
    JSON.stringify([designOf("tukey_compared"), designOf("bonf_compared")]));
  check("S160c inert compared (none/Dunnett) and Wilcoxon extras write",
    byTitle.get("none_compared")?.params.content.postTests.type === "NO_TESTS" &&
    designOf("dun_compared")?.type === "ALL_VS_CONTROL" &&
    byTitle.get("wil_inert")?.params.content.experimentalDesign === "WILCOXON_SIGNED_RANK_TEST",
    notWritten.replace(/\n/g, " | "));
  check("S160d malformed/kind-mismatched/equal-SD/hypothetical/constructor register",
    ["bad_sets", "bad_compared", "bad_posthoc", "kw_tukey", "anova_dunn", "t3_equal", "gh_equal", "bad_hypo", "ctor_posthoc"]
      .every((n) => !byTitle.has(n) && notWritten.includes(n)),
    notWritten.replace(/\n/g, " | "));
  const back = await convertPrism(written.bytes, "s160.prism");
  const backParams = (name: string) =>
    (Object.values(back.project.nodes).find((n) => n.name === name) as any)?.analysisParams;
  check("S160f imported compared is the canonical pairKey (NUL-joined, sweep 161)",
    JSON.stringify(backParams("bonf_compared")?.compared) === JSON.stringify(["A\u0000B"]),
    JSON.stringify(backParams("bonf_compared")?.compared));
  check("S160e KW/one-sample effectSizes round-trip (false kept, absent defaults true)",
    backParams("kw_default")?.effectSizes === true &&
    backParams("kw_no_effect")?.effectSizes === false &&
    backParams("wil_inert")?.effectSizes === true,
    JSON.stringify([backParams("kw_default"), backParams("kw_no_effect"), backParams("wil_inert")]));
}


// Sweep 161 (PRISM): pairKey separator, sets subsets, correlation
// semantics, two-way/chi defaults and single-family refusals, effective
// contingency shape, MLR variable types/fallback, multivariable table
// shape, malformed/prototype params, importer sets/intercept/variableInfo.
// Pins are UNRUN in the fix lane (no builds); the gate runs them.
{
  const mv161 = {
    id: "t_mv161", type: "table", name: "MV161", parentId: null, tableType: "multiple",
    data: {
      columns: ["Title", "Y", "X1", "X2", "Cat", "Empty", "Code", "Label"],
      rows: [
        ["r1", "3", "1", "2", "a", null, "1", "id1"],
        ["r2", "5", "2", "1", "b", null, "2", "id2"],
        ["r3", "7", "3", "4", "a", null, "1", "id3"],
        ["r4", "9", "4", "3", "b", null, "2", "id4"],
      ],
      variableTypes: {
        Code: { type: "categorical", manual: true },
        Label: { type: "label", manual: true },
      },
      labelVariable: "Label",
    },
  };
  const cont161 = {
    id: "t_cont161", type: "table", name: "Cont161", parentId: null, tableType: "contingency",
    data: { columns: ["Title", "A", "B", "Empty"], rows: [["r1", "10", "20", null], ["r2", "15", "5", null], ["r3", null, "7", null]] },
  };
  const cont3 = {
    id: "t_cont3", type: "table", name: "Cont3", parentId: null, tableType: "contingency",
    data: { columns: ["Title", "A", "B"], rows: [["r1", "10", "20"], ["r2", "15", "5"], ["r3", "8", "9"]] },
  };
  const grp161 = {
    id: "t_grp161", type: "table", name: "Grp161", parentId: null, tableType: "grouped",
    data: { columns: ["Title", "Control:Y1", "Control:Y2", "Treated:Y1", "Treated:Y2"],
      rows: [["r1", "1", "2", "5", "6"], ["r2", "2", "3", "6", "7"], ["r3", "3", "4", "7", "8"]] },
  };
  const xy161 = {
    id: "t_xy161", type: "table", name: "XY161", parentId: null, tableType: "xy",
    data: { columns: ["Title", "X", "Ya", "Yb"], rows: [["r1", "1", "2", "9"], ["r2", "2", "4", "7"], ["r3", "3", "6", "5"], ["r4", "4", "8", "3"]] },
  };
  const ana161 = (id: string, parentId: string, analysisType: string, analysisParams: unknown) => ({
    id, type: "analysis", name: id, parentId, analysisType, analysisParams,
  });
  const nodes161: Record<string, unknown> = {
    t_mv161: mv161, t_cont161: cont161, t_cont3: cont3, t_grp161: grp161, t_xy161: xy161,
    corr_sets: ana161("corr_sets", "t_mv161", "correlation-matrix", { method: "pearson", sets: ["Y", "X1"] }),
    corr_default: ana161("corr_default", "t_mv161", "correlation-matrix", { method: "pearson" }),
    corr_no_effect: ana161("corr_no_effect", "t_mv161", "correlation-matrix", { method: "pearson", effectSizes: false, sets: ["Y", "X1"] }),
    plain_corr_mv: ana161("plain_corr_mv", "t_mv161", "correlation", { method: "pearson" }),
    corr_bad_sets: ana161("corr_bad_sets", "t_mv161", "correlation-matrix", { method: "pearson", sets: ["Y", "Nope"] }),
    corr_dup_sets: ana161("corr_dup_sets", "t_mv161", "correlation-matrix", { method: "pearson", sets: ["Y", "Y"] }),
    corr_malformed_sets: ana161("corr_malformed_sets", "t_mv161", "correlation-matrix", { method: "pearson", sets: "Y" }),
    mlr_sets: ana161("mlr_sets", "t_mv161", "multiple-regression", { dependent: "Y", sets: ["Y", "X1", "X2"] }),
    mlr_fallback: ana161("mlr_fallback", "t_mv161", "multiple-regression", { dependent: "Y" }),
    mlr_label_excluded: ana161("mlr_label_excluded", "t_mv161", "multiple-regression", { dependent: "Y", sets: ["Y", "X1", "Label", "Empty"] }),
    mlr_code: ana161("mlr_code", "t_mv161", "multiple-regression", { dependent: "Y", predictors: ["Code"] }),
    mlr_empty: ana161("mlr_empty", "t_mv161", "multiple-regression", { dependent: "Y", predictors: ["Empty"] }),
    mlr_outside_sets: ana161("mlr_outside_sets", "t_mv161", "multiple-regression", { dependent: "Y", predictors: ["X2"], sets: ["Y", "X1"] }),
    mlr_dup_pred: ana161("mlr_dup_pred", "t_mv161", "multiple-regression", { dependent: "Y", predictors: ["X1", "X1"] }),
    chi_default: ana161("chi_default", "t_cont161", "chi-square", {}),
    chi_sets: ana161("chi_sets", "t_cont161", "chi-square", { test: "chi-square", sets: ["A", "B"], effectSizes: false }),
    chi_bad_sets: ana161("chi_bad_sets", "t_cont161", "chi-square", { sets: ["A", "Nope"] }),
    chi_fisher3: ana161("chi_fisher3", "t_cont3", "chi-square", { test: "fisher" }),
    chi_bp3: ana161("chi_bp3", "t_cont3", "chi-square", { test: "chi-square", oddsRatio: "baptista-pike" }),
    chi_bad_test: ana161("chi_bad_test", "t_cont3", "chi-square", { test: "bogus" }),
    chi_malformed_test: ana161("chi_malformed_test", "t_cont3", "chi-square", { test: 3 }),
    tw_default: ana161("tw_default", "t_grp161", "two-way-anova", { design: "ordinary", posthoc: "sidak", posthocTarget: "groups", posthocFamily: "single" }),
    tw_sphericity: ana161("tw_sphericity", "t_grp161", "two-way-anova", { design: "ordinary", posthoc: "none", posthocTarget: "groups", sphericity: false }),
    tw_single_tukey: ana161("tw_single_tukey", "t_grp161", "two-way-anova", { design: "ordinary", posthoc: "tukey", posthocTarget: "groups", posthocFamily: "single" }),
    tw_single_none: ana161("tw_single_none", "t_grp161", "two-way-anova", { design: "ordinary", posthoc: "none", posthocTarget: "groups", posthocFamily: "single" }),
    tw_family_bogus: ana161("tw_family_bogus", "t_grp161", "two-way-anova", { design: "ordinary", posthoc: "sidak", posthocTarget: "groups", posthocFamily: "bogus" }),
    tw_design_malformed: ana161("tw_design_malformed", "t_grp161", "two-way-anova", { design: 3, posthoc: "none", posthocTarget: "groups" }),
    tw_posthoc_malformed: ana161("tw_posthoc_malformed", "t_grp161", "two-way-anova", { design: "ordinary", posthoc: 3, posthocTarget: "groups" }),
    tw_target_malformed: ana161("tw_target_malformed", "t_grp161", "two-way-anova", { design: "ordinary", posthoc: "none", posthocTarget: 3 }),
    tw_target_bogus: ana161("tw_target_bogus", "t_grp161", "two-way-anova", { design: "ordinary", posthoc: "none", posthocTarget: "bogus" }),
    tw_compared_malformed: ana161("tw_compared_malformed", "t_grp161", "two-way-anova", { design: "ordinary", posthoc: "sidak", posthocTarget: "groups", compared: "x" }),
    tw_fdrq_string: ana161("tw_fdrq_string", "t_grp161", "two-way-anova", { design: "ordinary", posthoc: "fdr", posthocTarget: "groups", fdrQ: "5" }),
    tw_fdrq_floor: ana161("tw_fdrq_floor", "t_grp161", "two-way-anova", { design: "ordinary", posthoc: "fdr", posthocTarget: "groups", fdrQ: 0.001 }),
    tw_fdr_ctor: ana161("tw_fdr_ctor", "t_grp161", "two-way-anova", { design: "ordinary", posthoc: "fdr", posthocTarget: "groups", fdrMethod: "constructor" }),
    tw_posthoc_ctor: ana161("tw_posthoc_ctor", "t_grp161", "two-way-anova", { design: "ordinary", posthoc: "constructor", posthocTarget: "groups" }),
    xy_corr_matrix: ana161("xy_corr_matrix", "t_xy161", "correlation", { method: "pearson", mode: "matrix" }),
    xy_corr_default: ana161("xy_corr_default", "t_xy161", "correlation", { method: "pearson" }),
    xy_corr_bad_method: ana161("xy_corr_bad_method", "t_xy161", "correlation", { method: 3, mode: "matrix" }),
    corr_matrix_xy: ana161("corr_matrix_xy", "t_xy161", "correlation-matrix", { method: "pearson" }),
  };
  const proj161 = {
    nodes: nodes161,
    rootOrder: ["t_mv161", "t_cont161", "t_cont3", "t_grp161", "t_xy161"],
    childOrder: {
      t_mv161: Object.keys(nodes161).filter((k) => (nodes161[k] as any).parentId === "t_mv161"),
      t_cont161: Object.keys(nodes161).filter((k) => (nodes161[k] as any).parentId === "t_cont161"),
      t_cont3: Object.keys(nodes161).filter((k) => (nodes161[k] as any).parentId === "t_cont3"),
      t_grp161: Object.keys(nodes161).filter((k) => (nodes161[k] as any).parentId === "t_grp161"),
      t_xy161: Object.keys(nodes161).filter((k) => (nodes161[k] as any).parentId === "t_xy161"),
    },
    activeNodeId: "t_mv161",
  };
  const written161 = await writePrism(proj161 as never, "2.15.17");
  const z161 = await JSZip.loadAsync(written161.bytes);
  const byTitle161 = new Map<string, { sheet: any; params: any }>();
  const dataSheets161 = new Map<string, any>();
  const dataSets161 = new Map<string, any>();
  for (const path of Object.keys(z161.files)) {
    if (path.startsWith("analyses/") && path.endsWith("/sheet.json")) {
      const uid = path.split("/")[1];
      const sheet = JSON.parse(await z161.file(path)!.async("string"));
      const params = JSON.parse(await z161.file(`analyses/${uid}/parameters.json`)!.async("string"));
      byTitle161.set(sheet.title, { sheet, params });
    } else if (path.startsWith("data/sheets/") && path.endsWith("/sheet.json")) {
      const sheet = JSON.parse(await z161.file(path)!.async("string"));
      if (sheet.title) dataSheets161.set(sheet.title, sheet);
    } else if (path.startsWith("data/sets/") && path.endsWith(".json")) {
      const set = JSON.parse(await z161.file(path)!.async("string"));
      if (set.title) dataSets161.set(set.title, set);
    }
  }
  const notWritten161 = written161.report.analysesNotWritten.join("\n");
  const warnings161 = written161.report.issues.map((i) => i.message).join("\n");
  const inputs161 = (name: string) => byTitle161.get(name)?.sheet.inputDataSets.map((i: any) => i.title);
  check("S161a multivariable table shape + VariableDataSet currentTypes",
    dataSheets161.get("MV161")?.table?.format === "multivariable" &&
    dataSheets161.get("MV161")?.table?.dataFormat === "y_single" &&
    dataSets161.get("Cat")?.["@class"] === "VariableDataSet" &&
    dataSets161.get("Cat")?.currentType === "categorical" &&
    dataSets161.get("Code")?.currentType === "categorical" &&
    dataSets161.get("Label")?.currentType === "label" &&
    dataSets161.get("Y")?.currentType === "continuous",
    JSON.stringify([dataSheets161.get("MV161")?.table, dataSets161.get("Cat"), dataSets161.get("Code")]));
  check("S161b correlation sets subset, text/empty excluded, effectSizes:false warned",
    JSON.stringify(inputs161("corr_sets")) === JSON.stringify(["Y", "X1"]) &&
    JSON.stringify(inputs161("corr_default")) === JSON.stringify(["Y", "X1", "X2", "Code"]) &&
    warnings161.includes("corr_default") && warnings161.includes("“Cat”") &&
    warnings161.includes("corr_no_effect") && warnings161.includes("effectSizes: false"),
    JSON.stringify([inputs161("corr_sets"), inputs161("corr_default")]) + " || " + warnings161.replace(/\n/g, " | "));
  check("S161c plain correlation registers off XY-matrix; XY matrix writes Y datasets",
    !byTitle161.has("plain_corr_mv") && notWritten161.includes("plain_corr_mv") &&
    !byTitle161.has("xy_corr_default") && !byTitle161.has("corr_matrix_xy") &&
    JSON.stringify(inputs161("xy_corr_matrix")) === JSON.stringify(["Ya", "Yb"]),
    notWritten161.replace(/\n/g, " | "));
  check("S161d MLR sets scope, fallback excludes label/empty, categorical/empty register",
    JSON.stringify(inputs161("mlr_sets")) === JSON.stringify(["Y", "X1", "X2"]) &&
    JSON.stringify(inputs161("mlr_label_excluded")) === JSON.stringify(["Y", "X1"]) &&
    ["mlr_fallback", "mlr_code", "mlr_empty", "mlr_outside_sets", "mlr_dup_pred"]
      .every((n) => !byTitle161.has(n) && notWritten161.includes(n)),
    JSON.stringify([inputs161("mlr_sets"), inputs161("mlr_label_excluded")]) + " || " + notWritten161.replace(/\n/g, " | "));
  check("S161e chi effective shape (complete rows x data-bearing cols) + sets + effect warning",
    byTitle161.get("chi_default")?.params.content.calc.method === "FISHER_EXACT_TEST" &&
    JSON.stringify(inputs161("chi_default")) === JSON.stringify(["A", "B"]) &&
    JSON.stringify(inputs161("chi_sets")) === JSON.stringify(["A", "B"]) &&
    warnings161.includes("chi_default") && warnings161.includes("effect-size confidence intervals") &&
    !warnings161.split("\n").some((m) => m.includes("chi_sets") && m.includes("effect-size")),
    JSON.stringify([byTitle161.get("chi_default")?.params.content.calc, inputs161("chi_default")]));
  check("S161f fisher/Baptista-Pike off effective 2x2 and malformed chi params register",
    ["chi_fisher3", "chi_bp3", "chi_bad_test", "chi_malformed_test", "chi_bad_sets"]
      .every((n) => !byTitle161.has(n) && notWritten161.includes(n)),
    notWritten161.replace(/\n/g, " | "));
  check("S161g two-way effectSizes default true; sphericity:false ordinary writes",
    byTitle161.get("tw_default")?.params.content.report.effectSizes === true &&
    byTitle161.has("tw_sphericity"),
    JSON.stringify(byTitle161.get("tw_default")?.params.content.report));
  check("S161h two-way single-family/malformed/prototype params register",
    ["tw_single_tukey", "tw_single_none", "tw_family_bogus", "tw_design_malformed", "tw_posthoc_malformed",
     "tw_target_malformed", "tw_target_bogus", "tw_compared_malformed", "tw_fdrq_string", "tw_fdrq_floor",
     "tw_fdr_ctor", "tw_posthoc_ctor", "corr_bad_sets", "corr_dup_sets", "corr_malformed_sets", "xy_corr_bad_method"]
      .every((n) => !byTitle161.has(n) && notWritten161.includes(n)),
    notWritten161.replace(/\n/g, " | "));
  // Importer mutations of the written file (sweep 161): MLR intercept /
  // duplicate predictor / variableInfo, correlation pairwise design /
  // exclude-incomplete / confidence, contingency extras.
  const mutate161 = async (title: string, fn: (params: any) => void) => {
    const z = await JSZip.loadAsync(written161.bytes);
    for (const path of Object.keys(z.files)) {
      if (!path.startsWith("analyses/") || !path.endsWith("/sheet.json")) continue;
      const sheet = JSON.parse(await z.file(path)!.async("string"));
      if (sheet.title !== title) continue;
      const uid = path.split("/")[1];
      const params = JSON.parse(await z.file(`analyses/${uid}/parameters.json`)!.async("string"));
      fn(params);
      z.file(`analyses/${uid}/parameters.json`, JSON.stringify(params));
      break;
    }
    return convertPrism(await z.generateAsync({ type: "uint8array" }), "s161.prism");
  };
  const back161 = await convertPrism(written161.bytes, "s161.prism");
  const backNode161 = (back: any, name: string) =>
    Object.values(back.project.nodes).find((n: any) => n.name === name) as any;
  check("S161i importer sets + chi effectSizes bool round-trip",
    backNode161(back161, "corr_sets")?.analysisType === "correlation-matrix" &&
    JSON.stringify(backNode161(back161, "corr_sets")?.analysisParams?.sets) === JSON.stringify(["Y", "X1"]) &&
    JSON.stringify(backNode161(back161, "mlr_sets")?.analysisParams?.sets) === JSON.stringify(["Y", "X1", "X2"]) &&
    JSON.stringify(backNode161(back161, "chi_sets")?.analysisParams?.sets) === JSON.stringify(["A", "B"]) &&
    backNode161(back161, "chi_sets")?.analysisParams?.effectSizes === false &&
    backNode161(back161, "xy_corr_matrix")?.analysisType === "correlation" &&
    backNode161(back161, "xy_corr_matrix")?.analysisParams?.mode === "matrix",
    JSON.stringify(["corr_sets", "mlr_sets", "chi_sets", "xy_corr_matrix"].map((n) => backNode161(back161, n)?.analysisParams)));
  const noIntercept = await mutate161("mlr_sets", (params) => {
    params.content.model.modelDef = params.content.model.modelDef.filter((c: any) => c.componentType !== "INTERCEPT");
  });
  const dupPred = await mutate161("mlr_sets", (params) => {
    params.content.model.modelDef.push(params.content.model.modelDef[1]);
  });
  const catVar = await mutate161("mlr_sets", (params) => {
    params.content.model.variableInfo[1].variableType = "CATEGORICAL";
  });
  check("S161j MLR importer: exactly one intercept, no dup predictors, CONTINUOUS only",
    noIntercept.report.analysesUnsupported.some((x) => x.includes("mlr_sets") && x.includes("no intercept")) &&
    dupPred.report.analysesUnsupported.some((x) => x.includes("mlr_sets") && x.includes("more than once")) &&
    catVar.report.analysesUnsupported.some((x) => x.includes("mlr_sets") && x.includes("CATEGORICAL")),
    [noIntercept, dupPred, catVar].map((b) => b.report.analysesUnsupported.join(" | ")).join(" || "));
  const pairwise = await mutate161("corr_sets", (params) => {
    params.content.pairwiseDesign.type = "ALL_VS_CONTROL";
  });
  const excludeConf = await mutate161("corr_sets", (params) => {
    params.content.options.excludeIncompleteRows = true;
    params.content.options.confidenceLevel = 99;
  });
  check("S161k correlation importer: pairwise design unsupported, exclude/confidence warned",
    pairwise.report.analysesUnsupported.some((x) => x.includes("corr_sets") && x.includes("ALL_VS_CONTROL")) &&
    backNode161(excludeConf, "corr_sets")?.analysisType === "correlation-matrix" &&
    excludeConf.report.issues.some((i) => i.message.includes("corr_sets") && i.message.includes("pairwise-complete")) &&
    excludeConf.report.issues.some((i) => i.message.includes("corr_sets") && i.message.includes("99%")),
    pairwise.report.analysesUnsupported.join(" | ") + " || " + excludeConf.report.issues.map((i) => i.message).join(" | "));
  const assoc = await mutate161("chi_sets", (params) => {
    params.content.calc.associationMeasures.calculate = true;
  });
  check("S161l contingency importer extras match runner (RR/diff/proportions always, OR widening named)",
    backNode161(assoc, "chi_sets")?.analysisParams?.effectSizes === true &&
    back161.report.issues.some((i) => i.message.includes("chi_sets") && i.message.includes("odds ratio is always reported")) &&
    !back161.report.issues.some((i) => i.message.includes("relative-risk calculation is not transferred")),
    back161.report.issues.map((i) => i.message).join(" | "));

  // Sweep 162 (PRISM importer): MV currentType/isManual read back,
  // MLR parent-format guard + accurate/preserved unsupported reasons,
  // contingency effective shape excluded-aware via parseCell.
  // Pins are UNRUN in the fix lane (no builds); the gate runs them.
  const mvBack162 = backNode161(back161, "MV161");
  check("S162a MV variable types + label variable round-trip (manual numeric categorical, manual label)",
    mvBack162?.tableType === "multiple" &&
    mvBack162?.data?.variableTypes?.Code?.type === "categorical" &&
    mvBack162?.data?.variableTypes?.Code?.manual === true &&
    mvBack162?.data?.variableTypes?.Label?.type === "label" &&
    mvBack162?.data?.variableTypes?.Label?.manual === true &&
    mvBack162?.data?.variableTypes?.Y?.type === "continuous" &&
    mvBack162?.data?.variableTypes?.Y?.manual === false &&
    mvBack162?.data?.variableTypes?.Cat?.type === "categorical" &&
    mvBack162?.data?.variableTypes?.Cat?.manual === false &&
    mvBack162?.data?.labelVariable === "Label" &&
    dataSets161.get("Code")?.isManual === true &&
    dataSets161.get("Y")?.isManual === undefined,
    JSON.stringify([mvBack162?.data?.variableTypes, mvBack162?.data?.labelVariable]));
  // An earlier auto-detected label column must not steal the label
  // variable from a later hand-set one (Cat mutated to auto label).
  const autoLabelFirst162 = await (async () => {
    const z = await JSZip.loadAsync(written161.bytes);
    for (const path of Object.keys(z.files)) {
      if (!path.startsWith("data/sets/") || !path.endsWith(".json")) continue;
      const set = JSON.parse(await z.file(path)!.async("string"));
      if (set.title !== "Cat") continue;
      set.currentType = "label";
      delete set.isManual;
      z.file(path, JSON.stringify(set));
      break;
    }
    return convertPrism(await z.generateAsync({ type: "uint8array" }), "s162.prism");
  })();
  check("S162b label variable prefers the first manual label over an earlier auto label",
    backNode161(autoLabelFirst162, "MV161")?.data?.variableTypes?.Cat?.type === "label" &&
    backNode161(autoLabelFirst162, "MV161")?.data?.variableTypes?.Cat?.manual === false &&
    backNode161(autoLabelFirst162, "MV161")?.data?.labelVariable === "Label",
    JSON.stringify(backNode161(autoLabelFirst162, "MV161")?.data?.labelVariable));
  const mutateBoth162 = async (title: string, fn: (sheet: any, params: any) => void) => {
    const z = await JSZip.loadAsync(written161.bytes);
    for (const path of Object.keys(z.files)) {
      if (!path.startsWith("analyses/") || !path.endsWith("/sheet.json")) continue;
      const sheet = JSON.parse(await z.file(path)!.async("string"));
      if (sheet.title !== title) continue;
      const uid = path.split("/")[1];
      const params = JSON.parse(await z.file(`analyses/${uid}/parameters.json`)!.async("string"));
      fn(sheet, params);
      z.file(path, JSON.stringify(sheet));
      z.file(`analyses/${uid}/parameters.json`, JSON.stringify(params));
      break;
    }
    return convertPrism(await z.generateAsync({ type: "uint8array" }), "s162.prism");
  };
  // A complete MLR model whose variables are the grouped table's
  // datasets: unguarded, setNameOf strips ":Y1" and it imports as
  // dependent "Control" / predictor "Treated" — columns that do
  // not exist in the grouped table.
  const groupedMlr162 = await mutateBoth162("mlr_sets", (sheet, params) => {
    const control = dataSets161.get("Control");
    const treated = dataSets161.get("Treated");
    sheet.inputSheets = [{ uid: dataSheets161.get("Grp161")?.uid, title: "Grp161" }];
    sheet.inputDataSets = [
      { uid: control?.uid, title: "Control", idx: "A" },
      { uid: treated?.uid, title: "Treated", idx: "B" },
    ];
    params.content.model.dependentVariable = { col: { idx: 0, title: "Control", uid: control?.uid } };
    params.content.model.modelDef = [
      { componentType: "INTERCEPT", variables: [] },
      { componentType: "ADDITIVE", variables: [{ col: { idx: 1, title: "Treated", uid: treated?.uid } }] },
    ];
    params.content.model.variableInfo = [
      { variable: { col: { idx: 0, title: "Control", uid: control?.uid } }, variableType: "CONTINUOUS" },
      { variable: { col: { idx: 1, title: "Treated", uid: treated?.uid } }, variableType: "CONTINUOUS" },
    ];
  });
  check("S162c MLR on a grouped table is unsupported by name, not imported with stripped names",
    !backNode161(groupedMlr162, "mlr_sets") &&
    groupedMlr162.report.analysesUnsupported.some((x) => x.includes("mlr_sets") && x.includes("not a multivariable table")),
    groupedMlr162.report.analysesUnsupported.join(" | "));
  const noModel162 = await mutate161("mlr_sets", (params) => { delete params.content.model; });
  const noDependent162 = await mutate161("mlr_sets", (params) => { delete params.content.model.dependentVariable; });
  const noInterceptDup162 = await mutate161("mlr_sets", (params) => {
    params.content.model.modelDef = params.content.model.modelDef.filter((c: any) => c.componentType !== "INTERCEPT");
    params.content.model.modelDef.push(params.content.model.modelDef[0]);
  });
  check("S162d MLR missing model/dependent named accurately; first reason preserved",
    noModel162.report.analysesUnsupported.some((x) => x.includes("mlr_sets") && x.includes("no regression model")) &&
    noDependent162.report.analysesUnsupported.some((x) => x.includes("mlr_sets") && x.includes("names no dependent variable")) &&
    noInterceptDup162.report.analysesUnsupported.some((x) => x.includes("mlr_sets") && x.includes("no intercept") && !x.includes("more than once")),
    [noModel162, noDependent162, noInterceptDup162].map((b) => b.report.analysesUnsupported.join(" | ")).join(" || "));
  // Cont161 is an effective 2 x 2 (row 3 incomplete). Excluding the
  // row-1 A count, or making it "0x10" (Number() reads 16, parseCell
  // reads text), leaves 1 complete row — not a 2 x 2, so the
  // relative-risk extra is named lost and no odds-ratio widening
  // is claimed. Excluded/Number()-blind, both read as 2 x 2.
  const mutateChi162 = async (mode: "excluded" | "hex") => {
    const z = await JSZip.loadAsync(written161.bytes);
    let aUid = "";
    let contTableUid = "";
    for (const path of Object.keys(z.files)) {
      if (path.startsWith("analyses/") && path.endsWith("/sheet.json")) {
        const sheet = JSON.parse(await z.file(path)!.async("string"));
        if (sheet.title !== "chi_sets") continue;
        const uid = path.split("/")[1];
        const params = JSON.parse(await z.file(`analyses/${uid}/parameters.json`)!.async("string"));
        params.content.calc.relativeRisk.calculate = true;
        z.file(`analyses/${uid}/parameters.json`, JSON.stringify(params));
        aUid = sheet.inputDataSets[0].uid;
      } else if (path.startsWith("data/sheets/") && path.endsWith("/sheet.json")) {
        const sheet = JSON.parse(await z.file(path)!.async("string"));
        if (sheet.title === "Cont161") contTableUid = sheet.table.uid;
      }
    }
    if (mode === "excluded") {
      const set = JSON.parse(await z.file(`data/sets/${aUid}.json`)!.async("string"));
      set.replicates[0].cellAttributes = [{ rows: "0", attributes: ["EXCLUDED"] }];
      z.file(`data/sets/${aUid}.json`, JSON.stringify(set));
    } else {
      const csvPath = `data/tables/${contTableUid}/data.csv`;
      const csv = await z.file(csvPath)!.async("string");
      z.file(csvPath, csv.replace(",10,", ",0x10,"));
    }
    return convertPrism(await z.generateAsync({ type: "uint8array" }), "s162.prism");
  };
  const chiExcluded162 = await mutateChi162("excluded");
  const chiHex162 = await mutateChi162("hex");
  const chiShape162 = (back: any) =>
    back.report.issues.some((i: any) => i.message.includes("chi_sets") && i.message.includes("relative-risk calculation is not transferred")) &&
    !back.report.issues.some((i: any) => i.message.includes("chi_sets") && i.message.includes("odds ratio is always reported"));
  check("S162e contingency is2x2 reads excluded cells as blank and numbers via parseCell",
    chiShape162(chiExcluded162) && chiShape162(chiHex162),
    [chiExcluded162, chiHex162].map((b) => b.report.issues.map((i) => i.message).join(" | ")).join(" || "));
}


// W19 (seq963 specimens): descriptive statistics + ROC write and read
// back (DESCRIPTIVE_STATISTICS / ROC_CURVE, qa/prism-11/seq963 shapes),
// Spearman writes NONPARAMETRIC, Kendall registers (no such analysis
// in Prism 11.2), trend + RM two-way write, and every seq963 specimen
// imports, writes back, and re-imports with its analysis intact.
{
  const proj = {
    nodes: {
      t_col: { id: "t_col", type: "table", name: "Data 1", parentId: null, tableType: "column",
        data: { columns: ["Title", "Alpha", "Beta"],
          rows: [[null, "5.1", "12.4"], [null, "4.8", "11.9"], [null, "5.4", null], [null, "5.0", "12.8"], [null, "4.9", "12.1"], [null, "5.6", "13.0"], [null, "5.2", "11.7"], [null, "5.3", "12.5"]] } },
      a_desc: { id: "a_desc", type: "analysis", name: "Descriptives", parentId: "t_col", analysisType: "descriptive-statistics",
        analysisParams: { sets: ["Alpha", "Beta"] } },
      t_roc: { id: "t_roc", type: "table", name: "ROC data", parentId: null, tableType: "column",
        data: { columns: ["Title", "Truth", "Score"],
          rows: [[null, "0", "0.12"], [null, "0", "0.25"], [null, "0", "0.31"], [null, "0", "0.42"], [null, "0", "0.55"], [null, "0", "0.61"],
                 [null, "1", "0.48"], [null, "1", "0.61"], [null, "1", "0.73"], [null, "1", "0.81"], [null, "1", "0.88"], [null, "1", "0.94"]] } },
      a_roc: { id: "a_roc", type: "analysis", name: "ROC", parentId: "t_roc", analysisType: "roc-curve",
        analysisParams: { truth: "Truth", score: "Score", positive: 1 } },
      a_roc_desc: { id: "a_roc_desc", type: "analysis", name: "ROC table descriptives", parentId: "t_roc", analysisType: "descriptive-statistics",
        analysisParams: {} },
      t_corr: { id: "t_corr", type: "table", name: "Corr", parentId: null, tableType: "column",
        data: { columns: ["Title", "X", "Y", "Z"],
          rows: [[null, "1", "2.1", "9"], [null, "2", "3.9", "7"], [null, "3", "6.2", "8"], [null, "4", "7.8", "5"]] } },
      a_spear: { id: "a_spear", type: "analysis", name: "Spearman matrix", parentId: "t_corr", analysisType: "correlation-matrix",
        analysisParams: { method: "spearman" } },
      a_kendall: { id: "a_kendall", type: "analysis", name: "Kendall matrix", parentId: "t_corr", analysisType: "correlation-matrix",
        analysisParams: { method: "kendall" } },
      t_cont: { id: "t_cont", type: "table", name: "Cont", parentId: null, tableType: "contingency",
        data: { columns: ["Title", "Event", "NoEvent"], rows: [["Low", "5", "45"], ["Mid", "12", "38"], ["High", "22", "28"]] } },
      a_trend: { id: "a_trend", type: "analysis", name: "Trend", parentId: "t_cont", analysisType: "chi-square",
        analysisParams: { test: "trend", trendOrdered: true } },
      a_trend_bad: { id: "a_trend_bad", type: "analysis", name: "Trend unconfirmed", parentId: "t_cont", analysisType: "chi-square",
        analysisParams: { test: "trend" } },
      t_grp: { id: "t_grp", type: "table", name: "Grouped", parentId: null, tableType: "grouped",
        data: { columns: ["Title", "Control:Y1", "Control:Y2", "Control:Y3", "Treated:Y1", "Treated:Y2", "Treated:Y3"],
          rows: [["Low", "10", "11", "9", "13", "14", "12"], ["Mid", "15", "16", "14", "20", "21", "19"], ["High", "18", "17", "19", "27", "28", "26"]] } },
      a_rm: { id: "a_rm", type: "analysis", name: "RM two-way", parentId: "t_grp", analysisType: "two-way-anova",
        analysisParams: { design: "repeated-measures", posthoc: "none", posthocTarget: "groups", sphericity: false, effectSizes: false } },
      a_rm_post: { id: "a_rm_post", type: "analysis", name: "RM posthoc", parentId: "t_grp", analysisType: "two-way-anova",
        analysisParams: { design: "repeated-measures", posthoc: "tukey", posthocTarget: "groups", sphericity: false } },
    },
    rootOrder: ["t_col", "t_roc", "t_corr", "t_cont", "t_grp"],
    childOrder: {
      t_col: ["a_desc"], t_roc: ["a_roc", "a_roc_desc"], t_corr: ["a_spear", "a_kendall"],
      t_cont: ["a_trend", "a_trend_bad"], t_grp: ["a_rm", "a_rm_post"],
    },
    activeNodeId: "t_col",
  };
  const written = await writePrism(proj as never, "2.16.0");
  const z = await JSZip.loadAsync(written.bytes);
  const byTitle = new Map<string, { sheet: any; params: any }>();
  for (const path of Object.keys(z.files)) {
    if (!path.startsWith("analyses/") || !path.endsWith("/sheet.json")) continue;
    const uid = path.split("/")[1];
    const sheet = JSON.parse(await z.file(path)!.async("string"));
    const params = JSON.parse(await z.file(`analyses/${uid}/parameters.json`)!.async("string"));
    byTitle.set(sheet.title, { sheet, params });
  }
  const desc = byTitle.get("Descriptives");
  check("W19a descriptive writes DESCRIPTIVE_STATISTICS specimen shape (seq963)",
    desc?.sheet.analysisClass === "DESCRIPTIVE_STATISTICS" &&
    desc?.params.$id === "analyses/descriptive_statistics/parameters.schema.json" &&
    desc?.params.content.data.handleReplicatesAs === "AVERAGE" &&
    desc?.params.content.calc.mean === true && desc?.params.content.calc.minMaxRange === true &&
    desc?.params.content.calc.median === true && desc?.params.content.calc.harmonicMean === false &&
    desc?.params.content.calc.percentiles === false &&
    desc?.params.content.options.confidenceLevel === 95 && desc?.params.content.options.percentileLevel === 90 &&
    JSON.stringify(desc?.sheet.inputDataSets.map((i: any) => [i.title, i.idx])) === JSON.stringify([["Alpha", "A"], ["Beta", "B"]]),
    JSON.stringify(desc?.params.content ?? null));
  const roc = byTitle.get("ROC");
  check("W19b ROC writes ROC_CURVE over derived Control/Patient split columns (seq963)",
    roc?.sheet.analysisClass === "ROC_CURVE" &&
    roc?.params.$id === "analyses/roc_curve/parameters.schema.json" &&
    roc?.params.content.data.controlID.col.title === "Control" &&
    roc?.params.content.data.patientID.col.title === "Patient" &&
    roc?.params.content.options.reportResultsAs === "PERCENTAGE" &&
    roc?.params.content.options.confidenceMethod === "WILSON_BROWN" &&
    roc?.params.content.options.confidenceLevel === 95 &&
    JSON.stringify(roc?.sheet.inputDataSets.map((i: any) => i.title)) === JSON.stringify(["Control", "Patient"]) &&
    written.report.issues.some((i) => i.message.includes("derived score columns") && i.message.includes("DeLong")),
    JSON.stringify(roc?.params.content ?? null));
  // The descriptive on the ROC table must not pick up the derived
  // split columns as default inputs.
  const rocDesc = byTitle.get("ROC table descriptives");
  check("W19c default descriptive inputs exclude derived ROC columns (seq963)",
    JSON.stringify(rocDesc?.sheet.inputDataSets.map((i: any) => i.title)) === JSON.stringify(["Truth", "Score"]),
    JSON.stringify(rocDesc?.sheet.inputDataSets ?? null));
  const spear = byTitle.get("Spearman matrix");
  check("W19d Spearman writes CORRELATION NONPARAMETRIC; Kendall registers Titer-only (seq963)",
    spear?.sheet.analysisClass === "CORRELATION" &&
    spear?.params.content.experimentalDesign === "NONPARAMETRIC" &&
    spear?.params.content.pairwiseDesign.type === "ALL_VS_ALL" &&
    !byTitle.has("Kendall matrix") &&
    written.report.analysesNotWritten.some((x) => x.startsWith("Kendall matrix") && x.includes("does not exist in Prism")),
    JSON.stringify([spear?.params.content.experimentalDesign, written.report.analysesNotWritten]));
  const trend = byTitle.get("Trend");
  const rm = byTitle.get("RM two-way");
  check("W19e trend + RM two-way write specimen methods/design (seq963)",
    trend?.params.content.calc.method === "CHI_SQUARE_TEST_FOR_TREND" &&
    !byTitle.has("Trend unconfirmed") &&
    written.report.analysesNotWritten.some((x) => x.startsWith("Trend unconfirmed") && x.includes("ordered-categories")) &&
    rm?.params.content.experimentalDesign === "REPEATED_MEASURES_BY_ROWS" &&
    rm?.params.content.repeatedMeasures.assumeSphericity === false &&
    rm?.params.content.repeatedMeasures.method === "OPTIONAL" &&
    rm?.sheet.minRequiredVersion.major === 11 && rm?.sheet.minRequiredVersion.minor === 2 &&
    !byTitle.has("RM posthoc") &&
    written.report.analysesNotWritten.some((x) => x.startsWith("RM posthoc") && x.includes("separate-family group")),
    JSON.stringify([trend?.params.content.calc.method, rm?.params.content.experimentalDesign, written.report.analysesNotWritten]));
  const back = await convertPrism(written.bytes, "w19.prism");
  const backNodes = Object.values(back.project.nodes).filter((n) => n.type === "analysis") as any[];
  const backByName = new Map(backNodes.map((n) => [n.name, n]));
  check("W19f written descriptive/ROC/Spearman/trend/RM read back with params (seq963)",
    back.report.analysesUnsupported.length === 0 &&
    backByName.get("Descriptives")?.analysisType === "descriptive-statistics" &&
    JSON.stringify(backByName.get("Descriptives")?.analysisParams?.sets) === JSON.stringify(["Alpha", "Beta"]) &&
    backByName.get("ROC")?.analysisType === "roc-curve" &&
    backByName.get("ROC")?.analysisParams?.positive === "Patient" &&
    backByName.get("Spearman matrix")?.analysisParams?.method === "spearman" &&
    backByName.get("Trend")?.analysisParams?.test === "trend" &&
    backByName.get("Trend")?.analysisParams?.trendOrdered === true &&
    backByName.get("RM two-way")?.analysisParams?.design === "repeated-measures" &&
    backByName.get("RM two-way")?.analysisParams?.sphericity === false,
    `${backNodes.map((n) => `${n.name}:${n.analysisType}:${JSON.stringify(n.analysisParams)}`).join(" | ")} unsupported=${back.report.analysesUnsupported.join(";")}`);
  // Every seq963 specimen: import → write → re-import keeps the
  // analysis (type + key params), nothing unsupported either way.
  const specimenTypes: Record<string, string> = {
    "seq963-descriptive-default.prism": "descriptive-statistics",
    "seq963-descriptive-all-options.prism": "descriptive-statistics",
    "seq963-roc-default.prism": "roc-curve",
    "seq963-roc-swapped-fraction.prism": "roc-curve",
    "seq963-correlation-spearman.prism": "correlation-matrix",
    "seq963-contingency-yates.prism": "chi-square",
    "seq963-contingency-trend.prism": "chi-square",
    "seq963-twoway-rm-rows-matched.prism": "two-way-anova",
    "seq963-mixed-project.prism": "descriptive-statistics",
  };
  const specimenResults: string[] = [];
  let specimensOk = true;
  for (const [file, type] of Object.entries(specimenTypes)) {
    const bytes = await readFile(join(HERE, "..", "qa", "prism-11", "seq963", file));
    const imported = await convertPrism(new Uint8Array(bytes), file);
    const rewritten = await writePrism(imported.project as never, "2.16.0");
    const reimported = await convertPrism(rewritten.bytes, file);
    const types = (Object.values(reimported.project.nodes).filter((n) => n.type === "analysis") as any[])
      .map((n) => n.analysisType);
    const ok =
      imported.report.analysesUnsupported.length === 0 &&
      rewritten.report.analysesNotWritten.length === 0 &&
      reimported.report.analysesUnsupported.length === 0 &&
      types.includes(type);
    specimensOk = specimensOk && ok;
    specimenResults.push(
      `${file}:${types.join(",")}${ok ? "" : ` UNSUPPORTED=${[...imported.report.analysesUnsupported, ...rewritten.report.analysesNotWritten, ...reimported.report.analysesUnsupported].join(";")}`}`,
    );
  }
  check("W19g every seq963 specimen imports, writes back, re-imports (seq963)",
    specimensOk, specimenResults.join(" | "));
}

// W20 (seq963b specimens, Dec 22 remaining-gaps capture): descriptive
// off column tables (grouped replicates/summary, XY), ROC on a grouped
// table + Wilson/Clopper-Pearson method naming, descriptive percentile/
// CI variants named on import, RM two-way post-tests (groups single
// family, rows separate families) + RM factor label "Time", nested
// t / nested one-way ANOVA write + import. Nonparametric two-way does
// not exist in Prism 11.2 (Analyze search: no matching items for
// Scheirer/Friedman) — it registers named, like Kendall.
{
  const proj = {
    nodes: {
      t_grp: { id: "t_grp", type: "table", name: "Grouped", parentId: null, tableType: "grouped",
        data: { columns: ["Title", "Control:Y1", "Control:Y2", "Control:Y3", "Treated:Y1", "Treated:Y2", "Treated:Y3"],
          rows: [["Low", "10", "11", "9", "13", "14", "12"], ["Mid", "15", "16", "14", "20", "21", "19"], ["High", "18", "17", "19", "27", "28", "26"], ["Peak", "22", "23", "21", "31", "33", "30"]] } },
      a_gdesc: { id: "a_gdesc", type: "analysis", name: "Grouped descriptives", parentId: "t_grp", analysisType: "descriptive-statistics",
        analysisParams: { sets: ["Control", "Treated"] } },
      a_rm_groups: { id: "a_rm_groups", type: "analysis", name: "RM posthoc groups", parentId: "t_grp", analysisType: "two-way-anova",
        analysisParams: { design: "repeated-measures", posthoc: "sidak", posthocTarget: "groups", posthocFamily: "single", sphericity: false, effectSizes: false } },
      a_rm_rows: { id: "a_rm_rows", type: "analysis", name: "RM posthoc rows", parentId: "t_grp", analysisType: "two-way-anova",
        analysisParams: { design: "repeated-measures", posthoc: "sidak", posthocTarget: "rows", sphericity: false, effectSizes: false } },
      a_rm_bad: { id: "a_rm_bad", type: "analysis", name: "RM posthoc groups split", parentId: "t_grp", analysisType: "two-way-anova",
        analysisParams: { design: "repeated-measures", posthoc: "sidak", posthocTarget: "groups", sphericity: false } },
      a_np: { id: "a_np", type: "analysis", name: "Nonparametric two-way", parentId: "t_grp", analysisType: "two-way-anova",
        analysisParams: { design: "nonparametric", posthoc: "none", posthocTarget: "groups" } },
      t_xy: { id: "t_xy", type: "table", name: "XY", parentId: null, tableType: "xy",
        data: { columns: ["Title", "X", "Alpha:Y1", "Alpha:Y2", "Beta:Y1", "Beta:Y2"],
          rows: [["r1", "1", "5.0", "5.2", "12.0", "12.4"], ["r2", "2", "5.4", "5.1", "12.8", "12.2"], ["r3", "3", "4.9", "5.3", "11.9", "12.6"], ["r4", "4", "5.6", "5.0", "13.0", "12.1"]] } },
      a_xdesc: { id: "a_xdesc", type: "analysis", name: "XY descriptives", parentId: "t_xy", analysisType: "descriptive-statistics",
        analysisParams: { sets: ["Alpha", "Beta"] } },
      t_nest: { id: "t_nest", type: "table", name: "Nested", parentId: null, tableType: "nested",
        data: { columns: ["Title", "Control_1", "Control_2", "Control_3", "Low_1", "Low_2", "Low_3", "High_1", "High_2", "High_3"],
          rows: [["Exp1", "10", "11", "9", "14", "15", "13", "20", "21", "19"], ["Exp2", "12", "11", "13", "16", "15", "17", "22", "21", "23"], ["Exp3", "9", "10", "11", "13", "14", "15", "19", "20", "21"], ["Exp4", "11", "12", "10", "15", "16", "14", "21", "22", "20"]],
          groups: 3, subgroups: 3, replicates: 3 } },
      a_nt: { id: "a_nt", type: "analysis", name: "Nested t", parentId: "t_nest", analysisType: "nested-t-test",
        analysisParams: { sets: ["Control", "Low"] } },
      a_na: { id: "a_na", type: "analysis", name: "Nested ANOVA", parentId: "t_nest", analysisType: "nested-anova",
        analysisParams: { posthoc: "sidak" } },
      a_na_none: { id: "a_na_none", type: "analysis", name: "Nested ANOVA no posthoc", parentId: "t_nest", analysisType: "nested-anova",
        analysisParams: { posthoc: "none" } },
    },
    rootOrder: ["t_grp", "t_xy", "t_nest"],
    childOrder: {
      t_grp: ["a_gdesc", "a_rm_groups", "a_rm_rows", "a_rm_bad", "a_np"],
      t_xy: ["a_xdesc"], t_nest: ["a_nt", "a_na", "a_na_none"],
    },
    activeNodeId: "t_grp",
  };
  const written = await writePrism(proj as never, "2.16.0");
  const z = await JSZip.loadAsync(written.bytes);
  const byTitle = new Map<string, { sheet: any; params: any }>();
  for (const path of Object.keys(z.files)) {
    if (!path.startsWith("analyses/") || !path.endsWith("/sheet.json")) continue;
    const uid = path.split("/")[1];
    const sheet = JSON.parse(await z.file(path)!.async("string"));
    const params = JSON.parse(await z.file(`analyses/${uid}/parameters.json`)!.async("string"));
    byTitle.set(sheet.title, { sheet, params });
  }
  const gdesc = byTitle.get("Grouped descriptives");
  const xdesc = byTitle.get("XY descriptives");
  check("W20a descriptive writes on grouped + XY tables (seq963b)",
    gdesc?.sheet.analysisClass === "DESCRIPTIVE_STATISTICS" &&
    gdesc?.params.content.data.handleReplicatesAs === "AVERAGE" &&
    JSON.stringify(gdesc?.sheet.inputDataSets.map((i: any) => i.title)) === JSON.stringify(["Control", "Treated"]) &&
    xdesc?.sheet.analysisClass === "DESCRIPTIVE_STATISTICS" &&
    JSON.stringify(xdesc?.sheet.inputDataSets.map((i: any) => i.title)) === JSON.stringify(["Alpha", "Beta"]),
    JSON.stringify([gdesc?.sheet.inputDataSets, xdesc?.sheet.inputDataSets, written.report.analysesNotWritten]));
  const rmg = byTitle.get("RM posthoc groups");
  const rmr = byTitle.get("RM posthoc rows");
  check("W20b RM post-tests write observed family shapes + Time factor label (seq963b)",
    rmg?.params.content.experimentalDesign === "REPEATED_MEASURES_BY_ROWS" &&
    rmg?.params.content.factorNames.rowFactor === "Time" &&
    rmg?.params.content.postTests.pairwiseTests.meansDesignType === "COMPARE_CELLS_BY_COLUMNS_WITHIN_ROWS_SINGLE_FAMILY" &&
    rmg?.params.content.postTests.pairwiseTests.multipleComparisons.statistical.test === "BONFERRONI_SIDAK" &&
    rmr?.params.content.postTests.pairwiseTests.meansDesignType === "COMPARE_CELLS_BY_ROWS_WITHIN_COLUMNS_SEPARATE_FAMILIES" &&
    rmr?.params.content.postTests.pairwiseTests.pairwiseDesign.controlID.row.title === "Low" &&
    !byTitle.has("RM posthoc groups split") &&
    written.report.analysesNotWritten.some((x) => x.startsWith("RM posthoc groups split")) &&
    !byTitle.has("Nonparametric two-way") &&
    written.report.analysesNotWritten.some((x) => x.startsWith("Nonparametric two-way") && x.includes("does not exist in Prism")),
    JSON.stringify([rmg?.params.content.postTests, rmr?.params.content.postTests, written.report.analysesNotWritten]));
  const nt = byTitle.get("Nested t");
  const na = byTitle.get("Nested ANOVA");
  const naNone = byTitle.get("Nested ANOVA no posthoc");
  check("W20c nested t + nested ANOVA write specimen shapes (seq963b)",
    nt?.sheet.analysisClass === "NESTED_T_TEST" &&
    nt?.params.$id === "analyses/nested_t_test/parameters.schema.json" &&
    nt?.params.content.options.dfMethod === "KENWARD_ROGER" &&
    nt?.params.content.options.zeroRandomEffect === "DO_NOT_OMIT_FROM_MODEL" &&
    JSON.stringify(nt?.sheet.inputDataSets.map((i: any) => i.title)) === JSON.stringify(["Control", "Low"]) &&
    na?.sheet.analysisClass === "ONE_WAY_NESTED_ANOVA" &&
    na?.params.$id === "analyses/nested_one_way_anova/parameters.schema.json" &&
    na?.params.content.postTests.pairwiseTests.multipleComparisons.statistical.test === "BONFERRONI_SIDAK" &&
    naNone?.sheet.analysisClass === "ONE_WAY_NESTED_ANOVA" &&
    naNone?.params.content.postTests.type === "NO_TESTS",
    JSON.stringify([nt?.params.content, na?.params.content, written.report.analysesNotWritten]));
  const back = await convertPrism(written.bytes, "w20.prism");
  const backNodes = Object.values(back.project.nodes).filter((n) => n.type === "analysis") as any[];
  const backByName = new Map(backNodes.map((n) => [n.name, n]));
  check("W20d written grouped/XY descriptive, RM posthoc, nested read back (seq963b)",
    back.report.analysesUnsupported.length === 0 &&
    backByName.get("Grouped descriptives")?.analysisType === "descriptive-statistics" &&
    backByName.get("XY descriptives")?.analysisType === "descriptive-statistics" &&
    backByName.get("RM posthoc groups")?.analysisParams?.posthoc === "sidak" &&
    backByName.get("RM posthoc groups")?.analysisParams?.posthocFamily === "single" &&
    backByName.get("RM posthoc rows")?.analysisParams?.posthocTarget === "rows" &&
    backByName.get("Nested t")?.analysisType === "nested-t-test" &&
    backByName.get("Nested ANOVA")?.analysisType === "nested-anova" &&
    backByName.get("Nested ANOVA")?.analysisParams?.posthoc === "sidak" &&
    backByName.get("Nested ANOVA no posthoc")?.analysisParams?.posthoc === "none",
    `${backNodes.map((n) => `${n.name}:${n.analysisType}:${JSON.stringify(n.analysisParams)}`).join(" | ")} unsupported=${back.report.analysesUnsupported.join(";")}`);
  // Every seq963b specimen imports with its analysis mapped (nothing
  // unsupported); the ROC method variants and percentile/CI variants
  // are named in warnings, never silently dropped.
  const specimenTypes963b: Record<string, string> = {
    "seq963b-descriptive-grouped-average.prism": "descriptive-statistics",
    "seq963b-descriptive-grouped-subcolumns.prism": "descriptive-statistics",
    "seq963b-descriptive-grouped-pooled.prism": "descriptive-statistics",
    "seq963b-descriptive-grouped-summary.prism": "descriptive-statistics",
    "seq963b-descriptive-xy.prism": "descriptive-statistics",
    "seq963b-descriptive-percentile75-ci90.prism": "descriptive-statistics",
    "seq963b-roc-wilson.prism": "roc-curve",
    "seq963b-roc-grouped.prism": "roc-curve",
    "seq963b-twoway-rm-posthoc-sidak.prism": "two-way-anova",
    "seq963b-twoway-rm-posthoc-rows-sidak.prism": "two-way-anova",
    "seq963b-nested-t.prism": "nested-t-test",
    "seq963b-nested-anova.prism": "nested-anova",
  };
  const results963b: string[] = [];
  let ok963b = true;
  for (const [file, type] of Object.entries(specimenTypes963b)) {
    const bytes = await readFile(join(HERE, "..", "qa", "prism-11", "seq963", file));
    const imported = await convertPrism(new Uint8Array(bytes), file);
    const types = (Object.values(imported.project.nodes).filter((n) => n.type === "analysis") as any[])
      .map((n) => n.analysisType);
    const ok = imported.report.analysesUnsupported.length === 0 && types.includes(type);
    ok963b = ok963b && ok;
    results963b.push(`${file}:${types.join(",")}${ok ? "" : ` UNSUPPORTED=${imported.report.analysesUnsupported.join(";")}`}`);
  }
  check("W20e every seq963b specimen imports mapped, nothing unsupported (seq963b)",
    ok963b, results963b.join(" | "));
  const pct = await convertPrism(
    new Uint8Array(await readFile(join(HERE, "..", "qa", "prism-11", "seq963", "seq963b-descriptive-percentile75-ci90.prism"))),
    "seq963b-descriptive-percentile75-ci90.prism",
  );
  const wil = await convertPrism(
    new Uint8Array(await readFile(join(HERE, "..", "qa", "prism-11", "seq963", "seq963b-roc-wilson.prism"))),
    "seq963b-roc-wilson.prism",
  );
  check("W20f percentile/CI + ROC method variants named on import (seq963b)",
    pct.report.issues.some((i) => i.message.includes("75th percentile")) &&
    pct.report.issues.some((i) => i.message.includes("90% confidence level")) &&
    pct.report.issues.some((i) => i.message.includes("CLOPPER_PEARSON")) &&
    wil.report.issues.some((i) => i.message.includes("WILSON confidence method")),
    [...pct.report.issues, ...wil.report.issues].map((i) => i.message).join(" | "));
}
// Sweep 163 (PRISM + stats): ROC derived columns excluded from
// every default input list, ROC scores read via parseCell (hex
// dropped) with positive "1.0" normalized, descriptive/ROC
// replicate-dataset import guard, transposed trend registered on
// write / named on import, ROC round-trip table count stable,
// RM non-specimen fields + factor names warned, MV labelVariable
// from the final types map, geometric SD factor named.
// Pins are UNRUN in the fix lane (no builds); the gate runs them.
{
  const ana163 = (id: string, parentId: string, analysisType: string, analysisParams: unknown) => ({
    id, type: "analysis", name: id, parentId, analysisType, analysisParams,
  });
  const nodes163: Record<string, unknown> = {
    t_roc163: { id: "t_roc163", type: "table", name: "Roc163", parentId: null, tableType: "column",
      data: { columns: ["Title", "Truth", "Score"],
        rows: [[null, "0", "0x10"], [null, "0", "0.11"], [null, "0", "0.22"], [null, "1", "0.88"], [null, "1", "0.99"]] } },
    roc163: ana163("roc163", "t_roc163", "roc-curve", { truth: "Truth", score: "Score", positive: "1.0" }),
    one163: ana163("one163", "t_roc163", "one-sample-t", {}),
    mtt163: ana163("mtt163", "t_roc163", "multiple-t-tests", {}),
    anova163: ana163("anova163", "t_roc163", "anova", { posthoc: "none" }),
    kw163: ana163("kw163", "t_roc163", "kruskal-wallis", { posthoc: "none" }),
    t_desc163: { id: "t_desc163", type: "table", name: "Desc163", parentId: null, tableType: "column",
      data: { columns: ["Title", "DescA", "DescB"], rows: [[null, "1", "10"], [null, "2", "20"], [null, "3", "30"]] } },
    desc163: ana163("desc163", "t_desc163", "descriptive-statistics", { sets: ["DescA", "DescB"] }),
    t_cont163: { id: "t_cont163", type: "table", name: "Cont163", parentId: null, tableType: "contingency",
      data: { columns: ["Title", "A", "B", "C"], rows: [["Low", "5", "10", "15"], ["High", "20", "15", "10"]] } },
    trend163: ana163("trend163", "t_cont163", "chi-square", { test: "trend", trendOrdered: true }),
    chi163: ana163("chi163", "t_cont163", "chi-square", { test: "chi-square" }),
    t_grp163: { id: "t_grp163", type: "table", name: "Grp163", parentId: null, tableType: "grouped",
      data: { columns: ["Title", "Control:Y1", "Control:Y2", "Control:Y3", "Treated:Y1", "Treated:Y2", "Treated:Y3"],
        rows: [["Low", "10", "11", "9", "13", "14", "12"], ["Mid", "15", "16", "14", "20", "21", "19"], ["High", "18", "17", "19", "27", "28", "26"]] } },
    rm163: ana163("rm163", "t_grp163", "two-way-anova",
      { design: "repeated-measures", posthoc: "none", posthocTarget: "groups", sphericity: false, effectSizes: false }),
    t_mv163: { id: "t_mv163", type: "table", name: "MV163", parentId: null, tableType: "multiple",
      data: { columns: ["Title", "Dup", "Dup", "Tag"],
        rows: Array.from({ length: 11 }, (_, i) => [null, `id${i + 1}`, String(i + 1), `tag${i + 1}`]) } },
  };
  const proj163 = {
    nodes: nodes163,
    rootOrder: ["t_roc163", "t_desc163", "t_cont163", "t_grp163", "t_mv163"],
    childOrder: {
      t_roc163: ["roc163", "one163", "mtt163", "anova163", "kw163"],
      t_desc163: ["desc163"], t_cont163: ["trend163", "chi163"], t_grp163: ["rm163"], t_mv163: [],
    },
    activeNodeId: "t_roc163",
  };
  const written163 = await writePrism(proj163 as never, "2.16.0");
  const z163 = await JSZip.loadAsync(written163.bytes);
  const byTitle163 = new Map<string, { sheet: any; params: any }>();
  for (const path of Object.keys(z163.files)) {
    if (!path.startsWith("analyses/") || !path.endsWith("/sheet.json")) continue;
    const uid = path.split("/")[1];
    const sheet = JSON.parse(await z163.file(path)!.async("string"));
    const params = JSON.parse(await z163.file(`analyses/${uid}/parameters.json`)!.async("string"));
    byTitle163.set(sheet.title, { sheet, params });
  }
  const inputs163 = (name: string) => byTitle163.get(name)?.sheet.inputDataSets.map((i: any) => i.title);
  // Bug 1: default one-sample / multiple-t-tests / ANOVA / KW inputs
  // are exactly the user's datasets — never Control/Patient. On the
  // base, one-sample/ANOVA/KW took all 4 and multiple-t-tests
  // registered (needs exactly 2, found 4).
  check("S163a ROC derived columns excluded from all default inputs (one-sample/MTT/ANOVA/KW)",
    ["one163", "mtt163", "anova163", "kw163"].every(
      (n) => JSON.stringify(inputs163(n)) === JSON.stringify(["Truth", "Score"]),
    ) && JSON.stringify(inputs163("roc163")) === JSON.stringify(["Control", "Patient"]),
    JSON.stringify(["one163", "mtt163", "anova163", "kw163", "roc163"].map((n) => [n, inputs163(n)])) +
      " || " + written163.report.analysesNotWritten.join(" | "));
  // Bug 4 (write) + bug 10 (writer geo factor).
  check("S163b transposed 2x3 trend registers naming unobserved orientation; geo SD factor named",
    !byTitle163.has("trend163") &&
    written163.report.analysesNotWritten.some(
      (x) => x.startsWith("trend163") && x.includes("transposed orientation") && x.includes("not observed in Prism"),
    ) &&
    byTitle163.has("chi163") &&
    written163.report.issues.some((i) => i.message.includes("desc163") && i.message.includes("geometric SD factor")),
    written163.report.analysesNotWritten.join(" | ") + " || " +
      written163.report.issues.map((i) => i.message).join(" | "));
  const back163 = await convertPrism(written163.bytes, "s163.prism");
  const backNode163 = (back: any, name: string) =>
    Object.values(back.project.nodes).find((n: any) => n.name === name) as any;
  // Bug 2 (writer): the hex score row is dropped from the split
  // (4 re-joined rows, not 5 with 16); positive "1.0" normalized.
  const rocDerived163 = Object.values(back163.project.nodes).find(
    (n: any) => n.type === "table" && n.name.includes("(ROC truth/score)"),
  ) as any;
  check("S163c ROC hex score dropped by writer split; positive 1.0 normalized",
    byTitle163.has("roc163") &&
    rocDerived163?.data?.rows.length === 4 &&
    !JSON.stringify(rocDerived163?.data?.rows).includes("16") &&
    backNode163(back163, "roc163")?.analysisParams?.positive === "Patient",
    JSON.stringify([rocDerived163?.data?.rows, backNode163(back163, "roc163")?.analysisParams]));
  // Bug 8: duplicate-title MV — final types Dup=continuous,
  // Tag=label, so labelVariable is Tag (base: first-seen "Dup").
  const mv163 = backNode163(back163, "MV163");
  check("S163d MV labelVariable derives from final types map (duplicate titles)",
    mv163?.data?.variableTypes?.Dup?.type === "continuous" &&
    mv163?.data?.variableTypes?.Tag?.type === "label" &&
    mv163?.data?.labelVariable === "Tag",
    JSON.stringify([mv163?.data?.variableTypes, mv163?.data?.labelVariable]));

  const mutate163 = async (bytes: Uint8Array, fn: (z: JSZip) => Promise<void>) => {
    const z = await JSZip.loadAsync(bytes);
    await fn(z);
    return convertPrism(await z.generateAsync({ type: "uint8array" }), "s163-mut.prism");
  };
  const addSubcolumn163 = async (z: JSZip, setTitle: string, tableTitle: string, csvCol: number) => {
    for (const path of Object.keys(z.files)) {
      if (path.startsWith("data/sets/") && path.endsWith(".json")) {
        const set = JSON.parse(await z.file(path)!.async("string"));
        if (set.title === setTitle) {
          set.replicates = [...(set.replicates ?? []), { ...(set.replicates?.[0] ?? {}) }];
          z.file(path, JSON.stringify(set));
        }
      } else if (path.startsWith("data/sheets/") && path.endsWith("/sheet.json")) {
        const sheet = JSON.parse(await z.file(path)!.async("string"));
        if (sheet.title !== tableTitle) continue;
        const tableUid = sheet.table.uid;
        const csvPath = `data/tables/${tableUid}/data.csv`;
        const csv = await z.file(csvPath)!.async("string");
        z.file(csvPath, csv.trimEnd().split("\n").map((line) => {
          const fields = line.split(",");
          fields.splice(csvCol + 1, 0, "9.9");
          return fields.join(",");
        }).join("\n") + "\n");
        const contentPath = `data/tables/${tableUid}/content.json`;
        const content = JSON.parse(await z.file(contentPath)!.async("string"));
        content.numberOfColumns += 1;
        z.file(contentPath, JSON.stringify(content));
      }
    }
  };
  // Bug 3: 2-subcolumn descriptive input unsupported by name.
  const descRep163 = await mutate163(written163.bytes, (z) => addSubcolumn163(z, "DescA", "Desc163", 0));
  check("S163e descriptive replicate-dataset input unsupported by name",
    !backNode163(descRep163, "desc163") &&
    descRep163.report.analysesUnsupported.some(
      (x) => x.includes("desc163") && x.includes("DESCRIPTIVE_STATISTICS") && x.includes("replicates/summary"),
    ),
    descRep163.report.analysesUnsupported.join(" | "));
  // Bug 7: RM non-specimen fields + factor names warned.
  const rmMut163 = await mutate163(written163.bytes, async (z) => {
    for (const path of Object.keys(z.files)) {
      if (!path.startsWith("analyses/") || !path.endsWith("/sheet.json")) continue;
      const sheet = JSON.parse(await z.file(path)!.async("string"));
      if (sheet.title !== "rm163") continue;
      const uid = path.split("/")[1];
      const params = JSON.parse(await z.file(`analyses/${uid}/parameters.json`)!.async("string"));
      params.content.repeatedMeasures.zeroRandomEffect = "OMIT_FROM_MODEL";
      params.content.repeatedMeasures.useInitialValuesFromGLM = false;
      params.content.repeatedMeasures.removeNonPositiveRandomEffects = true;
      params.content.factorNames = { colFactor: "Treatment", rowFactor: "Time", matchedFactor: "Mouse" };
      z.file(`analyses/${uid}/parameters.json`, JSON.stringify(params));
    }
  });
  check("S163f RM non-specimen fields + factor names warned on import",
    backNode163(rmMut163, "rm163")?.analysisType === "two-way-anova" &&
    ["zeroRandomEffect", "useInitialValuesFromGLM", "removeNonPositiveRandomEffects", "Treatment"]
      .every((s) => rmMut163.report.issues.some((i) => i.message.includes("rm163") && i.message.includes(s))),
    rmMut163.report.issues.map((i) => i.message).join(" | "));
  // Bug 4 (import): transposed trend imports, named.
  const trendMut163 = await mutate163(written163.bytes, async (z) => {
    for (const path of Object.keys(z.files)) {
      if (!path.startsWith("analyses/") || !path.endsWith("/sheet.json")) continue;
      const sheet = JSON.parse(await z.file(path)!.async("string"));
      if (sheet.title !== "chi163") continue;
      const uid = path.split("/")[1];
      const params = JSON.parse(await z.file(`analyses/${uid}/parameters.json`)!.async("string"));
      params.content.calc.method = "CHI_SQUARE_TEST_FOR_TREND";
      z.file(`analyses/${uid}/parameters.json`, JSON.stringify(params));
    }
  });
  check("S163g transposed trend imports with orientation named",
    backNode163(trendMut163, "chi163")?.analysisParams?.test === "trend" &&
    trendMut163.report.issues.some((i) => i.message.includes("chi163") && i.message.includes("transposed")),
    JSON.stringify(backNode163(trendMut163, "chi163")?.analysisParams) + " || " +
      trendMut163.report.issues.map((i) => i.message).join(" | "));

  // Bugs 5 + 3 (ROC) + 2 (importer): sole-ROC round trip.
  const mini163 = {
    nodes: {
      t_mini163: { id: "t_mini163", type: "table", name: "Mini163", parentId: null, tableType: "column",
        data: { columns: ["Title", "Truth", "Score"],
          rows: [[null, "0", "0.11"], [null, "0", "0.22"], [null, "1", "0.88"], [null, "1", "0.99"]] } },
      roc_mini163: ana163("roc_mini163", "t_mini163", "roc-curve", { truth: "Truth", score: "Score", positive: 1 }),
    },
    rootOrder: ["t_mini163"],
    childOrder: { t_mini163: ["roc_mini163"] },
    activeNodeId: "t_mini163",
  };
  const miniWritten163 = await writePrism(mini163 as never, "2.16.0");
  const miniBack1 = await convertPrism(miniWritten163.bytes, "mini163.prism");
  const miniWritten2 = await writePrism(miniBack1.project as never, "2.16.0");
  const miniBack2 = await convertPrism(miniWritten2.bytes, "mini163-2.prism");
  const tableCount163 = (back: any) =>
    Object.values(back.project.nodes).filter((n: any) => n.type === "table").length;
  check("S163h ROC import-write-reimport table count stable (exact written shape in place)",
    tableCount163(miniBack1) === 1 && tableCount163(miniBack2) === 1 &&
    backNode163(miniBack2, "roc_mini163")?.analysisType === "roc-curve",
    `counts=${tableCount163(miniBack1)},${tableCount163(miniBack2)}`);
  const rocRep163 = await mutate163(miniWritten163.bytes, (z) => addSubcolumn163(z, "Control", "Mini163", 2));
  check("S163i ROC replicate control dataset unsupported by name",
    !backNode163(rocRep163, "roc_mini163") &&
    rocRep163.report.analysesUnsupported.some(
      (x) => x.includes("roc_mini163") && x.includes("ROC_CURVE") && x.includes("replicates/summary"),
    ),
    rocRep163.report.analysesUnsupported.join(" | "));
  const rocHex163 = await mutate163(miniWritten163.bytes, async (z) => {
    for (const path of Object.keys(z.files)) {
      if (!path.endsWith("/data.csv")) continue;
      const csv = await z.file(path)!.async("string");
      if (csv.includes(",0.11,0.88")) z.file(path, csv.replace(",0.11,0.88", ",0x10,0.88"));
    }
  });
  check("S163j ROC hex score is text on import (parseCell, not Number)",
    !backNode163(rocHex163, "roc_mini163") &&
    rocHex163.report.analysesUnsupported.some((x) => x.includes("roc_mini163") && x.includes("text")),
    rocHex163.report.analysesUnsupported.join(" | "));
}

// ── W21 (seq963 round-trip matrix): every synthetic Prism 11.2 capture
// in qa/prism-11/seq701 + seq963 imports, writes, and re-imports with
// its table names, analysis name/type pairs, and every original
// numeric cell value preserved (sweep 170: names + values, not just
// counts and a type multiset — a renamed table, a swapped analysis,
// or a dropped value now fails by specimen). Parameter-by-parameter
// identity is deliberately NOT pinned: defaults materialize and
// descriptive sets collapse subcolumns on the round trip, so exact
// params equality would pin normalization, not preservation (the
// decode doc says exactly this). Values are a multiset containment,
// not equality: the ROC split legitimately appends derived score
// columns duplicating values. This is the executable matrix —
// a specimen that starts losing a table or analysis on the round trip
// fails here by name instead of in a dated inventory. (Graph/layout
// regeneration counts are pinned in tests/prism-regen.ts R9; graphs
// are never written — seq962 verdict in
// qa/prism-11/pcffgra4-decode-2026-12-22.md.)
{
  const dirs = ["../qa/prism-11/seq701", "../qa/prism-11/seq963"];
  let files = 0;
  const losses: string[] = [];
  const tableNames = (proj: any) =>
    Object.values(proj.nodes).filter((n: any) => n.type === "table").map((n: any) => n.name).sort();
  const analysisPairs = (proj: any) =>
    Object.values(proj.nodes)
      .filter((n: any) => n.type === "analysis")
      .map((n: any) => `${n.name}:${n.analysisType}`)
      .sort();
  const numericCounts = (proj: any) => {
    const counts = new Map<number, number>();
    for (const n of Object.values(proj.nodes) as any[]) {
      if (n.type !== "table") continue;
      for (const row of n.data?.rows ?? [])
        for (const v of row) {
          if (v === null || String(v).trim() === "") continue;
          const num = Number(v);
          if (Number.isFinite(num)) counts.set(num, (counts.get(num) ?? 0) + 1);
        }
    }
    return counts;
  };
  for (const dir of dirs) {
    const abs = fileURLToPath(new URL(dir + "/", import.meta.url));
    for (const f of readdirSync(abs).filter((x) => x.endsWith(".prism")).sort()) {
      files++;
      const bytes = new Uint8Array(readFileSync(join(abs, f)));
      const conv = await convertPrism(bytes, f);
      const written = await writePrism(conv.project, "2.17.0");
      const back = await convertPrism(written.bytes, "round-trip.prism");
      const problems: string[] = [];
      if (JSON.stringify(tableNames(back.project)) !== JSON.stringify(tableNames(conv.project)))
        problems.push(
          `tables [${tableNames(conv.project).join(",")}]->[${tableNames(back.project).join(",")}]`,
        );
      if (JSON.stringify(analysisPairs(back.project)) !== JSON.stringify(analysisPairs(conv.project)))
        problems.push(
          `analyses [${analysisPairs(conv.project).join(",")}]->[${analysisPairs(back.project).join(",")}]`,
        );
      const backCounts = numericCounts(back.project);
      const missingValues: number[] = [];
      for (const [num, count] of numericCounts(conv.project))
        if ((backCounts.get(num) ?? 0) < count) missingValues.push(num);
      if (missingValues.length) problems.push(`numeric values lost [${missingValues.join(",")}]`);
      if (problems.length) {
        losses.push(
          `${f}: ${problems.join("; ")}, notWritten [${written.report.analysesNotWritten.join("; ")}]`,
        );
      }
    }
  }
  check(
    "W21 seq701+seq963 specimen matrix round-trips table/analysis names+values",
    files === 34 && losses.length === 0,
    losses.length ? losses.join(" | ") : `${files} specimens, no table/analysis/value loss`,
  );
}

// Sweep 167 pins (UNRUN in the fix lane; gate owed): descriptive
// XY/nested import covers every subcolumn, writer AVERAGE divergence
// warning (grouped/XY + summary variant), ROC rejoin numeric
// multiset + normalized labels, nested import exactly-2 / dropped
// empty warned / selected+Dunnett registered.
{
  const xyBytes = await readFile(join(HERE, "..", "qa", "prism-11", "seq963", "seq963b-descriptive-xy.prism"));
  const xyImported = await convertPrism(new Uint8Array(xyBytes), "seq963b-descriptive-xy.prism");
  const xyDesc = (Object.values(xyImported.project.nodes).filter((n: any) => n.type === "analysis") as any[])
    .find((n) => n.analysisType === "descriptive-statistics");
  check("S167a descriptive XY import sets cover all subcolumns",
    JSON.stringify(xyDesc?.analysisParams?.sets) === JSON.stringify(["Alpha_1", "Alpha_2", "Beta_1", "Beta_2"]),
    JSON.stringify(xyDesc?.analysisParams));

  const ana167 = (id: string, parentId: string, analysisType: string, analysisParams: unknown) => ({
    id, type: "analysis", name: id, parentId, analysisType, analysisParams,
  });
  const proj167: any = {
    nodes: {
      t_grp167: { id: "t_grp167", type: "table", name: "Grouped167", parentId: null, tableType: "grouped",
        data: { columns: ["Title", "Control:Y1", "Control:Y2", "Treated:Y1", "Treated:Y2"], groups: 2, replicates: 2,
          rows: [["Low", "10", "11", "13", "14"], ["High", "18", "19", "27", "28"]] } },
      desc_grp167: ana167("desc_grp167", "t_grp167", "descriptive-statistics", { sets: ["Control", "Treated"] }),
      t_xy167: { id: "t_xy167", type: "table", name: "XY167", parentId: null, tableType: "xy",
        data: { columns: ["Title", "X", "Alpha:Y1", "Alpha:Y2", "Beta:Y1", "Beta:Y2"],
          rows: [["r1", "1", "5.0", "5.2", "12.0", "12.4"], ["r2", "2", "5.4", "5.1", "12.8", "12.2"]] } },
      desc_xy167: ana167("desc_xy167", "t_xy167", "descriptive-statistics", { sets: ["Alpha", "Beta"] }),
      t_sum167: { id: "t_sum167", type: "table", name: "Summary167", parentId: null, tableType: "grouped",
        data: { columns: ["Title", "Control:Mean", "Control:SD", "Control:N", "Treated:Mean", "Treated:SD", "Treated:N"],
          groups: 2, replicates: 3, summaryFormat: "mean-sd-n",
          rows: [["Low", "10", "1", "3", "13", "1", "3"], ["High", "18", "2", "3", "27", "2", "3"]] } },
      desc_sum167: ana167("desc_sum167", "t_sum167", "descriptive-statistics", { sets: ["Control", "Treated"] }),
      t_nest167: { id: "t_nest167", type: "table", name: "Nested167", parentId: null, tableType: "nested",
        data: { columns: ["Title", "Control_1", "Control_2", "Control_3", "Low_1", "Low_2", "Low_3", "High_1", "High_2", "High_3", "Empty_1", "Empty_2", "Empty_3"],
          groups: 4, subgroups: 3, replicates: 3,
          rows: [["Exp1", "10", "11", "9", "14", "15", "13", "20", "21", "19", null, null, null],
                 ["Exp2", "12", "11", "13", "16", "15", "17", "22", "21", "23", null, null, null],
                 ["Exp3", "9", "10", "11", "13", "14", "15", "19", "20", "21", null, null, null],
                 ["Exp4", "11", "12", "10", "15", "16", "14", "21", "22", "20", null, null, null]] } },
      desc_nest167: ana167("desc_nest167", "t_nest167", "descriptive-statistics", { sets: ["Control", "Low"] }),
      na167: ana167("na167", "t_nest167", "nested-anova", { posthoc: "sidak", sets: ["Control", "Low", "High", "Empty"] }),
      na_sel167: ana167("na_sel167", "t_nest167", "nested-anova",
        { posthoc: "dunnett", comparisonScope: "selected", control: "Control", compared: [], sets: ["Control", "Low", "High"] }),
      t_roc167: { id: "t_roc167", type: "table", name: "Roc167", parentId: null, tableType: "column",
        data: { columns: ["Title", "Truth", "Score"],
          rows: [[null, "0.0", "0.10"], [null, "0.0", "0.50"], [null, "1.0", "0.90"], [null, "1.0", "1.0"]] } },
      roc167: ana167("roc167", "t_roc167", "roc-curve", { truth: "Truth", score: "Score", positive: "1.0" }),
    },
    rootOrder: ["t_grp167", "t_xy167", "t_sum167", "t_nest167", "t_roc167"],
    childOrder: { t_grp167: ["desc_grp167"], t_xy167: ["desc_xy167"], t_sum167: ["desc_sum167"],
      t_nest167: ["desc_nest167", "na167", "na_sel167"], t_roc167: ["roc167"] },
    activeNodeId: "t_grp167",
  };
  const written167 = await writePrism(proj167 as never, "2.17.0");
  const issues167 = written167.report.issues.map((i) => i.message);
  check("S167b writer descriptive AVERAGE divergence warned (grouped + XY)",
    issues167.some((m) => m.includes("desc_grp167") && m.includes("handleReplicatesAs AVERAGE")) &&
    issues167.some((m) => m.includes("desc_xy167") && m.includes("handleReplicatesAs AVERAGE")),
    issues167.join(" | "));
  check("S167c writer descriptive summary variant named",
    issues167.some((m) => m.includes("desc_sum167") && m.includes("summary subcolumns") && m.includes("Mean/SD/N")),
    issues167.join(" | "));
  check("S167d nested writer warns dropped empty group",
    issues167.some((m) => m.includes("na167") && m.includes("written without") && m.includes("Empty")),
    issues167.join(" | "));
  check("S167e nested selected+Dunnett registered, not written",
    written167.report.analysesNotWritten.some((x) => x.startsWith("na_sel167") && x.includes("selected")),
    written167.report.analysesNotWritten.join(" | "));

  const back167 = await convertPrism(written167.bytes, "s167.prism");
  const backNodes167 = Object.values(back167.project.nodes) as any[];
  const nestDesc167 = backNodes167.find((n) => n.name === "desc_nest167");
  check("S167f descriptive nested import sets cover all subcolumns",
    JSON.stringify(nestDesc167?.analysisParams?.sets) ===
      JSON.stringify(["Control_1", "Control_2", "Control_3", "Low_1", "Low_2", "Low_3"]),
    JSON.stringify(nestDesc167?.analysisParams));
  // ROC scores spelled 1.0/0.50 and truth labels 1.0/0.0: the exact
  // written shape is recognized numerically, so no orphan table.
  const rocTables167 = backNodes167.filter((n) => n.type === "table" && /Roc167/.test(n.name));
  check("S167g ROC rejoin numeric multiset + normalized labels (no orphan)",
    rocTables167.length === 1 && backNodes167.some((n) => n.analysisType === "roc-curve"),
    rocTables167.map((n) => n.name).join(" | "));

  // Nested t import with three input datasets registers (exactly 2):
  // mutate the written nested ANOVA sheet's class to NESTED_T_TEST.
  const z167 = await JSZip.loadAsync(written167.bytes);
  for (const path of Object.keys(z167.files)) {
    if (!path.startsWith("analyses/") || !path.endsWith("/sheet.json")) continue;
    const sheet = JSON.parse(await z167.file(path)!.async("string"));
    if (sheet.title !== "na167") continue;
    sheet.analysisClass = "NESTED_T_TEST";
    z167.file(path, JSON.stringify(sheet));
    const paramsPath = path.replace("/sheet.json", "/parameters.json");
    const params = JSON.parse(await z167.file(paramsPath)!.async("string"));
    params.analysisClass = "NESTED_T_TEST";
    z167.file(paramsPath, JSON.stringify(params));
  }
  const mutated167 = await convertPrism(await z167.generateAsync({ type: "uint8array" }), "s167-nested-t3.prism");
  check("S167h nested t import requires exactly 2 groups",
    mutated167.report.analysesUnsupported.some((x) => x.includes("na167") && x.includes("exactly 2")),
    mutated167.report.analysesUnsupported.join(" | "));
}

// Sweep 170 pins: subcolumn set
// names register instead of widening (descriptive collapse still
// works); column->nested conversion only when the nested analysis
// would write, naming the correlation-matrix it registers.
{
  const ana170 = (id: string, parentId: string, analysisType: string, analysisParams: unknown) => ({
    id, type: "analysis", name: id, parentId, analysisType, analysisParams,
  });
  const repCols170 = ["Title", "Alpha_1", "Alpha_2", "Beta_1", "Beta_2", "Gamma_1", "Gamma_2"];
  const repRows170 = [
    ["r1", "1", "2", "3", "4", "5", "6"],
    ["r2", "2", "3", "4", "5", "6", "7"],
    ["r3", "3", "5", "5", "7", "7", "9"],
  ];
  const proj170 = (children: Record<string, unknown>) => ({
    nodes: {
      t170: { id: "t170", type: "table", name: "Rep170", parentId: null, tableType: "column",
        data: { columns: repCols170, rows: repRows170 } },
      ...children,
    },
    rootOrder: ["t170"],
    childOrder: { t170: Object.keys(children) },
    activeNodeId: "t170",
  });

  // Correlation naming subcolumns Alpha_1/Beta_1 must register
  // not-written (no silent widening to the Alpha/Beta datasets),
  // while descriptive naming every subcolumn still collapses and
  // writes.
  const subWritten170 = await writePrism(
    proj170({
      corr_sub170: ana170("corr_sub170", "t170", "correlation-matrix", { method: "pearson", sets: ["Alpha_1", "Beta_1"] }),
      desc_sub170: ana170("desc_sub170", "t170", "descriptive-statistics", {
        sets: ["Alpha_1", "Alpha_2", "Beta_1", "Beta_2"],
      }),
    }) as never,
    "2.18.0",
  );
  check("S170a correlation Alpha_1/Beta_1 registers, not widened",
    subWritten170.report.analysesNotWritten.some(
      (x) => x.startsWith("corr_sub170") && x.includes("Alpha_1"),
    ) && !subWritten170.report.analyses.includes("corr_sub170"),
    subWritten170.report.analysesNotWritten.join(" | "));
  check("S170b descriptive subcolumn collapse still writes",
    subWritten170.report.analyses.includes("desc_sub170") &&
      !subWritten170.report.analysesNotWritten.some((x) => x.startsWith("desc_sub170")),
    subWritten170.report.analysesNotWritten.join(" | "));

  // Nested ANOVA with selected scope registers anyway: the table
  // must stay column so the correlation-matrix writes.
  const selWritten170 = await writePrism(
    proj170({
      na_sel170: ana170("na_sel170", "t170", "nested-anova", { posthoc: "sidak", comparisonScope: "selected" }),
      corr170: ana170("corr170", "t170", "correlation-matrix", { method: "pearson", sets: ["Alpha", "Beta"] }),
    }) as never,
    "2.18.0",
  );
  check("S170c unwritable nested does not convert table; correlation-matrix writes",
    selWritten170.report.analyses.includes("corr170") &&
      selWritten170.report.analysesNotWritten.some((x) => x.startsWith("na_sel170") && x.includes("selected")) &&
      !selWritten170.report.issues.some((i) => i.message.includes("nested table format")),
    `${selWritten170.report.analyses.join(",")} || ${selWritten170.report.analysesNotWritten.join(" | ")} || ${selWritten170.report.issues.map((i) => i.message).join(" | ")}`);

  // Writable nested converts, and the conversion warning names the
  // correlation-matrix the format change registers.
  const convWritten170 = await writePrism(
    proj170({
      na170: ana170("na170", "t170", "nested-anova", { posthoc: "sidak" }),
      corr170: ana170("corr170", "t170", "correlation-matrix", { method: "pearson", sets: ["Alpha", "Beta"] }),
    }) as never,
    "2.18.0",
  );
  check("S170d writable nested converts; warning names registered correlation-matrix",
    convWritten170.report.analyses.includes("na170") &&
      convWritten170.report.analysesNotWritten.some((x) => x.startsWith("corr170")) &&
      convWritten170.report.issues.some(
        (i) => i.message.includes("nested table format") && i.message.includes("corr170") && i.message.includes("correlation-matrix"),
      ),
    `${convWritten170.report.analyses.join(",")} || ${convWritten170.report.analysesNotWritten.join(" | ")} || ${convWritten170.report.issues.map((i) => i.message).join(" | ")}`);

  // Sweep 171: na170 orphaned (in nodes, removed from childOrder)
  // must not trigger the conversion — table stays column and
  // corr170 writes.
  const orphanProj171 = proj170({
    na170: ana170("na170", "t170", "nested-anova", { posthoc: "sidak" }),
    corr170: ana170("corr170", "t170", "correlation-matrix", { method: "pearson", sets: ["Alpha", "Beta"] }),
  });
  orphanProj171.childOrder.t170 = ["corr170"];
  const orphanWritten171 = await writePrism(orphanProj171 as never, "2.19.0");
  check("S171 orphaned nested analysis does not convert table; correlation-matrix writes",
    orphanWritten171.report.analyses.includes("corr170") &&
      !orphanWritten171.report.issues.some((i) => i.message.includes("nested table format")),
    `${orphanWritten171.report.analyses.join(",")} || ${orphanWritten171.report.analysesNotWritten.join(" | ")} || ${orphanWritten171.report.issues.map((i) => i.message).join(" | ")}`);
}

// Sweep 176 E4/E5/E13: logistic outcome values, malformed params,
// Deming spread crash, logistic CI/model-comparison import warnings.
{
  const proj176 = {
    nodes: {
      t_mv176: { id: "t_mv176", type: "table", name: "MV176", parentId: null, tableType: "multiple",
        data: { columns: ["Title", "Y01", "Y12", "Y0", "X1"],
          rows: [["r1","0","1","0","1"],["r2","0","2","0","2"],["r3","1","1","0","3"],["r4","1","2","0","4"]] } },
      logi_good176: { id: "logi_good176", type: "analysis", name: "logi_good176", parentId: "t_mv176",
        analysisType: "multiple-logistic-regression",
        analysisParams: { dependent: "Y01", predictors: ["X1"], ciMethod: "wald" } },
      logi_12176: { id: "logi_12176", type: "analysis", name: "logi_12176", parentId: "t_mv176",
        analysisType: "multiple-logistic-regression",
        analysisParams: { dependent: "Y12", predictors: ["X1"] } },
      logi_single176: { id: "logi_single176", type: "analysis", name: "logi_single176", parentId: "t_mv176",
        analysisType: "multiple-logistic-regression",
        analysisParams: { dependent: "Y0", predictors: ["X1"] } },
      logi_ci176: { id: "logi_ci176", type: "analysis", name: "logi_ci176", parentId: "t_mv176",
        analysisType: "multiple-logistic-regression",
        analysisParams: { dependent: "Y01", predictors: ["X1"], ciMethod: "bogus" } },
      t_xy176: { id: "t_xy176", type: "table", name: "XY176", parentId: null, tableType: "xy",
        data: { columns: ["Title", "X", "Y"],
          rows: [["r1","1","2"],["r2","2","4"],["r3","3","6"],["r4","4","8"]] } },
      deming_bad176: { id: "deming_bad176", type: "analysis", name: "deming_bad176", parentId: "t_xy176",
        analysisType: "deming-regression", analysisParams: { y: "Y", lambda: "4" } },
      auc_base176: { id: "auc_base176", type: "analysis", name: "auc_base176", parentId: "t_xy176",
        analysisType: "area-under-curve", analysisParams: { baseline: "2" } },
      auc_ignore176: { id: "auc_ignore176", type: "analysis", name: "auc_ignore176", parentId: "t_xy176",
        analysisType: "area-under-curve", analysisParams: { ignorePeaksBelow: "10" } },
      auc_peaks176: { id: "auc_peaks176", type: "analysis", name: "auc_peaks176", parentId: "t_xy176",
        analysisType: "area-under-curve", analysisParams: { peaksAboveBaselineOnly: "yes" } },
    },
    rootOrder: ["t_mv176", "t_xy176"],
    childOrder: {
      t_mv176: ["logi_good176", "logi_12176", "logi_single176", "logi_ci176"],
      t_xy176: ["deming_bad176", "auc_base176", "auc_ignore176", "auc_peaks176"],
    },
    activeNodeId: "t_mv176",
  };
  const written176 = await writePrism(proj176 as never, "2.24.0");
  const notWritten176 = written176.report.analysesNotWritten.join("\n");
  check("S176a logistic 1/2 and single-class outcomes register, 0/1 writes (E4)",
    written176.report.analyses.includes("logi_good176") &&
    !written176.report.analyses.includes("logi_12176") &&
    !written176.report.analyses.includes("logi_single176") &&
    notWritten176.includes("logi_12176") && notWritten176.includes("only 0 and 1") &&
    notWritten176.includes("logi_single176"),
    `${written176.report.analyses.join(",")} || ${notWritten176.replace(/\n/g, " | ")}`);
  check("S176b malformed lambda/baseline/ignore/peaks/ciMethod register (E13)",
    ["deming_bad176", "auc_base176", "auc_ignore176", "auc_peaks176", "logi_ci176"].every(
      (n) => !written176.report.analyses.includes(n) && notWritten176.includes(n),
    ),
    notWritten176.replace(/\n/g, " | "));

  // E5: mutate the written logistic sheet's confidence/modelComparison
  // and read it back — every dropped setting must warn by name.
  const z176 = await JSZip.loadAsync(written176.bytes);
  for (const path of Object.keys(z176.files)) {
    if (!path.startsWith("analyses/") || !path.endsWith("/sheet.json")) continue;
    const sheet = JSON.parse(await z176.file(path)!.async("string"));
    if (sheet.title !== "logi_good176") continue;
    const uid = path.split("/")[1];
    const params = JSON.parse(await z176.file(`analyses/${uid}/parameters.json`)!.async("string"));
    params.content.confidence = { calcCI: false, ciMethod: "BOOTSTRAP", confidenceLevel: 99 };
    params.content.modelComparison = { method: "LIKELIHOOD_RATIO", alpha: 0.05 };
    z176.file(`analyses/${uid}/parameters.json`, JSON.stringify(params));
  }
  const back176 = await convertPrism(
    await z176.generateAsync({ type: "uint8array" }),
    "s176-logistic.prism",
  );
  const warnings176 = back176.report.issues.map((i) => i.message).join("\n");
  check("S176c logistic CI level/method/calcCI/model-comparison warn on import (E5)",
    warnings176.includes("99% confidence level") &&
    warnings176.includes("BOOTSTRAP") &&
    warnings176.includes("not calculated") &&
    warnings176.includes("LIKELIHOOD_RATIO"),
    warnings176.replace(/\n/g, " | "));

  // E13: Deming on a 200k-row table must not spread-crash the export.
  const bigRows176 = Array.from({ length: 200_001 }, (_, i) => [null, String(i), String(i % 97)]);
  const projBig176 = {
    nodes: {
      t_big176: { id: "t_big176", type: "table", name: "Big176", parentId: null, tableType: "xy",
        data: { columns: ["Title", "X", "Y"], rows: bigRows176 } },
      deming_big176: { id: "deming_big176", type: "analysis", name: "deming_big176", parentId: "t_big176",
        analysisType: "deming-regression", analysisParams: { y: "Y", lambda: 1 } },
    },
    rootOrder: ["t_big176"],
    childOrder: { t_big176: ["deming_big176"] },
    activeNodeId: "t_big176",
  };
  const writtenBig176 = await writePrism(projBig176 as never, "2.24.0");
  check("S176d Deming writes on a 200k-row table (E13)",
    writtenBig176.report.analyses.includes("deming_big176"),
    writtenBig176.report.analysesNotWritten.join(" | "));
}

console.log(`\n${checks - failures}/${checks} checks passed.`);
process.exit(failures ? 1 : 0);
