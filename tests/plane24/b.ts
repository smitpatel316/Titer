/// <reference types="node" />
// Round 24 Lane B: next-hotspot behaviour pins on the 2.7.2 base
// (28e12d3c), after R23 Lane C (#335: prism-write shapes, wsp-reader,
// prism.ts helpers, calcvars, mcp-graphs drawing, store helpers) and
// Lane A (#336: variable-types/search/telemetry-audit). Targets were
// picked by an exported-vs-tested inventory over the R20 candidate
// remainders (direct test-file counts, checks.ts excluded):
//   - src/lib/prism.ts zip loader (loadPrismZip/readZipTextCapped/
//     parseExcludedRows/MAX_PRISM_ZIP_ENTRY_BYTES): zero direct files;
//     #335 pinned the pure helpers around them, never the loader.
//   - src/lib/dataset.ts grouping helpers (leadOf, valuesAt,
//     orderLevels, isLabelVariable, groupsOf, seriesOfDataset):
//     zero files anywhere on main.
//   - src/views/tables/table-data.ts transpose + format-switch
//     remainders (transposeMove/isIntegerText zero anywhere; the
//     transpose family, summary-loses and change-format switches
//     checks.ts-only): the largest remaining pure surface.
//   - src/store/mcp-graphs.ts layout/floating-note remainders
//     (executeUpdateLayout checks.ts-only; update/delete floating
//     note missing-branch refusals beyond checks/tracks.ts rows).
//   - src/flow/gating.ts setPopulationPredicate (one file).
// Deliberately NOT duplicated: #335 rows, plane22/c dialog/comp/
// gating tree ops, plane21/d updater/channel, plane18/g + plane19/g
// project-file helpers, checks/tracks.ts floating-note happy paths.
// Held: channel/updates remainders (every runtime export already
// multi-file covered; updates.ts is in #340's diff), project-file
// remainder (parse/serialize 23/37 files; thin helpers pinned in
// plane19/g), evaluateGatesInRust (mock.module needs node:test,
// held since #324), full TS/Rust suites (disk below 20 GiB).
// Synthetic data only (hand-built tables/zips, injected deps).
// Standalone: node --import tsx tests/plane24/b.ts
import JSZip from "jszip";
import {
  loadPrismZip,
  readZipTextCapped,
  parseExcludedRows,
  MAX_PRISM_ZIP_ENTRY_BYTES,
} from "../../src/lib/prism";
import {
  leadOf,
  valuesAt,
  orderLevels,
  isLabelVariable,
  groupsOf,
  datasetColumns,
  xyProblem,
  setColumns,
  seriesOfDataset,
  nestedGroupsOf,
  readTable,
} from "../../src/lib/dataset";
import type { Column } from "../../src/lib/dataset";
import {
  isIntegerText,
  xFormatOf,
  transposeBlock,
  transposeMarks,
  transposeMove,
  canTransposeTable,
  transposeTable,
  applySummaryFormatLoses,
  applySummaryFormatXYLoses,
  changeErrorFormat,
  changeXFormat,
  changeXConversion,
} from "../../src/views/tables/table-data";
import { executeUpdateLayout, executeUpdateFloatingNote, executeDeleteFloatingNote } from "../../src/store/mcp-graphs";
import { setPopulationPredicate } from "../../src/flow/gating";
import type { FlowPopulationPredicate, FlowPopulationRef } from "../../src/flow/sample";
import type { TableData } from "../../src/store/types";

let passed = 0;
let failed = 0;
const failures: string[] = [];
function check(name: string, cond: boolean, detail?: string): void {
  if (cond) {
    passed++;
    console.log(`ok ${passed + failed} - ${name}`);
  } else {
    failed++;
    failures.push(detail ? `${name} (${detail})` : name);
    console.log(`FAIL ${passed + failed} - ${name}${detail ? ` :: ${detail}` : ""}`);
  }
}
function throwsCheck(name: string, fn: () => unknown, re: RegExp): void {
  try {
    fn();
    check(name, false, "did not throw");
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    check(name, re.test(msg), `threw: ${msg}`);
  }
}
const eq = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const col = (name: string, byRow: (number | null)[], extra: Partial<Column> = {}): Column => ({
  name,
  cells: byRow.map((v) => (v == null ? null : String(v))),
  byRow,
  values: byRow.filter((v): v is number => v != null),
  rows: byRow.flatMap((v, i) => (v == null ? [] : [i])),
  ...extra,
});
const td = (t: Partial<TableData>): TableData => ({ columns: ["Title", "A"], rows: [["r1", "1"]], ...t }) as TableData;

// ── A: prism.ts ZIP loader deeper paths ────────────────────────────────
check("A1 MAX_PRISM_ZIP_ENTRY_BYTES is the 256 MiB entry cap", MAX_PRISM_ZIP_ENTRY_BYTES === 256 * 1024 * 1024, `${MAX_PRISM_ZIP_ENTRY_BYTES}`);
check(
  "A2 parseExcludedRows single, range, trimmed and zero forms",
  eq(parseExcludedRows("8"), [8]) &&
    eq(parseExcludedRows("9~10"), [9, 10]) &&
    eq(parseExcludedRows(" 3 "), [3]) &&
    eq(parseExcludedRows("0"), [0]) &&
    eq(parseExcludedRows("5~5"), [5]),
  JSON.stringify([parseExcludedRows("8"), parseExcludedRows("9~10"), parseExcludedRows("0")]),
);
check(
  "A3 parseExcludedRows refuses reversed and oversized ranges, allows the 1M span",
  parseExcludedRows("10~9") === null &&
    parseExcludedRows("1~1000002") === null &&
    parseExcludedRows("1~1000001")?.length === 1000001,
);
check(
  "A4 parseExcludedRows refuses unsafe and malformed spellings",
  parseExcludedRows("99999999999999999999") === null &&
    parseExcludedRows("x") === null &&
    parseExcludedRows("") === null &&
    parseExcludedRows("1~") === null &&
    parseExcludedRows("1.5") === null &&
    parseExcludedRows("-3") === null &&
    parseExcludedRows("1~2~3") === null,
);
{
  const zip = new JSZip();
  zip.file("data.json", JSON.stringify({ a: 1 }));
  zip.file("notes.txt", "1234567");
  const bytes = await zip.generateAsync({ type: "uint8array" });
  const loaded = await loadPrismZip(bytes, "ok.prism");
  check("A5 loadPrismZip loads a synthetic archive's parts", eq(Object.keys(loaded.files).sort(), ["data.json", "notes.txt"]), Object.keys(loaded.files).join(","));
  check(
    "A6 readZipTextCapped reads present parts and nulls absent ones",
    (await readZipTextCapped(loaded, "data.json")) === '{"a":1}' && (await readZipTextCapped(loaded, "nope.json")) === null,
  );
  check(
    "A7 readZipTextCapped passes an entry at the cap and refuses one past it",
    (await readZipTextCapped(loaded, "notes.txt", 7)) === "1234567",
  );
  let capMsg = "";
  try {
    await readZipTextCapped(loaded, "notes.txt", 6);
  } catch (err) {
    capMsg = err instanceof Error ? err.message : String(err);
  }
  check("A7b over-cap refusal names the part", /notes\.txt/.test(capMsg) && /expands past/.test(capMsg), capMsg);
}
{
  let badMsg = "";
  try {
    await loadPrismZip(new TextEncoder().encode("not a zip"), "bad.prism");
  } catch (err) {
    badMsg = err instanceof Error ? err.message : String(err);
  }
  check(
    "A8 loadPrismZip refuses non-ZIP bytes naming the source",
    /bad\.prism/.test(badMsg) && /isn't a Prism 10 \.prism file/.test(badMsg),
    badMsg || "did not throw",
  );
}

// ── B: dataset.ts grouping helpers (zero direct files on main) ─────────
check(
  "B1 leadOf counts columns before the groups (plain, grouped, XY-grouped, nested)",
  leadOf(td({})) === 2 &&
    leadOf(td({ columns: ["Title", "A:Y1", "A:Y2", "B:Y1", "B:Y2"], groups: 2, replicates: 2 })) === 1 &&
    leadOf(td({ columns: ["Title", "X", "A:Y1", "A:Y2"], groups: 1, replicates: 2 })) === 2 &&
    leadOf(td({ columns: ["Title", "A:S1:R1"], groups: 1, subgroups: 1, replicates: 1 })) === 1,
);
check(
  "B2 valuesAt keeps only present numbers at the row, blanks skipped",
  eq(valuesAt([col("A", [1, null, 3]), col("B", [null, 2, null])], 0), [1]) &&
    eq(valuesAt([col("A", [1, null, 3]), col("B", [null, 2, null])], 1), [2]) &&
    eq(valuesAt([col("A", [1, null, 3])], 1), []),
);
{
  const levels = ["b", "a"];
  check(
    "B3 orderLevels without an order returns the list as discovered",
    orderLevels(levels) === levels && orderLevels(levels, []) === levels,
  );
}
check(
  "B4 orderLevels ranks named levels first, unknowns after in discovery order",
  eq(orderLevels(["Male", "Female", "Other", "Unknown"], ["female", "male"]), ["Female", "Male", "Other", "Unknown"]),
);
check(
  "B5 orderLevels keys trim and case-fold; duplicate spellings keep discovery order",
  eq(orderLevels([" Female ", "male"], ["FEMALE", "MALE"]), [" Female ", "male"]) &&
    eq(orderLevels(["Female", "female", "Male"], ["male", "female"]), ["Male", "Female", "female"]),
);
check(
  "B6 isLabelVariable is true only for the label type",
  isLabelVariable({ variableType: "label" }) &&
    !isLabelVariable({ variableType: "categorical" }) &&
    !isLabelVariable({ variableType: "continuous" }) &&
    !isLabelVariable({}),
);
check(
  "B7 groupsOf pools colon replicates under their set and leaves plain columns solo",
  eq(
    groupsOf([col("A:Y1", [1]), col("A:Y2", [2]), col("B:Y1", [3])]).map((g) => [g.name, g.columns.map((c) => c.name)]),
    [
      ["A", ["A:Y1", "A:Y2"]],
      ["B", ["B:Y1"]],
    ],
  ) && eq(groupsOf([col("X", [1]), col("Y", [2])]).map((g) => g.name), ["X", "Y"]),
);
check(
  "B8 groupsOf leaves out groups holding no number",
  eq(groupsOf([col("A:Y1", [null]), col("B:Y1", [5])]).map((g) => g.name), ["B"]),
);
check(
  "B9 datasetColumns exact name wins, then pooled set, then Name_N replicates (escaped)",
  eq(datasetColumns([col("Control", [1]), col("Control_1", [2])], "Control").map((c) => c.name), ["Control"]) &&
    eq(
      datasetColumns([col("Control:Y1", [1], { set: "Control" }), col("Control:Y2", [2], { set: "Control" })], "Control").map((c) => c.name),
      ["Control:Y1", "Control:Y2"],
    ) &&
    eq(datasetColumns([col("Control_1", [1]), col("Control_2", [2]), col("Control_X", [3])], "Control").map((c) => c.name), ["Control_1", "Control_2"]) &&
    eq(datasetColumns([col("A.B_1", [1]), col("AXB_1", [2])], "A.B").map((c) => c.name), ["A.B_1"]) &&
    eq(datasetColumns([col("A", [1])], "ZZZ"), []),
  JSON.stringify(datasetColumns([col("Control_1", [1])], "Control").map((c) => c.name)),
);
{
  const xText = col("X", [null], { cells: ["hello"], values: [], rows: [] });
  const xBlank = col("X", [null], { cells: [null], values: [], rows: [] });
  const yNum = col("Y", [5]);
  const yEmpty = col("Y", [null], { values: [], rows: [] });
  check("B10 xyProblem names a text X and an empty X differently", /holds text \(“hello”\)/.test(xyProblem([xText, yNum]) ?? "") && /is empty/.test(xyProblem([xBlank, yNum]) ?? ""));
  check(
    "B11 xyProblem requires a Y holding numbers (unnamed and named)",
    xyProblem([col("X", [1]), yEmpty]) === "No Y column holds numbers yet." &&
      xyProblem([col("X", [1]), yEmpty], "Y") === "“Y” holds no numbers yet." &&
      xyProblem([col("X", [1]), yNum]) === undefined,
  );
  check(
    "B12 xyProblem pinned-column refusals: gone, the X itself, moved",
    /source column for this fit is gone/.test(xyProblem([col("X", [1]), yNum], "Y", 9) ?? "") &&
      /is the X column, not a Y column/.test(xyProblem([col("X", [1]), yNum], "Y", 0) ?? "") &&
      /source column for this fit moved/.test(xyProblem([col("X", [1]), col("A", [1]), col("B", [2])], "B", 1) ?? ""),
    xyProblem([col("X", [1]), col("A", [1]), col("B", [2])], "B", 1) ?? "undefined",
  );
}
{
  const dsXY = readTable(td({ columns: ["Title", "X", "A", "B"], rows: [["r", "1", "10", "20"]] }));
  check("B13 setColumns follows the named order and skips missing sets", eq(setColumns(dsXY, ["B", "A", "missing"]).map((c) => c.name), ["B", "A"]));
  const dsCol = readTable(td({ columns: ["Title", "A", "B"], rows: [["r", "1", "20"]] }));
  const dsGrp = readTable(td({ columns: ["Title", "A:Y1", "A:Y2", "B:Y1", "B:Y2"], rows: [["r", "1", "2", "3", "4"]], groups: 2, replicates: 2 }));
  const dsNest = readTable(td({ columns: ["Title", "A:S1:R1", "A:S2:R1", "B:S1:R1"], rows: [["r", "1", "2", "3"]], groups: 2, subgroups: 2, replicates: 1 }));
  check(
    "B14 seriesOfDataset per table type: XY Ys, grouped groups, nested groups, plain columns",
    eq(seriesOfDataset(dsXY, "xy"), ["A", "B"]) &&
      eq(seriesOfDataset(dsGrp, "grouped"), ["A", "B"]) &&
      eq(seriesOfDataset(dsNest, "nested"), ["A", "B"]) &&
      eq(seriesOfDataset(dsCol, "column"), ["A", "B"]),
    JSON.stringify([seriesOfDataset(dsXY, "xy"), seriesOfDataset(dsGrp, "grouped"), seriesOfDataset(dsNest, "nested"), seriesOfDataset(dsCol, "column")]),
  );
}
check(
  "B15 nestedGroupsOf splits from the right (colon-bearing group names kept whole)",
  eq(
    nestedGroupsOf([col("Dose:Response — G1:S1:R1", [1]), col("Dose:Response — G1:S2:R1", [2]), col("short", [3])]).map((g) => ({
      n: g.name,
      s: g.subgroups.map((x) => x.name),
    })),
    [{ n: "Dose:Response — G1", s: ["S1", "S2"] }],
  ),
);

// ── C: table-data.ts transpose + format-switch remainders ──────────────
check(
  "C1 isIntegerText accepts signed decimal integers only (trimmed)",
  ["1", "+1", "-2", " 3 ", "01"].every((v) => isIntegerText(v)) &&
    ["1.0", "1e3", "", "  ", "1a"].every((v) => !isIntegerText(v)),
  JSON.stringify(["1", "1.0", "1e3"].map((v) => isIntegerText(v))),
);
check(
  "C2 xFormatOf defaults to numbers and reports a recorded format",
  xFormatOf(td({})) === "numbers" && xFormatOf(td({ xFormat: "date" })) === "date",
);
check(
  "C3 transposeBlock pads ragged rows with null and transposes twice to identity",
  eq(transposeBlock([["a", "b"], ["c"]]), [
    ["a", "c"],
    ["b", null],
  ]) &&
    eq(transposeBlock(transposeBlock([["a", "b"], ["c", "d"]])), [
      ["a", "b"],
      ["c", "d"],
    ]) &&
    eq(transposeBlock([]), []) &&
    eq(transposeBlock([[]]), []),
  JSON.stringify(transposeBlock([["a", "b"], ["c"]])),
);
check(
  "C4 transposeMarks swaps row and column in excluded marks and background keys",
  eq(transposeMarks({ excluded: [[1, 2]], backgrounds: { "3,4": "orange" } as never }), {
    excluded: [[2, 1]],
    backgrounds: { "4,3": "orange" },
  }),
  JSON.stringify(transposeMarks({ excluded: [[1, 2]], backgrounds: { "3,4": "orange" } as never })),
);
check(
  "C5 transposeMove keeps only column 0 and deletes every data column by index",
  eq(transposeMove(td({ columns: ["Title", "A", "B"] })), {
    permuted: [0],
    deleted: [
      { index: 1, name: "A" },
      { index: 2, name: "B" },
    ],
  }),
);
check(
  "C6 canTransposeTable caps rows/columns at 256 and refuses duplicate new titles",
  canTransposeTable({ columns: ["Title", "A"], rows: Array.from({ length: 256 }, () => [null, "1"]) } as TableData, "column") &&
    !canTransposeTable({ columns: ["Title", "A"], rows: Array.from({ length: 257 }, () => [null, "1"]) } as TableData, "column") &&
    !canTransposeTable(td({ columns: ["Title", "A", "B"], rows: [["Same", "1", "2"], ["Same", "3", "4"]] }), "column") &&
    !canTransposeTable(td({ columns: ["Row 1", "A"], rows: [[null, "1"], ["x", "2"]] }), "column") &&
    canTransposeTable(td({ columns: ["Row 1", "A"], rows: [["mine", "1"], ["x", "2"]] }), "column"),
);
check(
  "C7 canTransposeTable refuses grouped shapes and a date X, accepts plain column/XY",
  !canTransposeTable(td({}), "grouped") &&
    !canTransposeTable(td({ columns: ["Title"], rows: [["r1"]] }), "column") &&
    !canTransposeTable(td({ rows: [] }), "column") &&
    !canTransposeTable(td({ columns: ["Title", "A", "B"], groups: 1, replicates: 2 }), "column") &&
    !canTransposeTable(td({ columns: ["Title", "X", "Y"], xFormat: "date" }), "xy") &&
    canTransposeTable(td({ columns: ["Title", "X", "Y"] }), "xy"),
);
{
  const base: TableData = { columns: ["Title", "A", "B"], rows: [["r1", "1", "2"], ["r2", "3", "4"]] } as TableData;
  const flipped = transposeTable(base, "column");
  check(
    "C8 transposeTable flips titles/values and a second transpose restores them",
    eq(flipped.columns, ["Title", "r1", "r2"]) &&
      eq(flipped.rows, [
        ["A", "1", "3"],
        ["B", "2", "4"],
      ]) &&
      eq(transposeTable(flipped, "column").columns, ["Title", "A", "B"]) &&
      eq(transposeTable(flipped, "column").rows, base.rows),
    JSON.stringify([flipped.columns, flipped.rows]),
  );
  const oneCol: TableData = { columns: ["Title"], rows: [["r"]] } as TableData;
  check("C8b transposeTable refusal returns the same object", transposeTable(oneCol, "column") === oneCol);
  const marked: TableData = {
    ...base,
    excluded: ["0,1", "1,0"],
    cellBackgrounds: { "0,2": "orange", "1,0": "blue" },
  } as TableData;
  const markedFlipped = transposeTable(marked, "column");
  check(
    "C9 transposeTable remaps marks with the values and drops column-0 marks",
    eq(markedFlipped.excluded, ["0,1"]) && eq(markedFlipped.cellBackgrounds, { "1,1": "orange" }),
    JSON.stringify([markedFlipped.excluded, markedFlipped.cellBackgrounds]),
  );
}
{
  const withN = td({
    columns: ["Title", "A:Mean", "A:SD", "A:N", "B:Mean", "B:SD", "B:N"],
    rows: [["r", "1", "2", "3", "", "", ""]],
    groups: 2,
    replicates: 3,
  });
  const emptyN = td({
    columns: ["Title", "A:Mean", "A:SD", "A:N", "B:Mean", "B:SD", "B:N"],
    rows: [["r", "1", "2", "", "3", "4", ""]],
    groups: 2,
    replicates: 3,
  });
  check(
    "C10 applySummaryFormatLoses only when narrowing strands a held value",
    applySummaryFormatLoses(withN, "mean-sd") &&
      !applySummaryFormatLoses(emptyN, "mean-sd") &&
      !applySummaryFormatLoses(withN, "replicates") &&
      !applySummaryFormatLoses(withN, "mean-cv-n"),
  );
  const xyWithN = td({ columns: ["Title", "X", "A:Mean", "A:SD", "A:N"], rows: [["r", "1", "1", "2", "3"]], groups: 1, replicates: 3 });
  const xyEmptyN = td({ columns: ["Title", "X", "A:Mean", "A:SD", "A:N"], rows: [["r", "1", "1", "2", ""]], groups: 1, replicates: 3 });
  check(
    "C11 applySummaryFormatXYLoses only when narrowing strands a held Y value",
    applySummaryFormatXYLoses(xyWithN, "mean-sd") && !applySummaryFormatXYLoses(xyEmptyN, "mean-sd"),
  );
}
{
  const ef = td({ columns: ["Title", "A_SD", "B_SEM", "C"], rows: [["r", "1", "2", "3"]], errorFormat: "sd" });
  const toSem = changeErrorFormat(ef, "sem");
  const settled = td({ columns: ["Title", "A_SD"], rows: [["r", "1"]], errorFormat: "sd" });
  const collide = td({ columns: ["Title", "A_SD", "A_SEM"], rows: [["r", "1", "2"]] });
  check(
    "C12 changeErrorFormat renames suffixes, no-ops when settled, skips collisions",
    eq(toSem.columns, ["Title", "A_SEM", "B_SEM", "C"]) &&
      toSem.errorFormat === "sem" &&
      changeErrorFormat(settled, "sd") === settled &&
      eq(changeErrorFormat(collide, "sem").columns, ["Title", "A_SD", "A_SEM"]),
    JSON.stringify(toSem.columns),
  );
}
{
  const xf = td({ columns: ["Title", "X", "Y"], rows: [["r", "1", "2"]] });
  const dated = changeXFormat(xf, "date", { units: "days" });
  const back = changeXFormat(dated, "numbers");
  check(
    "C13 changeXFormat bogus refusal, date records conversion, numbers clears format keeps it",
    changeXFormat(xf, "bogus" as never) === xf &&
      dated.xFormat === "date" &&
      eq(dated.xConversion, { units: "days" }) &&
      back.xFormat === undefined &&
      eq(back.xConversion, { units: "days" }) &&
      changeXFormat(xf, "numbers") === xf &&
      changeXFormat(dated, "elapsed").xConversion?.units === "days",
    JSON.stringify([dated.xFormat, back.xFormat]),
  );
  const conv = { units: "days", startDate: "2024-01-16" } as const;
  const withConv = changeXConversion(xf, conv);
  check(
    "C14 changeXConversion copies a new conversion and no-ops on the default or held one",
    changeXConversion(xf, { units: "days" }) === xf &&
      withConv !== xf &&
      eq(withConv.xConversion, { units: "days", startDate: "2024-01-16" }) &&
      withConv.xConversion !== conv &&
      changeXConversion(withConv, conv) === withConv,
  );
}

// ── D: mcp-graphs.ts layout + floating-note remainders ─────────────────
// (update-layout had no direct plane file; floating-note update/delete
// rows here are the refusal branches checks/tracks.ts does not pin.)
{
  const job = (action: string, args: unknown) =>
    ({ job_id: "job-b24", project_id: "p1", action, args, status: "queued" }) as never;
  const layoutState = {
    nodes: {
      g1: { id: "g1", type: "graph", name: "Graph 1", parentId: null, graphOptions: {} },
      g2: { id: "g2", type: "graph", name: "Bare", parentId: null },
      t1: { id: "t1", type: "table", name: "Table 1", parentId: null },
    },
    rootOrder: ["g1", "g2", "t1"],
    childOrder: {},
    activeNodeId: "g1",
    savedLayouts: [{ id: "layout_1", name: "Journal", style: {} }],
  } as never;
  const layoutCalls: unknown[] = [];
  const layoutDeps = {
    getState: () => layoutState,
    updateLayout: (l: string, g: string) => void layoutCalls.push([l, g]),
  } as never;
  const updated = executeUpdateLayout(job("update-layout", { layout_id: "layout_1", graph_id: "g1" }), layoutDeps);
  check(
    "D1 executeUpdateLayout re-captures and reports layout/graph names",
    eq(updated.result, { project_id: "p1", layout_id: "layout_1", graph_id: "g1", layout_name: "Journal", graph_name: "Graph 1" }) &&
      eq(layoutCalls, [["layout_1", "g1"]]),
    JSON.stringify(updated.result),
  );
  throwsCheck("D2 executeUpdateLayout unknown layout refuses before dispatch", () =>
    executeUpdateLayout(job("update-layout", { layout_id: "ghost", graph_id: "g1" }), layoutDeps), /no saved layout/);
  throwsCheck("D3 executeUpdateLayout refuses a built-in layout (apply-only)", () =>
    executeUpdateLayout(job("update-layout", { layout_id: "builtin:publication", graph_id: "g1" }), layoutDeps), /built-in layout and cannot be changed/);
  throwsCheck("D4 executeUpdateLayout unknown graph refuses", () =>
    executeUpdateLayout(job("update-layout", { layout_id: "layout_1", graph_id: "ghost" }), layoutDeps), /no graph with id/);
  throwsCheck("D5 executeUpdateLayout a table id throws not-a-graph", () =>
    executeUpdateLayout(job("update-layout", { layout_id: "layout_1", graph_id: "t1" }), layoutDeps), /not a graph/);
  throwsCheck("D6 executeUpdateLayout graph without style refuses", () =>
    executeUpdateLayout(job("update-layout", { layout_id: "layout_1", graph_id: "g2" }), layoutDeps), /no style to save/);
  throwsCheck("D7 executeUpdateLayout missing graph_id and missing dep refuse", () => {
    executeUpdateLayout(job("update-layout", { layout_id: "layout_1" }), layoutDeps);
  }, /needs “graph_id”/);
  throwsCheck("D7b executeUpdateLayout unwired store action is a plain can't-do error", () =>
    executeUpdateLayout(job("update-layout", { layout_id: "layout_1", graph_id: "g1" }), { getState: () => layoutState } as never),
    /can't re-capture a layout/);
  check("D8 failed update-layout calls dispatched nothing", eq(layoutCalls, [["layout_1", "g1"]]), JSON.stringify(layoutCalls));

  const notesState = {
    nodes: {
      t1: {
        id: "t1",
        type: "table",
        name: "Data",
        parentId: null,
        floatingNotes: [
          { id: "n1", text: "one", color: "yellow", x: 10, y: 20 },
          { id: "n2", text: "two", color: "pink", x: 30, y: 40 },
        ],
      },
    },
    rootOrder: ["t1"],
    childOrder: {},
    activeNodeId: "t1",
  } as never;
  const noteCalls: unknown[] = [];
  const noteDeps = {
    getState: () => notesState,
    updateFloatingNotes: (id: string, next: unknown) => void noteCalls.push([id, next]),
  } as never;
  throwsCheck("D9 executeUpdateFloatingNote empty and null-only patches refuse", () => {
    executeUpdateFloatingNote(job("update-note", { node_id: "t1", note_id: "n1" }), noteDeps);
  }, /pass at least one of text, color, x, or y/);
  throwsCheck("D9b executeUpdateFloatingNote null fields count as absent", () =>
    executeUpdateFloatingNote(job("update-note", { node_id: "t1", note_id: "n1", text: null, x: null }), noteDeps),
    /pass at least one of text, color, x, or y/);
  throwsCheck("D10 executeUpdateFloatingNote unknown note and unknown sheet refuse", () =>
    executeUpdateFloatingNote(job("update-note", { node_id: "t1", note_id: "ghost", text: "x" }), noteDeps),
    /no floating note with id “ghost”/);
  throwsCheck("D10b executeUpdateFloatingNote unknown sheet refuses", () =>
    executeUpdateFloatingNote(job("update-note", { node_id: "ghost", note_id: "n1", text: "x" }), noteDeps),
    /no sheet with id “ghost”/);
  throwsCheck("D11 executeUpdateFloatingNote bad color and non-string text refuse", () =>
    executeUpdateFloatingNote(job("update-note", { node_id: "t1", note_id: "n1", color: "orange" }), noteDeps),
    /color must be yellow, gray, green, pink, or blue/);
  throwsCheck("D11b executeUpdateFloatingNote numeric text refuses", () =>
    executeUpdateFloatingNote(job("update-note", { node_id: "t1", note_id: "n1", text: 42 }), noteDeps),
    /“text” must be a string/);
  check("D12 refused floating-note updates dispatched nothing", noteCalls.length === 0, JSON.stringify(noteCalls));
  const partial = executeUpdateFloatingNote(job("update-note", { node_id: "t1", note_id: "n1", x: 99 }), noteDeps);
  check(
    "D13 partial floating-note update preserves other fields and siblings",
    eq(partial.result, {
      project_id: "p1",
      node_id: "t1",
      note_id: "n1",
      note: { id: "n1", text: "one", color: "yellow", x: 99, y: 20 },
    }) &&
      eq(noteCalls, [
        [
          "t1",
          [
            { id: "n1", text: "one", color: "yellow", x: 99, y: 20 },
            { id: "n2", text: "two", color: "pink", x: 30, y: 40 },
          ],
        ],
      ]),
    JSON.stringify(partial.result),
  );
  throwsCheck("D14 executeDeleteFloatingNote unknown note refuses", () =>
    executeDeleteFloatingNote(job("delete-note", { node_id: "t1", note_id: "ghost" }), noteDeps),
    /no floating note with id “ghost”/);
  const deleted = executeDeleteFloatingNote(job("delete-note", { node_id: "t1", note_id: "n1" }), noteDeps);
  check(
    "D15 deleteFloatingNote removes one of two and keeps the other",
    eq(deleted.result, { project_id: "p1", node_id: "t1", note_id: "n1", deleted: true }) &&
      eq(noteCalls[noteCalls.length - 1], ["t1", [{ id: "n2", text: "two", color: "pink", x: 30, y: 40 }]]),
    JSON.stringify(deleted.result),
  );
}

// ── E: gating.ts setPopulationPredicate remainder ──────────────────────
{
  const pop = (id: string, extra: Partial<FlowPopulationRef> = {}): FlowPopulationRef => ({
    id,
    name: id.toUpperCase(),
    parentId: null,
    ...extra,
  });
  const range: FlowPopulationPredicate = { kind: "range", param: "FSC", min: 0, max: 10 };
  const pops: FlowPopulationRef[] = [pop("p1", { predicate: range }), pop("p2", { parentId: "p1" })];
  const nextPred: FlowPopulationPredicate = { kind: "range", param: "FSC", min: 2, max: 9 };
  const replaced = setPopulationPredicate(pops, "p1", nextPred);
  check(
    "E1 setPopulationPredicate replaces in a new list, siblings identical, input unmutated",
    replaced !== pops &&
      replaced[0]?.predicate === nextPred &&
      replaced[1] === pops[1] &&
      pops[0]?.predicate === range,
    JSON.stringify(replaced[0]?.predicate),
  );
  const cleared = setPopulationPredicate(pops, "p1", undefined);
  check(
    "E2 setPopulationPredicate with undefined removes the predicate key",
    cleared[0] !== undefined && !("predicate" in cleared[0]) && cleared[1] === pops[1],
  );
  const added = setPopulationPredicate(pops, "p2", range);
  check(
    "E3 setPopulationPredicate adds a predicate to a predicate-less population",
    added[1]?.predicate === range && added[0] === pops[0],
  );
  throwsCheck("E4 setPopulationPredicate unknown id throws (set and clear)", () => {
    setPopulationPredicate(pops, "ghost", range);
  }, /Unknown population "ghost"/);
  throwsCheck("E4b setPopulationPredicate clear on unknown id throws", () => {
    setPopulationPredicate(pops, "ghost", undefined);
  }, /Unknown population "ghost"/);
}

console.log(`\nplane24/b: ${passed} passed / ${failed} failed / 0 skipped`);
if (failed > 0) {
  console.log("failures:\n" + failures.map((f) => ` - ${f}`).join("\n"));
}
process.exit(failed > 0 ? 1 : 0);
