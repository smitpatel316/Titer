/// <reference types="node" />
// Sweep 138 Lane A pins (plane24/sweep138) on 28e12d3c (2.7.2), re-fetched
// at lane start. Sweep 134-136 areas (plane22/a.ts), sweep 137 (#336:
// variable-types/search/telemetry-audit) and frozen #331-#342 file lists
// read first; nothing here duplicates a frozen lane (their files are
// plugins/graphs-stats/updater-rust/flow/ui, mcp-graphs crop, checks.ts
// wiring, flow-comp2 E2E, seq750/coderabbit docs).
// Areas hunted this lane: prism.ts reader deep, grid/table ops deep
// (table-data.ts), native bridge pure helpers (office-export Keynote
// sizing), webr.ts/r-queue (read, no defect), telemetry-send/flush
// (read, single-flight already sound), project-file pure helpers
// (read, sound). Rust MCP tools: not hunted — disk was <20 GiB at the
// decision point, so no cargo run was allowed.
//
// FIXED here (§A FAIL on base 28e12d3c, PASS on head):
//  A1 — .prism reader trusted a dataset's replicate range however wide:
//    "0~999999999" counted a billion subcolumns (replicateRangeProblems
//    flagged nothing), and with every count "known" the layout never
//    checked the counts against the file's declared column total — the
//    emission loops fabricated that many null columns (a hang/OOM on a
//    crafted file). Oversized/unsafe ranges are now problems (count
//    unknown: infer or refuse), and a known layout spanning more than
//    the declared columns is refused like the inferred-count branch.
//  A2 — renameGroup / renameSubgroup / renameSubcolumn carried widths,
//    decimals and the integer declaration to the new names but left the
//    name-keyed variableTypes, levelOrder and labelVariable behind — a
//    manual variable type (and its level order) silently vanished from
//    every renamed sub-column. They now follow, like every other rename.
//  A3 — setCellBackground / rangeCellBackground did not clamp a negative
//    range start (every sibling range reader does): painting wrote
//    phantom "-1,c" keys into the project, and the background verdict
//    read "mixed" over phantom rows.
//  A4 — keynoteSizePoints rejected non-positive sizes but not
//    non-finite ones: an infinite pixel size reached the AppleScript as
//    a literal "Infinity" slide size; an infinite DPI sized it 0 pt.
//  A5 — writeBlock padded rows to the table width with an unclamped
//    `width - src.length`: a row wider than the columns threw
//    RangeError ("Invalid array length") on any write.
//
// Clean controls (§B, pass on base and head by design): a normal
// replicate range is problem-free; a consistent .prism imports as
// before; a rename with no name-keyed maps stays map-free; an ordinary
// paint/verdict is unchanged; keynoteSizePoints(600, 300, 150) is
// 288x144 pt; a short row still pads on write.
// Standalone: `node --import tsx tests/plane24/a.ts`.
import JSZip from "jszip";
import { convertPrism, replicateRangeProblems } from "../../src/lib/prism";
import {
  newGroupedTable,
  newNestedTable,
  rangeCellBackground,
  renameGroup,
  renameSubcolumn,
  renameSubgroup,
  setCellBackground,
  writeBlock,
} from "../../src/views/tables/table-data";
import { keynoteSizePoints } from "../../src/lib/office-export";
import type { TableData } from "../../src/store/types";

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
function throwsWith(fn: () => unknown, needle: string): boolean {
  try {
    fn();
  } catch (err) {
    return err instanceof Error && err.message.includes(needle);
  }
  return false;
}

// ── A1: .prism replicate ranges ────────────────────────────────────────
const problemsFor = (range: string) =>
  replicateRangeProblems({ "replicate ranges": [{ range }] } as never);

check("A1a oversized range is a problem", problemsFor("0~999999999").some((p) => p.includes("import ceiling")), problemsFor("0~999999999").join(";"));
check("A1b unsafe-integer range is a problem", problemsFor("9999999999999999~9999999999999999").length === 1, problemsFor("9999999999999999~9999999999999999").join(";"));
check("B1a normal range is problem-free", problemsFor("0~1").length === 0);
check("B1b reversed range still flagged", problemsFor("2~0").some((p) => p.includes("reversed")));

// A minimal synthetic .prism (the shape tests/prism.ts builds): one
// column table, one dataset, declared column/row counts in content.json.
async function buildPrism(opts: { declaredCols?: number; range: string; csv?: string }): Promise<Uint8Array> {
  const z = new JSZip();
  const sheetUid = "11111111-1111-1111-1111-111111111111";
  const tableUid = "22222222-2222-2222-2222-222222222222";
  const aUid = "33333333-3333-3333-3333-333333333333";
  z.file(
    "document.json",
    JSON.stringify({
      "@class": "Document",
      createdBy: { name: "Prism", version: "10.3.0" },
      formatVersion: "1-4-1",
      sheets: { graphs: [], layouts: [], analyses: [], info: [], data: [sheetUid] },
      sheetAttributesMap: { [sheetUid]: { title: "T" } },
    }),
  );
  z.file(
    `data/sheets/${sheetUid}/sheet.json`,
    JSON.stringify({
      "@class": "DataSheet",
      title: "T",
      table: { uid: tableUid, format: "column", dataFormat: "y_replicates", replicatesCount: 99, dataSets: [aUid] },
    }),
  );
  z.file(`data/tables/${tableUid}/content.json`, JSON.stringify({ ...(opts.declaredCols === undefined ? {} : { numberOfColumns: opts.declaredCols }), numberOfRows: 2, version: 1 }));
  z.file(`data/tables/${tableUid}/data.csv`, opts.csv ?? "10,11\n20,21\n");
  z.file(
    `data/sets/${aUid}.json`,
    JSON.stringify({
      "@class": "DataSet",
      uid: aUid,
      format: "y_replicates",
      title: "A",
      attributes: ["DS_ATTR_Y"],
      "replicate ranges": [{ range: opts.range }],
    }),
  );
  return new Uint8Array(await z.generateAsync({ type: "uint8array" }));
}

function importedTable(project: Awaited<ReturnType<typeof convertPrism>>["project"]): TableData | undefined {
  return project.rootOrder
    .map((id) => project.nodes[id])
    .find((n) => n?.type === "table")?.data;
}

// Known counts spanning more than the declared columns: refused, said.
// (Two tables: a good one so the convert still returns a report to read.)
async function buildOverPrism(): Promise<Uint8Array> {
  const z = new JSZip();
  const parts = [
    { sheet: "11111111-1111-1111-1111-111111111111", table: "22222222-2222-2222-2222-222222222222", set: "33333333-3333-3333-3333-333333333333", title: "Good", declared: 2 },
    { sheet: "44444444-4444-4444-4444-444444444444", table: "55555555-5555-5555-5555-555555555555", set: "66666666-6666-6666-6666-666666666666", title: "Over", declared: 1 },
  ];
  z.file(
    "document.json",
    JSON.stringify({
      "@class": "Document",
      createdBy: { name: "Prism", version: "10.3.0" },
      formatVersion: "1-4-1",
      sheets: { graphs: [], layouts: [], analyses: [], info: [], data: parts.map((p) => p.sheet) },
      sheetAttributesMap: Object.fromEntries(parts.map((p) => [p.sheet, { title: p.title }])),
    }),
  );
  for (const p of parts) {
    z.file(
      `data/sheets/${p.sheet}/sheet.json`,
      JSON.stringify({
        "@class": "DataSheet",
        title: p.title,
        table: { uid: p.table, format: "column", dataFormat: "y_replicates", replicatesCount: 99, dataSets: [p.set] },
      }),
    );
    z.file(`data/tables/${p.table}/content.json`, JSON.stringify({ numberOfColumns: p.declared, numberOfRows: 2, version: 1 }));
    z.file(`data/tables/${p.table}/data.csv`, "10,11\n20,21\n");
    z.file(
      `data/sets/${p.set}.json`,
      JSON.stringify({
        "@class": "DataSet",
        uid: p.set,
        format: "y_replicates",
        title: "A",
        attributes: ["DS_ATTR_Y"],
        "replicate ranges": [{ range: "0~1" }],
      }),
    );
  }
  return new Uint8Array(await z.generateAsync({ type: "uint8array" }));
}
{
  const { project, report } = await convertPrism(await buildOverPrism(), "sweep138-over.prism");
  const names = project.rootOrder.map((id) => project.nodes[id]).filter((n) => n?.type === "table").map((n) => n?.name);
  check("A1c over-declared layout leaves that table out, keeps the good one", JSON.stringify(names) === JSON.stringify(["Good"]), names.join(","));
  check(
    "A1d over-declared layout names the span",
    report.issues.some((i) => i.message.includes("already span 2 columns but the file declares only 1")),
    report.issues.map((i) => i.message).join(" | "),
  );
}
// Oversized range (200k wide, not a billion, so the base finishes fast
// and FAILs by assertion instead of hanging): the count becomes unknown
// and is inferred from the declared width — the two real columns.
{
  const { project, report } = await convertPrism(await buildPrism({ declaredCols: 2, range: "0~199999" }), "sweep138-huge.prism");
  const data = importedTable(project);
  check(
    "A1e oversized range infers the declared width, no phantom columns",
    JSON.stringify(data?.columns) === JSON.stringify(["Title", "A_1", "A_2"]) &&
      JSON.stringify(data?.rows) === JSON.stringify([[null, "10", "11"], [null, "20", "21"]]),
    `cols=${(data?.columns ?? []).length} first=${(data?.columns ?? []).slice(0, 4).join(",")}`,
  );
  check(
    "A1f oversized range is named in the report",
    report.issues.some((i) => i.message.includes("0~199999")),
    report.issues.map((i) => i.message).join(" | ").slice(0, 200),
  );
}
// Control: a consistent file imports exactly as before.
{
  const { project } = await convertPrism(await buildPrism({ declaredCols: 2, range: "0~1" }), "sweep138-ok.prism");
  const data = importedTable(project);
  check(
    "B1c consistent file imports as before",
    JSON.stringify(data?.columns) === JSON.stringify(["Title", "A_1", "A_2"]) &&
      JSON.stringify(data?.rows) === JSON.stringify([[null, "10", "11"], [null, "20", "21"]]),
  );
}

// CR #347: no declared width + ragged CSV — the widest row, not the
// first, is the width on offer; the second column must import.
{
  const { project } = await convertPrism(
    await buildPrism({ range: "0~1", csv: "10\n20,21\n" }),
    "sweep138-ragged.prism",
  );
  const data = importedTable(project);
  check(
    "A1g absent declaration uses widest CSV row",
    JSON.stringify(data?.rows) === JSON.stringify([[null, "10", null], [null, "20", "21"]]),
    JSON.stringify(data?.rows),
  );
}

// ── A2: renames carry the name-keyed maps ──────────────────────────────
const grouped: TableData = {
  ...newGroupedTable(2, 2),
  variableTypes: {
    "A:Y1": { type: "categorical", manual: true },
    "B:Y1": { type: "continuous", manual: true },
  },
  levelOrder: { "A:Y1": ["x", "y"], "B:Y1": ["p"] },
  labelVariable: "A:Y1",
};
{
  const out = renameGroup(grouped, "A", "Alpha");
  check("A2a renameGroup carries variableTypes", out.variableTypes?.["Alpha:Y1"]?.type === "categorical" && out.variableTypes?.["A:Y1"] === undefined, JSON.stringify(out.variableTypes));
  check("A2b renameGroup carries levelOrder", JSON.stringify(out.levelOrder?.["Alpha:Y1"]) === JSON.stringify(["x", "y"]), JSON.stringify(out.levelOrder));
  check("A2c renameGroup carries labelVariable", out.labelVariable === "Alpha:Y1", String(out.labelVariable));
  check("A2d renameGroup leaves group B untouched", out.variableTypes?.["B:Y1"]?.type === "continuous" && JSON.stringify(out.levelOrder?.["B:Y1"]) === JSON.stringify(["p"]));
}
{
  const nested: TableData = {
    ...newNestedTable(1, 2, 1),
    variableTypes: { "A:S1:R1": { type: "categorical", manual: true } },
    levelOrder: { "A:S1:R1": ["x"] },
    labelVariable: "A:S1:R1",
  };
  const out = renameSubgroup(nested, "A", "S1", "Mouse1");
  check("A2e renameSubgroup carries variableTypes", out.variableTypes?.["A:Mouse1:R1"]?.type === "categorical" && out.variableTypes?.["A:S1:R1"] === undefined, JSON.stringify(out.variableTypes));
  check("A2f renameSubgroup carries levelOrder + labelVariable", JSON.stringify(out.levelOrder?.["A:Mouse1:R1"]) === JSON.stringify(["x"]) && out.labelVariable === "A:Mouse1:R1", `${JSON.stringify(out.levelOrder)} ${String(out.labelVariable)}`);
}
{
  const out = renameSubcolumn(grouped, 1, "Rep A"); // A:Y1 -> A:Rep A
  check("A2g renameSubcolumn carries variableTypes", out.variableTypes?.["A:Rep A"]?.type === "categorical" && out.variableTypes?.["A:Y1"] === undefined, JSON.stringify(out.variableTypes));
  check("A2h renameSubcolumn carries levelOrder + labelVariable", JSON.stringify(out.levelOrder?.["A:Rep A"]) === JSON.stringify(["x", "y"]) && out.labelVariable === "A:Rep A", `${JSON.stringify(out.levelOrder)} ${String(out.labelVariable)}`);
}
{
  const bare = newGroupedTable(1, 1);
  const out = renameGroup(bare, "A", "Alpha");
  check("B2a rename with no maps stays map-free", out.variableTypes === undefined && out.levelOrder === undefined && out.labelVariable === undefined);
}

// ── A3: paint ranges clamp at 0 ────────────────────────────────────────
const twoRows: TableData = { columns: ["Title", "A"], rows: [["r", "1"], ["s", "2"]] };
{
  const painted = setCellBackground(twoRows, { r0: -1, r1: 0, c0: -1, c1: 1 }, "red");
  const keys = Object.keys(painted.cellBackgrounds ?? {}).sort();
  check("A3a negative range paints no phantom keys", JSON.stringify(keys) === JSON.stringify(["0,0", "0,1"]), keys.join(" "));
  const bg: TableData = { ...twoRows, cellBackgrounds: { "0,0": "red", "0,1": "red" } };
  check("A3b negative start reads the uniform colour, not mixed", rangeCellBackground(bg, { r0: -1, r1: 0, c0: 0, c1: 1 }) === "red");
  check("B3a ordinary paint unchanged", setCellBackground(twoRows, { r0: 0, r1: 0, c0: 1, c1: 1 }, "yellow").cellBackgrounds?.["0,1"] === "yellow");
}

// ── A4: Keynote sizing rejects non-finite inputs ───────────────────────
check("A4a infinite width throws", throwsWith(() => keynoteSizePoints(Infinity, 100, 72), "positive image size"));
check("A4b infinite dpi throws", throwsWith(() => keynoteSizePoints(100, 100, Infinity), "positive DPI"));
check("B4a ordinary size unchanged", JSON.stringify(keynoteSizePoints(600, 300, 150)) === JSON.stringify({ widthPt: 288, heightPt: 144 }));
check("B4b NaN still throws", throwsWith(() => keynoteSizePoints(NaN, 100, 72), "positive image size"));

// ── A5: writeBlock on a wider-than-columns row ─────────────────────────
{
  const wide: TableData = { columns: ["Title", "A"], rows: [["r", "1", "EXTRA"]] };
  let out: TableData | undefined;
  let threw = "";
  try {
    out = writeBlock(wide, 0, 1, [["9"]], "column");
  } catch (err) {
    threw = String(err);
  }
  check("A5a touched wider row keeps its extra cell, no throw", !threw && JSON.stringify(out?.rows) === JSON.stringify([["r", "9", "EXTRA"]]), threw || JSON.stringify(out?.rows));
}
{
  const wide: TableData = { columns: ["Title", "A"], rows: [["r", "1"], ["s", "2", "EXTRA"]] };
  let out: TableData | undefined;
  let threw = "";
  try {
    out = writeBlock(wide, 0, 1, [["9"]], "column");
  } catch (err) {
    threw = String(err);
  }
  check("A5b untouched wider row survives a write elsewhere", !threw && JSON.stringify(out?.rows?.[1]) === JSON.stringify(["s", "2", "EXTRA"]), threw || JSON.stringify(out?.rows));
  const short: TableData = { columns: ["Title", "A"], rows: [["r"]] };
  check("B5a short row still pads to width on write", JSON.stringify(writeBlock(short, 0, 1, [["7"]], "column").rows) === JSON.stringify([["r", "7"]]));
}

console.log(`\nplane24/a (sweep138): ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
