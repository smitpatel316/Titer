/// <reference types="node" />
/* global console, process */
// Lane G (Plane 933/934): TS coverage hotspots — behaviour tests for the
// branches checks.ts does not reach, through public APIs only.
//
// PIN rows (FAIL on base a8d1a079, PASS on this head — the fix is in
// src/views/tables/table-data.ts):
//   P1 setRowGroupCount must keep EVERY band at >= 1 row (its own doc),
//      including the neighbour that absorbs the delta. Base drives the
//      neighbour to 0 (the table-view Stepper maximum allows the value).
//   P2 shiftRowGroupsForInsert on an empty band list must not throw
//      (returns undefined, the "no third factor" storage convention).
// All other rows are COVERAGE tests: they pin current correct behaviour
// on both base and head; they are not defect pins.
//
// Coverage measurement itself: see the PR body — Node's built-in
// test-coverage reporter over tsx mis-attributes lines (controlled
// probes in the lane report), so no ratchet baseline is shipped here.
//
// Run: node --import tsx tests/plane18/g.ts
import {
  addRowGroup,
  dataEdge,
  findCells,
  groupRunKeys,
  growRowGroups,
  hasCommaDecimals,
  isRangeExcluded,
  linkedPasteAfterDelete,
  linkedPasteAfterInsert,
  newTable,
  rangeCellBackground,
  regroupDropped,
  removeRowGroup,
  renestDropped,
  rowGroupTotal,
  rowLimit,
  setColumnWidth,
  setRowGroupCount,
  shiftRowGroupsForDelete,
  shiftRowGroupsForInsert,
  summaryColumns,
  writeBlock,
} from "../../src/views/tables/table-data";
import type { Range } from "../../src/views/tables/table-data";
import {
  createPopulation,
  deletePopulation,
  evaluatePredicate,
  exportGatingMl,
  importGatingMl,
  renamePopulation,
  reparentPopulation,
  setPopulationPredicate,
  validateGatingTree,
} from "../../src/flow/gating";
import type { FlowPopulationPredicate, FlowPopulationRef } from "../../src/flow/sample";
import { parseProjectFile, parseProjectScripts, parseProjectText, serializeProjectFile } from "../../src/lib/project-file";
import {
  executeApplyLayout,
  executeCreateFigure,
  executeCreateInfoSheet,
  executeDeleteLayout,
  executeFreezeGraph,
  executeListLayouts,
  executeRenameLayout,
  executeSaveLayout,
  executeUpdateInfoSheet,
  type GraphJobDeps,
  type GraphJobState,
} from "../../src/store/mcp-graphs";
import { adjacentProjectTab, makeInitialState, reducer, tabInfos, trimUndoPast, uniqueNodeId } from "../../src/store/use-project-store";
import type { ProjectNode, TableData } from "../../src/store/types";
import type { McpJob } from "../../src/native";

let failed = 0;
function ok(cond: boolean, label: string) {
  console.log(`${cond ? "ok" : "FAIL"} - ${label}`);
  if (!cond) failed += 1;
}
function throws(fn: () => unknown, re: RegExp, label: string) {
  let threw = false;
  try {
    fn();
  } catch (e) {
    threw = re.test(e instanceof Error ? e.message : String(e));
  }
  ok(threw, label);
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const range = (r0: number, r1: number, c0: number, c1: number): Range => ({ r0, r1, c0, c1 });
const bands = (...counts: number[]) => counts.map((count, i) => ({ name: `B${i}`, count }));

// ── table-data: row-group band invariants ──────────────────────────────
{
  // P1 (pin): neighbour band must keep at least 1 row.
  ok(eq(setRowGroupCount(bands(2, 2, 2), 2, 4).map((b) => b.count), [2, 1, 3]), "P1 setRowGroupCount last=4 keeps neighbour >=1 ([2,1,3])");
  ok(eq(setRowGroupCount(bands(2, 2, 2), 0, 4).map((b) => b.count), [3, 1, 2]), "P1 setRowGroupCount first=4 keeps neighbour >=1 ([3,1,2])");
  ok(eq(setRowGroupCount(bands(2, 2, 2), 1, 4).map((b) => b.count), [2, 3, 1]), "P1 setRowGroupCount mid=4 keeps neighbour >=1 ([2,3,1])");
  // Coverage: ordinary moves still transfer exactly, totals preserved,
  // single band clamps to the row total, inputs are not mutated.
  const src = bands(2, 2, 2);
  const moved = setRowGroupCount(src, 0, 3);
  ok(eq(moved.map((b) => b.count), [3, 1, 2]) && rowGroupTotal(moved) === 6, "coverage setRowGroupCount +1 transfers from next band, total preserved");
  ok(eq(src.map((b) => b.count), [2, 2, 2]), "coverage setRowGroupCount does not mutate its input");
  ok(eq(setRowGroupCount(bands(5), 0, 99).map((b) => b.count), [5]), "coverage setRowGroupCount single band clamps to total");
  ok(eq(setRowGroupCount(bands(2, 2), 1, 0).map((b) => b.count), [3, 1]), "coverage setRowGroupCount below 1 clamps to 1, neighbour grows");

  // P2 (pin): empty band list must not throw.
  let p2: unknown;
  let p2Threw = false;
  try {
    p2 = shiftRowGroupsForInsert([], 0, 1);
  } catch {
    p2Threw = true;
  }
  ok(!p2Threw && p2 === undefined, "P2 shiftRowGroupsForInsert([]) returns undefined, no throw");

  // Coverage: insert-shift band choice (band holding `at`; past the end
  // grows the last band), delete-shift drops emptied bands and returns
  // undefined when none survive, grow only touches the last band.
  ok(eq(shiftRowGroupsForInsert(bands(2, 2), 0, 1)?.map((b) => b.count), [3, 2]), "coverage shiftInsert at 0 grows first band");
  ok(eq(shiftRowGroupsForInsert(bands(2, 2), 2, 1)?.map((b) => b.count), [2, 3]), "coverage shiftInsert at band boundary grows the band starting there");
  ok(eq(shiftRowGroupsForInsert(bands(2, 2), 99, 1)?.map((b) => b.count), [2, 3]), "coverage shiftInsert past end grows last band");
  ok(shiftRowGroupsForInsert(undefined, 0, 1) === undefined, "coverage shiftInsert undefined stays undefined");
  ok(eq(shiftRowGroupsForDelete(bands(2, 2, 2), 1, 2)?.map((b) => b.count), [1, 1, 2]), "coverage shiftDelete spanning bands shrinks overlapped bands");
  ok(eq(shiftRowGroupsForDelete(bands(2, 2, 2), 0, 2)?.map((b) => b.count), [2, 2]), "coverage shiftDelete drops a fully deleted band");
  ok(shiftRowGroupsForDelete(bands(2, 2), 0, 4) === undefined, "coverage shiftDelete deleting every row returns undefined");
  ok(eq(growRowGroups(bands(2, 2), 3).map((b) => b.count), [2, 5]), "coverage growRowGroups grows only the last band");
  ok(rowGroupTotal(bands(1, 2, 3)) === 6 && rowGroupTotal([]) === 0, "coverage rowGroupTotal sums bands, empty is 0");
  ok(eq(addRowGroup(bands(1, 1)).map((b) => b.count), [1, 1]), "coverage addRowGroup with no band >1 is unchanged");
  ok(eq(removeRowGroup(bands(5), 0), []), "coverage removeRowGroup last band returns [] (no third factor)");
  ok(eq(removeRowGroup(bands(2, 3, 4), 0).map((b) => [b.name, b.count]), [["B1", 5], ["B2", 4]]), "coverage removeRowGroup first band gives rows to the next band");
}

// ── table-data: navigation, search, linked paste, misc pure helpers ────
{
  const t: TableData = {
    columns: ["Title", "A", "B", "C", "D"],
    rows: [
      [null, "a", "b", null, "c"],
      [null, "d", null, null, "e"],
    ],
  };
  // dataEdge (⌘+arrow): along filled cells to the last before a gap,
  // across a gap to the next filled cell, never past the stored grid.
  ok(eq(dataEdge(t, 0, 1, 0, 1), { r: 0, c: 2 }), "coverage dataEdge along data stops before the gap");
  ok(eq(dataEdge(t, 0, 3, 0, 1), { r: 0, c: 4 }), "coverage dataEdge from a gap crosses to the next filled cell");
  ok(eq(dataEdge(t, 0, 2, 0, 1), { r: 0, c: 4 }), "coverage dataEdge filled-then-gap lands on the next filled cell");
  ok(eq(dataEdge(t, 0, 4, 0, 1), { r: 0, c: 4 }), "coverage dataEdge at the right edge stays put");
  ok(eq(dataEdge(t, 1, 1, -1, 0), { r: 0, c: 1 }), "coverage dataEdge upward along the column");
  ok(eq(dataEdge(t, 0, 0, -1, 0), { r: 0, c: 0 }), "coverage dataEdge past the top stays put");

  // findCells: case-insensitive substring over stored cells, row-major.
  // (The grid guards an empty query; the function itself matches every
  // filled cell for "" — pinned here as current behaviour.)
  const fc: TableData = { columns: ["Title", "A"], rows: [["Alpha", null], ["beta", "ALPHABET"]] };
  ok(eq(findCells(fc, "alpha").matches, [{ r: 0, c: 0 }, { r: 1, c: 1 }]), "coverage findCells case-insensitive, row-major order");
  ok(eq(findCells(fc, "zzz").matches, []), "coverage findCells no match is empty");
  ok(findCells(fc, "").matches.length === 3, "coverage findCells empty query matches every filled cell (grid guards this)");

  // linkedPasteAfterInsert / Delete: boundary at the anchor itself.
  const link = { sourcePath: "/tmp/s.csv", sourceName: "s", kind: "csv" as const, row: 5, col: 3, rows: 2, cols: 2, autoUpdate: true };
  ok(linkedPasteAfterInsert(link, "row", 5, 2)?.row === 7, "coverage linkedPaste insert AT the anchor row pushes it down");
  ok(linkedPasteAfterInsert(link, "row", 6, 2) === link, "coverage linkedPaste insert below the anchor leaves the same link object");
  ok(linkedPasteAfterInsert(link, "col", 3, 1)?.col === 4, "coverage linkedPaste insert at the anchor col pushes it right");
  ok(linkedPasteAfterDelete(link, "row", 5, 1) === undefined, "coverage linkedPaste delete OF the anchor row drops the link");
  ok(linkedPasteAfterDelete(link, "row", 4, 2) === undefined, "coverage linkedPaste delete spanning the anchor drops the link");
  ok(linkedPasteAfterDelete(link, "row", 0, 2)?.row === 3, "coverage linkedPaste delete above the anchor pulls it up");
  ok(linkedPasteAfterDelete(link, "col", 4, 2) === link, "coverage linkedPaste delete past the anchor leaves the same link object");

  // isRangeExcluded / rangeCellBackground over empty, uniform, mixed.
  const ex: TableData = { ...t, excluded: ["0,1", "0,2"] };
  ok(isRangeExcluded(ex, range(0, 0, 1, 2)), "coverage isRangeExcluded true when every valued cell is excluded");
  ok(!isRangeExcluded(ex, range(0, 1, 1, 2)), "coverage isRangeExcluded false when a valued cell is included");
  ok(!isRangeExcluded(t, range(0, 0, 3, 3)), "coverage isRangeExcluded false for a range holding no values");
  ok(rangeCellBackground(t, range(0, 1, 1, 4)) === null, "coverage rangeCellBackground uniform no-colour is null");
  const bg: TableData = { ...t, cellBackgrounds: { "0,1": "red", "0,2": "red" } };
  ok(rangeCellBackground(bg, range(0, 0, 1, 2)) === "red", "coverage rangeCellBackground uniform colour returns it");
  ok(rangeCellBackground(bg, range(0, 0, 1, 4)) === "mixed", "coverage rangeCellBackground colour + none is mixed");
  ok(rangeCellBackground(bg, range(0, 99, 1, 99)) === "mixed", "coverage rangeCellBackground clamps an oversized range to the grid");
  ok(rangeCellBackground(t, range(5, 9, 1, 2)) === null, "coverage rangeCellBackground out-of-grid range is null");

  // summaryColumns / rowLimit / groupRunKeys / setColumnWidth.
  ok(eq(summaryColumns("sd"), ["Mean", "SD", "N"]), "coverage summaryColumns sd");
  ok(eq(summaryColumns("sem"), ["Mean", "SEM", "N"]), "coverage summaryColumns sem");
  ok(rowLimit(t, "column") === Infinity, "coverage rowLimit plain column table is unbounded");
  ok(rowLimit({ ...t, summary: "sem" }, "column") === 1, "coverage rowLimit summary column table is one row");
  ok(eq(groupRunKeys(["Title", "A", "A", "B", "A"], 1), ["A", "A", "B", "A"]), "coverage groupRunKeys is run-aware: a repeated sub-column opens a new run");
  const w1 = setColumnWidth(t, 2, 123.6);
  ok(w1.widths?.["B"] === 124 && t.widths === undefined, "coverage setColumnWidth rounds, stores by name, input untouched");
  const w2 = setColumnWidth(w1, 2, undefined);
  ok(w2.widths === undefined, "coverage setColumnWidth clearing the last width drops widths");
  const w3 = setColumnWidth({ ...w1, widths: { ...w1.widths, A: 50 } }, 2, undefined);
  ok(eq(w3.widths, { A: 50 }), "coverage setColumnWidth clearing one width keeps the others");

  // hasCommaDecimals: decimal comma yes, thousands grouping no (the
  // seq-728 guard in decimal-format.ts).
  const comma = (cell: string): TableData => ({ columns: ["Title", "A"], rows: [["r", cell]] });
  ok(hasCommaDecimals(comma("1,5")) === true, "coverage hasCommaDecimals detects a decimal comma");
  ok(hasCommaDecimals(comma("1,234")) === false, "coverage hasCommaDecimals does not flag thousands grouping");
  ok(hasCommaDecimals(comma("plain")) === false, "coverage hasCommaDecimals plain text is false");

  // regroupDropped / renestDropped: only valued columns that do not survive.
  const grouped = newTable("grouped", 1);
  ok(Array.isArray(regroupDropped(grouped, 1, 1)), "coverage regroupDropped returns a list for a grouped table");
  const nested = newTable("nested", 1);
  ok(Array.isArray(renestDropped(nested, 1, 1, 1)), "coverage renestDropped returns a list for a nested table");
  void writeBlock;
}

// ── flow/gating: predicate evaluation edges + tree edits ────────────────
{
  const cols = [new Float32Array([5, 15, NaN, 10]), new Float32Array([5, 5, 5, 15])];
  const names = ["FSC", "SSC"];
  const rangePred: FlowPopulationPredicate = { kind: "range", param: "FSC", min: 10, max: 15 };
  ok(evaluatePredicate(rangePred, cols, names, 0) === false, "coverage evaluatePredicate range below min is false");
  ok(evaluatePredicate(rangePred, cols, names, 1) === false, "coverage evaluatePredicate range at max is false (max exclusive)");
  ok(evaluatePredicate(rangePred, cols, names, 2) === false, "coverage evaluatePredicate range over NaN is false");
  ok(evaluatePredicate(rangePred, cols, names, 3) === true, "coverage evaluatePredicate range at min inside is true (min inclusive)");
  const rect: FlowPopulationPredicate = { kind: "rect", xParam: "FSC", yParam: "SSC", xMin: 0, xMax: 10, yMin: 0, yMax: 10 };
  ok(evaluatePredicate(rect, cols, names, 0) === true && evaluatePredicate(rect, cols, names, 1) === false, "coverage evaluatePredicate rect inside/outside");
  ok(evaluatePredicate(rect, cols, names, 2) === false, "coverage evaluatePredicate rect with NaN x is false");
  const quad = (q: string): never => ({ kind: "quadrant", xParam: "FSC", yParam: "SSC", xThreshold: 10, yThreshold: 10, quadrant: q }) as never;
  // Event 3: x=10 (>=10 right), y=15 (>=10 top) -> Q1; event 0: left+bottom -> Q3.
  ok(evaluatePredicate(quad("Q1"), cols, names, 3) === true, "coverage quadrant Q1 includes right-top (thresholds inclusive)");
  ok(evaluatePredicate(quad("Q3"), cols, names, 0) === true, "coverage quadrant Q3 includes left-bottom");
  ok(evaluatePredicate(quad("Q2"), cols, names, 0) === false, "coverage quadrant Q2 excludes left-bottom");
  const ellipse: FlowPopulationPredicate = { kind: "ellipse", xParam: "FSC", yParam: "SSC", cx: 10, cy: 10, rx: 5, ry: 5 };
  ok(evaluatePredicate(ellipse, cols, names, 3) === true, "coverage evaluatePredicate ellipse centre-edge point (0,5) on boundary is inside");
  ok(evaluatePredicate(ellipse, cols, names, 1) === false, "coverage evaluatePredicate ellipse far point is outside");
  const ellipseRot: FlowPopulationPredicate = ellipse.kind === "ellipse" ? { ...ellipse, rx: 10, ry: 2, rotation: 90 } : ellipse;
  ok(evaluatePredicate(ellipseRot, cols, names, 3) === true, "coverage evaluatePredicate rotated ellipse: point along rotated major axis inside");
  throws(() => evaluatePredicate({ kind: "range", param: "NOPE" } as never, cols, names, 0), /unknown parameter/, "coverage evaluatePredicate unknown parameter throws");
  throws(() => evaluatePredicate({ kind: "boolean", op: "and", populationIds: ["a", "b"] } as never, cols, names, 0), /boolean predicate is evaluated over populations/, "coverage evaluatePredicate boolean throws (populations, not events)");

  const pop = (id: string, extra: Partial<FlowPopulationRef> = {}): FlowPopulationRef => ({ id, name: id.toUpperCase(), parentId: null, ...extra });
  const tree = [pop("root"), pop("a", { parentId: "root", predicate: { kind: "range", param: "FSC", max: 10 } })];
  // setPopulationPredicate (unreached by checks.ts): replace, clear, unknown id.
  const replaced = setPopulationPredicate(tree, "a", { kind: "rect", xParam: "FSC", yParam: "SSC", xMin: 0, xMax: 1, yMin: 0, yMax: 1 });
  ok(replaced[1]?.predicate?.kind === "rect" && tree[1]?.predicate?.kind === "range", "coverage setPopulationPredicate replaces without mutating the input tree");
  const cleared = setPopulationPredicate(tree, "a", undefined);
  ok(cleared[1] !== undefined && !("predicate" in cleared[1]) && cleared.length === 2, "coverage setPopulationPredicate undefined removes the predicate key");
  throws(() => setPopulationPredicate(tree, "ghost", undefined), /Unknown population "ghost"/, "coverage setPopulationPredicate unknown id throws (tree untouched)");
  // rename / reparent / delete error edges not in checks.ts rows.
  throws(() => renamePopulation(tree, "a", ""), /must not be empty/, "coverage renamePopulation empty name throws");
  throws(() => reparentPopulation(tree, "root", "a"), /cycle/, "coverage reparentPopulation into own subtree throws cycle");
  throws(() => reparentPopulation(tree, "a", "a"), /cycle/, "coverage reparentPopulation under itself throws cycle");
  ok(eq(deletePopulation(tree, "root"), []), "coverage deletePopulation of the root deletes the subtree with it");
  throws(() => deletePopulation(tree, "ghost"), /Unknown population/, "coverage deletePopulation unknown id throws");
  ok(eq(createPopulation(tree, pop("b", { parentId: "a" })).map((p) => p.id), ["root", "a", "b"]), "coverage createPopulation appends under a known parent");
  // validateGatingTree: boolean self-reference is a cycle; duplicate ids.
  throws(() => validateGatingTree([pop("x", { predicate: { kind: "boolean", op: "not", populationIds: ["x"] } })]), /cycle/, "coverage validateGatingTree boolean self-reference is a cycle");
  throws(() => validateGatingTree([pop("x"), pop("x")]), /Duplicate population id/, "coverage validateGatingTree duplicate ids throw");

  // Gating-ML edges: empty tree export/import round-trip, mismatched XML,
  // predicate-less-only import via the titer:tree extension.
  const emptyXml = exportGatingMl({ gating: { populations: [] } } as never);
  ok(eq(importGatingMl(emptyXml).populations, []), "coverage Gating-ML empty tree round-trips to no populations");
  throws(() => importGatingMl("<gating:Gating-ML><gating:RangeGate></gating:Gating-ML>"), /Mismatched closing tag/, "coverage importGatingMl mismatched closing tag throws");
  throws(() => importGatingMl("not xml at all"), /Unexpected text outside the Gating-ML root/, "coverage importGatingMl bare text throws");
  const treeOnly =
    `<gating:Gating-ML xmlns:gating="http://www.isac-net.org/std/Gating-ML/v2.0/gating">` +
    `<titer:tree xmlns:titer="https://titer.example/flow">` +
    `<titer:population titer:id="root" titer:name="All Events" titer:parentId=""/></titer:tree></gating:Gating-ML>`;
  const treeOnlyBack = importGatingMl(treeOnly);
  ok(eq(treeOnlyBack.populations.map((p) => [p.id, p.name, p.parentId]), [["root", "All Events", null]]), "coverage importGatingMl titer:tree-only document restores the predicate-less root");
}

// ── project-file: scripts block + envelope edges ────────────────────────
{
  ok(eq(parseProjectScripts(undefined), { scripts: [], droppedScripts: 0 }), "coverage parseProjectScripts undefined is empty, none dropped");
  ok(eq(parseProjectScripts("nope"), { scripts: [], droppedScripts: 1 }), "coverage parseProjectScripts non-array counts as one dropped");
  ok(eq(parseProjectScripts(null), { scripts: [], droppedScripts: 1 }), "coverage parseProjectScripts null counts as one dropped");
  const parsed = parseProjectScripts([
    { id: "s1", name: "One", text: "1+1", runOnOpen: true },
    { id: "s2", name: "Two", text: "2+2", runOnOpen: "yes" },
    { id: "s1", name: "Dupe", text: "3+3" },
    { id: "", name: "NoId", text: "x" },
    { id: "s3", name: "NoText" },
    "junk",
    { id: "s4", text: "no name" },
  ]);
  ok(parsed.scripts.length === 2 && parsed.droppedScripts === 5, `coverage parseProjectScripts keeps valid, drops dupe/empty-id/no-text/junk/no-name (kept ${parsed.scripts.length}, dropped ${parsed.droppedScripts})`);
  ok(parsed.scripts[0]?.runOnOpen === true && parsed.scripts[1]?.runOnOpen === false, "coverage parseProjectScripts runOnOpen only literal true survives");

  ok("error" in parseProjectFile(null), "coverage parseProjectFile null is an error result, not a throw");
  ok("error" in parseProjectFile(42), "coverage parseProjectFile number is an error result");
  ok("error" in parseProjectFile({ app: "someone-else", project: { nodes: {} } }), "coverage parseProjectFile foreign app is refused");
  const emptyNoAllow = parseProjectFile({ app: "titer", project: { nodes: {} } });
  ok("error" in emptyNoAllow && /no readable data tables/.test(emptyNoAllow.error), "coverage parseProjectFile empty without allowEmpty errors (merge semantics)");
  const blank = parseProjectFile({ app: "TITER", project: { nodes: {} } }, { allowEmpty: true });
  ok(!("error" in blank) && Object.values(blank.project.nodes).some((n) => n.type === "table"), "coverage parseProjectFile empty with allowEmpty seeds Table 1 (app case-insensitive)");
  if (!("error" in blank)) {
    const text = serializeProjectFile(blank.project);
    const again = parseProjectText(text);
    ok(!("error" in again) && Object.keys(again.project.nodes).length === Object.keys(blank.project.nodes).length, "coverage serialize -> parseProjectText round-trips the blank project");
  }
  // Invalid JSON returns a loud {error} (never a silent empty project) —
  // pinned so a future silent-swallow change is a conscious decision.
  const damaged = parseProjectText("{not json");
  ok("error" in damaged && /damaged|valid Titer project/.test(damaged.error), "coverage parseProjectText invalid JSON returns a loud error");
  if (!("error" in blank)) {
    const withProto = parseProjectFile({
      app: "titer",
      project: { nodes: { ...blank.project.nodes, ["__proto__"]: { type: "table", name: "Evil", tableType: "column", data: { columns: ["Title"], rows: [] } } } },
    });
    ok(!("error" in withProto) && !Object.hasOwn(withProto.project.nodes, "__proto__"), "coverage parseProjectFile __proto__ node id is skipped beside a valid node, prototype unpolluted");
  }
  ok(({} as Record<string, unknown>).polluted === undefined, "coverage __proto__ skip left Object.prototype clean");
}

// ── mcp-graphs: layout / freeze / info-sheet / figure executors ─────────
{
  const job = (action: string, args: unknown): McpJob => ({ job_id: "job-g", project_id: "p1", action, args, status: "queued" });
  const tableNode = { id: "t1", type: "table", name: "Table 1", parentId: null, tableType: "column", data: newTable("column", 1) } as unknown as ProjectNode;
  const graphNode = { id: "g1", type: "graph", name: "Graph 1", parentId: "t1", graphOptions: {} } as unknown as ProjectNode;
  const bareGraph = { id: "g2", type: "graph", name: "Bare Graph", parentId: null } as unknown as ProjectNode;
  const infoNode = { id: "i1", type: "info", name: "Info Sheet", parentId: null, info: { constants: [], notes: "keep me", linkedTableId: null } } as unknown as ProjectNode;
  const figNode = { id: "f1", type: "figure", name: "Figure 1", parentId: null, panels: [{ graphId: "g1" }] } as unknown as ProjectNode;
  const baseState = (): GraphJobState => ({
    nodes: { t1: tableNode, g1: graphNode, g2: bareGraph, i1: infoNode, f1: figNode },
    rootOrder: ["t1", "i1", "f1"],
    childOrder: { t1: ["g1"] },
    activeNodeId: "g1",
    savedLayouts: [{ id: "layout_1", name: "Journal", style: {} as never }],
  });
  const calls: string[] = [];
  const fullDeps = (state: GraphJobState): GraphJobDeps => ({
    getState: () => state,
    saveLayout: () => { calls.push("saveLayout"); return "layout_new"; },
    applyLayout: () => { calls.push("applyLayout"); },
    renameLayout: () => { calls.push("renameLayout"); },
    updateLayout: () => { calls.push("updateLayout"); },
    deleteLayout: () => { calls.push("deleteLayout"); },
    setGraphFrozen: () => { calls.push("setGraphFrozen"); },
    createInfoSheet: () => { calls.push("createInfoSheet"); return "i_new"; },
    updateInfoSheet: () => { calls.push("updateInfoSheet"); },
    createFigure: () => { calls.push("createFigure"); return "f_new"; },
    updateFigure: () => { calls.push("updateFigure"); },
  });

  ok(eq(executeListLayouts(job("list-layouts", {}), fullDeps(baseState())).result.layouts, [{ id: "layout_1", name: "Journal", style: {} }]), "coverage executeListLayouts lists saved layouts");
  const noLayouts = baseState();
  delete noLayouts.savedLayouts;
  ok(eq(executeListLayouts(job("list-layouts", {}), fullDeps(noLayouts)).result.layouts, []), "coverage executeListLayouts with no savedLayouts field is an empty list");

  const saved = executeSaveLayout(job("save-layout", { graph_id: "g1", name: "Journal" }), fullDeps(baseState()));
  ok(saved.result.name === "Journal (2)" && saved.result.layout_id === "layout_new", "coverage executeSaveLayout duplicate name reports the uniquified stored name");
  throws(() => executeSaveLayout(job("save-layout", { graph_id: "ghost", name: "X" }), fullDeps(baseState())), /no graph with id/, "coverage executeSaveLayout unknown graph throws");
  throws(() => executeSaveLayout(job("save-layout", { graph_id: "t1", name: "X" }), fullDeps(baseState())), /not a graph/, "coverage executeSaveLayout a table id throws not-a-graph");
  throws(() => executeSaveLayout(job("save-layout", { graph_id: "g2", name: "X" }), fullDeps(baseState())), /no style to save/, "coverage executeSaveLayout graph without options throws");
  throws(() => executeSaveLayout(job("save-layout", { graph_id: "g1", name: "X" }), { getState: baseState }), /can't save a layout \(no store action wired/, "coverage executeSaveLayout missing dep is a plain can't-do error");
  throws(() => executeSaveLayout(job("save-layout", { graph_id: "g1" }), fullDeps(baseState())), /needs “name”/, "coverage executeSaveLayout missing name throws");

  throws(() => executeRenameLayout(job("rename-layout", { layout_id: "layout_1", name: "   " }), fullDeps(baseState())), /must not be blank/, "coverage executeRenameLayout blank name throws");
  throws(() => executeRenameLayout(job("rename-layout", { layout_id: "ghost", name: "New" }), fullDeps(baseState())), /no saved layout/, "coverage executeRenameLayout unknown layout throws");
  const renamed = executeRenameLayout(job("rename-layout", { layout_id: "layout_1", name: "  Fresh  " }), fullDeps(baseState()));
  ok(renamed.result.name === "Fresh" && renamed.result.previous_name === "Journal", "coverage executeRenameLayout trims and reports previous name");

  throws(() => executeDeleteLayout(job("delete-layout", { layout_id: "ghost" }), fullDeps(baseState())), /no saved layout/, "coverage executeDeleteLayout unknown layout throws");
  ok(executeDeleteLayout(job("delete-layout", { layout_id: "layout_1" }), fullDeps(baseState())).result.deleted === true, "coverage executeDeleteLayout reports deleted");
  throws(() => executeApplyLayout(job("apply-layout", { layout_id: "ghost", graph_id: " also-ghost" }), fullDeps(baseState())), /no saved layout/, "coverage executeApplyLayout unknown layout throws before the graph check");

  throws(() => executeFreezeGraph(job("freeze-graph", { graph_id: "g1", frozen: "yes" }), fullDeps(baseState())), /must be true or false/, "coverage executeFreezeGraph non-boolean frozen throws");
  throws(() => executeFreezeGraph(job("freeze-graph", { graph_id: "g2", frozen: true }), fullDeps(baseState())), /no data table to freeze from/, "coverage executeFreezeGraph freezing a graph with no parent data throws");
  const unfrozen = executeFreezeGraph(job("freeze-graph", { graph_id: "g2", frozen: false }), fullDeps(baseState()));
  ok(unfrozen.result.frozen === false, "coverage executeFreezeGraph unfreezing needs no parent data");

  throws(() => executeCreateInfoSheet(job("create-info", { linked_table_id: "ghost" }), fullDeps(baseState())), /no table with id/, "coverage executeCreateInfoSheet unknown linked table throws");
  throws(() => executeCreateInfoSheet(job("create-info", { linked_table_id: "g1" }), fullDeps(baseState())), /not a table/, "coverage executeCreateInfoSheet linking a graph throws");
  ok(executeCreateInfoSheet(job("create-info", {}), fullDeps(baseState())).result.info_sheet_id === "i_new", "coverage executeCreateInfoSheet unlinked creates a sheet");

  throws(() => executeUpdateInfoSheet(job("update-info", { info_sheet_id: "i1", info: { bogus: 1 } }), fullDeps(baseState())), /unknown info field/, "coverage executeUpdateInfoSheet unknown field throws");
  throws(() => executeUpdateInfoSheet(job("update-info", { info_sheet_id: "i1", info: { constants: [{ name: "a", value: "1" }, { name: "a", value: "2" }] } }), fullDeps(baseState())), /two constants are named/, "coverage executeUpdateInfoSheet duplicate constant name throws");
  let mergedInfo: unknown;
  const mergeDeps: GraphJobDeps = { getState: baseState, updateInfoSheet: (_id, info) => { mergedInfo = info; } };
  executeUpdateInfoSheet(job("update-info", { info_sheet_id: "i1", info: { constants: [{ name: "n", value: 0.5 }] } }), mergeDeps);
  ok(eq(mergedInfo, { constants: [{ id: (mergedInfo as { constants: { id: string }[] }).constants[0]?.id, name: "n", value: "0.5" }], notes: "keep me", linkedTableId: null }), "coverage executeUpdateInfoSheet numeric value stored as text, untouched fields merged over");
  ok(typeof (mergedInfo as { constants: { id: unknown }[] }).constants[0]?.id === "string", "coverage executeUpdateInfoSheet mints a constant id when absent");

  throws(() => executeCreateFigure(job("create-figure", { graph_ids: ["g1", "g1"] }), fullDeps(baseState())), /listed twice/, "coverage executeCreateFigure duplicate graph id throws");
  throws(() => executeCreateFigure(job("create-figure", { graph_ids: ["ghost"] }), fullDeps(baseState())), /no graph with id/, "coverage executeCreateFigure unknown graph id throws");
  throws(() => executeCreateFigure(job("create-figure", { graph_ids: "g1" }), fullDeps(baseState())), /must be a list of graph ids/, "coverage executeCreateFigure non-list graph_ids throws");
  void calls;
}

// ── use-project-store: tabs helpers, initial state, layout reducer ──────
{
  ok(adjacentProjectTab([], "next") === undefined, "coverage adjacentProjectTab with no tabs is undefined");
  ok(adjacentProjectTab([{ id: "a", active: false }], "previous") === undefined, "coverage adjacentProjectTab with no active tab is undefined");
  const tabs = [{ id: "a", active: false }, { id: "b", active: true }, { id: "c", active: false }];
  ok(adjacentProjectTab(tabs, "next") === "c" && adjacentProjectTab(tabs, "previous") === "a", "coverage adjacentProjectTab next/previous neighbours");
  ok(adjacentProjectTab([{ id: "c", active: true }, { id: "a", active: false }], "next") === "a", "coverage adjacentProjectTab wraps past the end");
  ok(adjacentProjectTab([{ id: "a", active: false }, { id: "b", active: true }], "next") === "a", "coverage adjacentProjectTab wraps from last to first");

  const s0 = makeInitialState();
  const initialNodes = Object.values(s0.nodes);
  ok(initialNodes.length === 1 && initialNodes[0]?.type === "table" && s0.activeNodeId === initialNodes[0]?.id && s0.rootOrder.length === 1, "coverage makeInitialState seeds one active table");
  ok(s0.isDirty === false && s0.past.length === 0 && s0.future.length === 0 && s0.filePath === null, "coverage makeInitialState starts clean with empty history");

  // tabInfos duplicate titles are numbered in tab order.
  const tabState = (filePath: string | null, projectName?: string) => ({ ...makeInitialState(), filePath, projectName }) as never;
  const infos = tabInfos({ tabs: { a: tabState("/x/Data.hlx"), b: tabState("/y/Data.hlx"), c: tabState(null) }, order: ["a", "b", "c"], activeId: "b" });
  ok(eq(infos.map((t) => t.title), ["Data", "Data (2)", "Untitled"]) && infos[1]?.active === true, "coverage tabInfos numbers duplicate titles and flag the active tab");

  ok(uniqueNodeId("fcs", {}) === "fcs", "coverage uniqueNodeId unused base returns base");
  ok(uniqueNodeId("fcs", { fcs: {} as never, "fcs-2": {} as never }) === "fcs-3", "coverage uniqueNodeId skips taken suffixes");

  // trimUndoPast boundary: retained exactly at budget is kept whole;
  // a single-step past is returned by identity.
  const version = (rows: number, cols: number): TableData => ({ columns: Array(cols).fill("Y"), rows: Array.from({ length: rows }, () => Array(cols).fill(null)) });
  const stepOf = (data: TableData) => ({ label: "edit", content: { nodes: { t: { id: "t", type: "table", name: "T", parentId: null, data } } } }) as never;
  const past = [stepOf(version(10, 10)), stepOf(version(10, 10)), stepOf(version(10, 10))];
  const live = stepOf(version(1, 1)) as unknown as { content: never };
  const atBudget = trimUndoPast(past, [], live.content, 300);
  ok(atBudget === past, "coverage trimUndoPast at exactly the retained budget (3x100 cells) returns past unchanged (identity)");
  ok(eq(trimUndoPast(past, [], live.content, 200).length, 2), "coverage trimUndoPast one cell-block over budget drops only the oldest step");
  const onePast = [past[0]] as never[];
  ok(trimUndoPast(onePast, [], live.content, 0) === onePast, "coverage trimUndoPast single step always stays, even over budget");

  // Reducer saveLayout: duplicate layout id is a no-op (same state).
  const withGraph = makeInitialState();
  const gid = "graph_1";
  withGraph.nodes[gid] = { id: gid, type: "graph", name: "G", parentId: initialNodes[0]!.id, graphOptions: {} as never };
  const saved1 = reducer(withGraph, { type: "saveLayout", id: "layout_1", name: "Journal", graphId: gid });
  ok(saved1.savedLayouts?.length === 1 && saved1.savedLayouts[0]?.name === "Journal", "coverage reducer saveLayout stores the captured layout");
  const savedDup = reducer(saved1, { type: "saveLayout", id: "layout_1", name: "Journal", graphId: gid });
  ok(savedDup === saved1, "coverage reducer saveLayout duplicate id returns the same state");
  const saved2 = reducer(saved1, { type: "saveLayout", id: "layout_2", name: "Journal", graphId: gid });
  ok(saved2.savedLayouts?.length === 2 && saved2.savedLayouts[1]?.name === "Journal (2)", "coverage reducer saveLayout uniquifies the stored name");
  const renamedLayout = reducer(saved1, { type: "renameLayout", layoutId: "layout_1", name: "  Renamed  " });
  ok(renamedLayout.savedLayouts?.[0]?.name === "Renamed", "coverage reducer renameLayout trims the name");
  ok(reducer(saved1, { type: "renameLayout", layoutId: "layout_1", name: "Journal" }) === saved1, "coverage reducer renameLayout to the same name is a no-op");
  const deletedLayout = reducer(saved1, { type: "deleteLayout", layoutId: "layout_1" });
  ok(deletedLayout.savedLayouts === undefined, "coverage reducer deleteLayout of the last layout drops savedLayouts");
}

console.log(failed ? `\nplane18/g: FAIL (${failed})` : "\nplane18/g: PASS");
process.exitCode = failed ? 1 : 0;
