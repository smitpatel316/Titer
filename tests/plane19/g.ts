/// <reference types="node" />
/* global console, process */
// Lane G (Plane 933/934, Round 19): TS coverage hotspots on the 2.6.4
// base (origin/main 83f3fc1e) — behaviour tests for branches the existing
// suites do not reach, through public APIs only. Extends the still-open
// Round-18 Lane G PR #293 (tests/plane18/g.ts on the stale 2.0.40 base):
// every row below is NEW against that file (its findCells rows predate the
// {matches, truncated} shape findCells has on this base).
//
// TRANSPLANT NOTE (Round 20 Lane R): this file is transplanted verbatim
// from origin/plane19/coverage-ratchets (#304) onto a5307ccc (2.6.5),
// header only. The src fix it originally pinned (setRowGroupCount
// neighbour cap + shiftRowGroupsForInsert empty-list guard in
// src/views/tables/table-data.ts) already landed on main via 2.6.5
// (#304-original hunks, staging/2.6.5 merge) and #293 was deduped in
// Round 19. Every row below therefore passes on BOTH base a5307ccc and
// this head — these are coverage rows preserved for their behaviour
// coverage, not FAIL-base defect pins (verified by Lane R R20 pin runs
// on head + detached base, both full-pass; see the transplant PR).
//
// Coverage measurement itself lives in scripts/coverage-report.mjs on
// main (Chromium JS coverage from the headless E2E suite, innermost-range,
// sourcemap-mapped; baseline tests/coverage-baseline.json). These tsx
// behaviour tests do not move that E2E figure; they cover the named
// hotspots' logic branches directly. Node's built-in test-coverage
// reporter over tsx mis-attributes lines (Round-18 evidence), so no
// floor is taken from it.
//
// Run: node --import tsx tests/plane19/g.ts
import {
  addRowGroup,
  convertCommaDecimals,
  dataEdge,
  defaultRowGroups,
  findCells,
  findNextCell,
  growRowGroups,
  newGroupedTable,
  newNestedTable,
  regroupDropped,
  removeRowGroup,
  renestDropped,
  setRowGroupCount,
  setRowGroupName,
  shiftRowGroupsForDelete,
  shiftRowGroupsForInsert,
  summaryColumns,
} from "../../src/views/tables/table-data";
import {
  createPopulation,
  deletePopulation,
  evaluatePredicate,
  exportGatingMl,
  importGatingMl,
  renamePopulation,
  reparentPopulation,
  validateGatingTree,
} from "../../src/flow/gating";
import type { FlowPopulationPredicate, FlowPopulationRef } from "../../src/flow/sample";
import { contentsEqual, nodeKeySpans, parseProjectScripts, readPalette } from "../../src/lib/project-file";
import {
  executeCloneGraph,
  executeCreateFigure,
  executeFreezeFigure,
  executeListRegenerableGraphs,
  executeUnifyGraphs,
  executeUpdateFigure,
  type GraphJobDeps,
  type GraphJobState,
} from "../../src/store/mcp-graphs";
import {
  duplicateProjectTab,
  makeInitialState,
  makeInitialTabsState,
  tabTitle,
  tabsReducer,
  trimUndoPastBytes,
  undoRetainedBytes,
  type Step,
} from "../../src/store/use-project-store";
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
const bands = (...counts: number[]) => counts.map((count, i) => ({ name: `B${i}`, count }));
const counts = (bs: { count: number }[]) => bs.map((b) => b.count);

// ── table-data: row-group pins (P1/P2) + remaining band branches ───────
{
  // P1 (pin): the absorbing neighbour keeps at least 1 row, whichever
  // band is edited to the Stepper maximum (total - (len - 1) = 4 here).
  ok(eq(counts(setRowGroupCount(bands(2, 2, 2), 0, 4)), [3, 1, 2]), "P1 setRowGroupCount first=4 keeps neighbour >=1 ([3,1,2])");
  ok(eq(counts(setRowGroupCount(bands(2, 2, 2), 1, 4)), [2, 3, 1]), "P1 setRowGroupCount mid=4 keeps neighbour >=1 ([2,3,1])");
  ok(eq(counts(setRowGroupCount(bands(2, 2, 2), 2, 4)), [2, 1, 3]), "P1 setRowGroupCount last=4 keeps neighbour >=1 ([2,1,3])");
  // P2 (pin): empty band list must not throw.
  let p2: unknown;
  let p2Threw = false;
  try {
    p2 = shiftRowGroupsForInsert([], 0, 1);
  } catch {
    p2Threw = true;
  }
  ok(!p2Threw && p2 === undefined, "P2 shiftRowGroupsForInsert([]) returns undefined, no throw");

  // Coverage: single-band neighbour<0 path, shrink-to-1 from a tall
  // band, insert at a negative row and with count 0, delete past the
  // end and with count 0, grow without mutating, name uniquification
  // in addRowGroup, middle-band removal, rename, defaults.
  ok(eq(counts(setRowGroupCount(bands(5), 0, 99)), [5]), "coverage setRowGroupCount single band has no neighbour to starve");
  ok(eq(counts(setRowGroupCount(bands(3, 1), 0, 1)), [1, 3]), "coverage setRowGroupCount shrink to 1 gives the rows to the neighbour");
  ok(eq(counts(shiftRowGroupsForInsert(bands(2, 2), -1, 1) ?? []), [3, 2]), "coverage shiftInsert at a negative row grows the first band");
  ok(eq(counts(shiftRowGroupsForInsert(bands(2, 2), 0, 0) ?? []), [2, 2]), "coverage shiftInsert of 0 rows leaves counts untouched");
  ok(eq(counts(shiftRowGroupsForDelete(bands(2, 2), 3, 99) ?? []), [2, 1]), "coverage shiftDelete past the end only takes the rows that exist");
  ok(eq(counts(shiftRowGroupsForDelete(bands(2, 2), 1, 0) ?? []), [2, 2]), "coverage shiftDelete of 0 rows leaves counts untouched");
  const growSrc = bands(2, 2);
  const grown = growRowGroups(growSrc, 1);
  ok(eq(counts(grown), [2, 3]) && eq(counts(growSrc), [2, 2]), "coverage growRowGroups grows the last band without mutating the input");
  const named = [
    { name: "Row group 3", count: 2 },
    { name: "Row group 2", count: 2 },
  ];
  const added = addRowGroup(named);
  ok(eq(added.map((b) => b.name), ["Row group 3", "Row group 2", "Row group 4"]) && eq(counts(added), [2, 1, 1]), "coverage addRowGroup skips a taken Row group name and splits the last tall band");
  ok(eq(removeRowGroup(bands(2, 3, 4), 1).map((b) => [b.name, b.count]), [["B0", 5], ["B2", 4]]), "coverage removeRowGroup middle band gives its rows to the previous band");
  const renameSrc = bands(2, 2);
  const renamed = setRowGroupName(renameSrc, 1, "G2");
  ok(eq(renamed.map((b) => b.name), ["B0", "G2"]) && eq(counts(renamed), [2, 2]) && renameSrc[1]?.name === "B1", "coverage setRowGroupName renames one band, input untouched");
  ok(eq(defaultRowGroups({ columns: ["Title"], rows: [["a"], ["b"]] }), [{ name: "All rows", count: 2 }]), "coverage defaultRowGroups is one All rows band over every row");
  ok(eq(defaultRowGroups({ columns: ["Title"], rows: [] }), [{ name: "All rows", count: 0 }]), "coverage defaultRowGroups of an empty table counts 0 rows");
}

// ── table-data: find (new result shape), ⌘+arrow down/left, regroup ────
{
  const fc: TableData = { columns: ["Title", "A"], rows: [["Alpha", null], ["beta", "ALPHABET"]] };
  ok(eq(findCells(fc, "alpha"), { matches: [{ r: 0, c: 0 }, { r: 1, c: 1 }], truncated: false }), "coverage findCells returns {matches, truncated} on this base");
  ok(eq(findCells(fc, "alpha", 1), { matches: [{ r: 0, c: 0 }], truncated: true }), "coverage findCells stops at the limit and reports truncated");
  ok(eq(findCells(fc, "alpha", 0), { matches: [], truncated: true }), "coverage findCells with limit 0 collects nothing and reports truncated");

  const find: TableData = { columns: ["Title", "A"], rows: [["x", "find"], ["find", null], ["a", "Find"]] };
  ok(eq(findNextCell(find, "find", { r: 0, c: 0 }, 1), { r: 0, c: 1 }), "coverage findNextCell forward steps to the next match");
  ok(eq(findNextCell(find, "find", { r: 0, c: 1 }, 1), { r: 1, c: 0 }), "coverage findNextCell forward crosses the row boundary");
  ok(eq(findNextCell(find, "find", { r: 2, c: 1 }, 1), { r: 0, c: 1 }), "coverage findNextCell forward wraps to the first match");
  ok(eq(findNextCell(find, "find", { r: 0, c: 1 }, -1), { r: 2, c: 1 }), "coverage findNextCell backward wraps to the last match");
  ok(findNextCell(find, "zzz", { r: 0, c: 0 }, 1) === null, "coverage findNextCell with no match is null");
  ok(findNextCell({ columns: ["Title"], rows: [] }, "find", { r: 0, c: 0 }, 1) === null, "coverage findNextCell on an empty table is null");

  // dataEdge directions plane18/g.ts did not take: down along data to
  // the gap, left across a gap to the previous filled cell.
  const col: TableData = { columns: ["Title", "A"], rows: [["r0", "v"], ["r1", "v"], ["r2", null], ["r3", "v"]] };
  ok(eq(dataEdge(col, 0, 1, 1, 0), { r: 1, c: 1 }), "coverage dataEdge downward stops at the last filled cell before the gap");
  const row: TableData = { columns: ["Title", "A", "B", "C"], rows: [[null, "a", null, "c"]] };
  ok(eq(dataEdge(row, 0, 3, 0, -1), { r: 0, c: 1 }), "coverage dataEdge leftward crosses the gap to the previous filled cell");

  ok(eq(summaryColumns("sem"), ["Mean", "SEM", "N"]), "coverage summaryColumns sem");
  ok(eq(summaryColumns("other" as never), ["Mean", "SEM", "N"]), "coverage summaryColumns non-sd summary takes the SEM branch");

  // regroup/renest dropped: only valued columns that do not survive.
  const grouped: TableData = { ...newGroupedTable(2, 2), rows: [["r", "1", "2", "3", "4"], ["s", null, null, "5", null]] };
  ok(eq(regroupDropped(grouped, 1, 2), ["B:Y1", "B:Y2"]), "coverage regroupDropped names the valued columns group B loses");
  ok(eq(regroupDropped(grouped, 2, 1), ["A:Y2", "B:Y2"]), "coverage regroupDropped names the valued second replicates lost");
  ok(eq(regroupDropped(grouped, 2, 2), []), "coverage regroupDropped to the same shape drops nothing");
  const nested: TableData = { ...newNestedTable(2, 2, 2), rows: [["r", "1", "2", "3", "4", "5", "6", "7", "8"]] };
  ok(eq(renestDropped(nested, 1, 2, 2), ["B:S1:R1", "B:S1:R2", "B:S2:R1", "B:S2:R2"]), "coverage renestDropped names the valued columns group B loses");
  ok(eq(renestDropped(nested, 2, 2, 2), []), "coverage renestDropped to the same shape drops nothing");

  // convertCommaDecimals: converts decimal commas in place by row copy;
  // a table with nothing to convert keeps its identity.
  const commaIn: TableData = { columns: ["Title", "A"], rows: [["r", "1,5"], ["s", "plain"]] };
  const commaOut = convertCommaDecimals(commaIn);
  ok(eq(commaOut.rows, [["r", "1.5"], ["s", "plain"]]) && commaOut.rows[1] === commaIn.rows[1] && commaOut.rows[0] !== commaIn.rows[0], "coverage convertCommaDecimals converts one cell, untouched rows keep identity");
  const plain: TableData = { columns: ["Title", "A"], rows: [["r", "1.5"]] };
  ok(convertCommaDecimals(plain) === plain, "coverage convertCommaDecimals with no decimal commas returns the same table");
}

// ── flow/gating: polygon/exclusive-rect/one-sided ranges + tree edges ──
{
  const cols = [new Float32Array([5, 15, NaN, 10, 10]), new Float32Array([5, 5, 5, 15, 5])];
  const names = ["FSC", "SSC"];
  // Events: 0=(5,5) 1=(15,5) 2=(NaN,5) 3=(10,15) 4=(10,5).
  const polygon: FlowPopulationPredicate = { kind: "polygon", xParam: "FSC", yParam: "SSC", vertices: [[0, 0], [10, 0], [10, 10], [0, 10]] };
  ok(evaluatePredicate(polygon, cols, names, 0) === true, "coverage evaluatePredicate polygon inside is true");
  ok(evaluatePredicate(polygon, cols, names, 1) === false, "coverage evaluatePredicate polygon outside is false");
  ok(evaluatePredicate(polygon, cols, names, 2) === false, "coverage evaluatePredicate polygon over NaN is false");
  const rectBase = { kind: "rect", xParam: "FSC", yParam: "SSC", xMin: 0, xMax: 10, yMin: 0, yMax: 10 } as const;
  ok(evaluatePredicate(rectBase, cols, names, 4) === true, "coverage evaluatePredicate rect at xMax is inside when maxima are inclusive");
  ok(evaluatePredicate({ ...rectBase, upperExclusive: true }, cols, names, 4) === false, "coverage evaluatePredicate rect at xMax is outside when maxima are exclusive (wsp import)");
  ok(evaluatePredicate({ kind: "range", param: "FSC", min: 10 }, cols, names, 4) === true && evaluatePredicate({ kind: "range", param: "FSC", min: 10 }, cols, names, 0) === false, "coverage evaluatePredicate range with only a min");
  ok(evaluatePredicate({ kind: "range", param: "FSC", max: 15 }, cols, names, 1) === false && evaluatePredicate({ kind: "range", param: "FSC", max: 15 }, cols, names, 4) === true, "coverage evaluatePredicate range with only a max (max exclusive)");
  const quad = (q: string): never => ({ kind: "quadrant", xParam: "FSC", yParam: "SSC", xThreshold: 10, yThreshold: 10, quadrant: q }) as never;
  ok(evaluatePredicate(quad("Q4"), cols, names, 1) === true, "coverage quadrant Q4 includes right-bottom");
  ok(evaluatePredicate(quad("Q2"), cols, names, 1) === false, "coverage quadrant Q2 excludes right-bottom");
  const ellipse: FlowPopulationPredicate = { kind: "ellipse", xParam: "FSC", yParam: "SSC", cx: 10, cy: 10, rx: 5, ry: 5 };
  ok(evaluatePredicate(ellipse, cols, names, 2) === false, "coverage evaluatePredicate ellipse over NaN is false");

  const pop = (id: string, extra: Partial<FlowPopulationRef> = {}): FlowPopulationRef => ({ id, name: id.toUpperCase(), parentId: null, ...extra });
  const tree = [pop("root"), pop("a", { parentId: "root" }), pop("b", { parentId: "root" })];
  throws(() => createPopulation(tree, pop("")), /needs an id/, "coverage createPopulation empty id throws");
  throws(() => createPopulation(tree, pop("a", { parentId: "root" })), /Duplicate population id/, "coverage createPopulation duplicate id throws");
  throws(() => createPopulation(tree, pop("c", { parentId: "ghost" })), /Unknown parent population/, "coverage createPopulation unknown parent throws");
  throws(() => createPopulation(tree, pop("c", { parentId: "root", predicate: { kind: "boolean", op: "and", populationIds: ["a", "ghost"] } })), /Boolean gate references unknown population/, "coverage createPopulation boolean naming an unknown population throws");
  throws(() => renamePopulation(tree, "ghost", "X"), /Unknown population "ghost"/, "coverage renamePopulation unknown id throws");
  ok(reparentPopulation(tree, "a", null)[1]?.parentId === null, "coverage reparentPopulation to null roots the population");
  ok(reparentPopulation(tree, "a", "b")[1]?.parentId === "b", "coverage reparentPopulation under a sibling");
  throws(() => reparentPopulation(tree, "a", "ghost"), /Unknown parent population/, "coverage reparentPopulation unknown parent throws");
  throws(() => reparentPopulation(tree, "ghost", "root"), /Unknown population "ghost"/, "coverage reparentPopulation unknown id throws");
  const deep = [pop("root"), pop("a", { parentId: "root" }), pop("c", { parentId: "a" }), pop("b", { parentId: "root" })];
  ok(eq(deletePopulation(deep, "a").map((p) => p.id), ["root", "b"]), "coverage deletePopulation of a middle node takes its subtree, siblings stay");
  throws(() => validateGatingTree([pop("x", { parentId: "ghost" })]), /unknown parent/, "coverage validateGatingTree unknown parent throws");
  throws(() => validateGatingTree([pop("root"), pop("a", { parentId: "root" }), pop("x", { predicate: { kind: "boolean", op: "not", populationIds: ["root", "a"] } })]), /NOT takes exactly one/, "coverage validateGatingTree NOT over two populations throws");
  throws(() => validateGatingTree([pop("root"), pop("x", { predicate: { kind: "boolean", op: "and", populationIds: ["root"] } })]), /need at least two/, "coverage validateGatingTree AND over one population throws");
  throws(() => validateGatingTree([pop("root"), pop("x", { predicate: { kind: "boolean", op: "and", populationIds: ["root", "root"] } })]), /repeats a boolean operand/, "coverage validateGatingTree repeated boolean operand throws");
  throws(() => validateGatingTree([pop("root"), pop("x", { predicate: { kind: "boolean", op: "or", populationIds: ["root", "ghost"] } })]), /references unknown population/, "coverage validateGatingTree boolean naming an unknown population throws");

  // Gating-ML round-trip of a range population (the standard dialect
  // carries bounds half-open, so max returns within float dust of 20).
  const xml = exportGatingMl({ gating: { populations: [pop("root"), pop("a", { parentId: "root", predicate: { kind: "range", param: "FSC", min: 10, max: 20 } })] } } as never);
  const back = importGatingMl(xml).populations;
  const backPred = back[1]?.predicate;
  ok(back.map((p) => p.id).join(",") === "root,a" && backPred?.kind === "range" && backPred.param === "FSC" && backPred.min === 10 && Math.abs((backPred.max ?? -1) - 20) < 1e-6, "coverage Gating-ML range population round-trips (max within float dust)");
}

// ── project-file: palette reading, content equality, node-key spans ────
{
  ok(readPalette(null) === undefined && readPalette(42) === undefined, "coverage readPalette non-object is undefined");
  ok(readPalette({ colors: ["#AABBCC"] }) === undefined, "coverage readPalette without a name is undefined");
  const pal = readPalette({ name: "P", colors: ["#FF0000", "junk", "#00FF00"] });
  ok(eq(pal?.colors, ["#FF0000", "#00FF00"]) && pal?.kind === "categorical", "coverage readPalette filters non-hex colors and defaults the kind");
  ok(eq(readPalette({ name: "G", kind: "sequential", colors: ["#AABBCC"] })?.colors, ["#AABBCC", "#AABBCC"]), "coverage readPalette duplicates a lone color for a gradient kind");
  ok(readPalette({ name: "B", kind: "bogus", colors: ["#AABBCC"] })?.kind === "categorical", "coverage readPalette unknown kind falls back to categorical");
  ok(readPalette({ name: "R", colors: ["#AABBCC"], reversed: true })?.reversed === true, "coverage readPalette keeps reversed true");

  ok(contentsEqual({ a: 1, b: 2 }, { b: 2, a: 1 }), "coverage contentsEqual ignores key order");
  ok(contentsEqual({ a: 1, b: undefined }, { a: 1 }), "coverage contentsEqual ignores undefined-valued keys");
  ok(contentsEqual([undefined], [null]), "coverage contentsEqual reads an undefined array slot as null");
  ok(contentsEqual(NaN, null) && contentsEqual(Infinity, null), "coverage contentsEqual reads non-finite numbers as null");
  ok(!contentsEqual({ a: 1 }, { a: 1, b: 2 }) && !contentsEqual([1, [2]], [1, [3]]) && !contentsEqual("x", "y"), "coverage contentsEqual spots extra keys, nested and scalar mismatches");

  const spansText = `{"app":"titer","project":{"nodes":{"t1":{"type":"table"},"t2":{"type":"table"}}}}`;
  const spans = nodeKeySpans(spansText);
  ok(spans !== null && eq(spans.map((s) => s.id), ["t1", "t2"]) && spans[0] !== undefined && spansText.slice(spans[0].start, spans[0].end) === `"t1"`, "coverage nodeKeySpans spells each node id with its quoted span");
  const dupSpans = nodeKeySpans(`{"app":"titer","project":{"nodes":{"t1":{"type":"table"},"t1":{"type":"graph"}}}}`);
  ok(dupSpans !== null && eq(dupSpans.map((s) => s.id), ["t1", "t1"]), "coverage nodeKeySpans lists duplicate node ids (the FF-F19 scan)");
  ok(nodeKeySpans(`{"app":"titer"}`) === null && nodeKeySpans("not json") === null, "coverage nodeKeySpans bails to null off-shape");
  ok(eq(nodeKeySpans(`{"app":"titer","project":{"nodes":{}}}`), []), "coverage nodeKeySpans of an empty nodes object is empty");

  const kept = parseProjectScripts([{ id: "s1", name: " One ", text: "1+1", runOnClose: true, custom: 7 }, { id: "s2", name: "Two", text: "2+2", runOnClose: "yes" }]);
  ok(kept.scripts.length === 2 && kept.scripts[0]?.runOnClose === true && kept.scripts[1]?.runOnClose === false, "coverage parseProjectScripts runOnClose only literal true survives");
  ok((kept.scripts[0] as unknown as Record<string, unknown>)?.custom === 7, "coverage parseProjectScripts unknown fields ride along verbatim");
}

// ── mcp-graphs: clone/unify/freeze-figure/update-figure guard paths ────
{
  const job = (action: string, args: unknown): McpJob => ({ job_id: "job-g19", project_id: "p1", action, args, status: "queued" });
  const tableNode = { id: "t1", type: "table", name: "Table 1", parentId: null, tableType: "column", data: { columns: ["Title", "A"], rows: [["r", "1"]] } } as unknown as ProjectNode;
  const graphNode = { id: "g1", type: "graph", name: "Graph 1", parentId: "t1", graphOptions: {} } as unknown as ProjectNode;
  const bareGraph = { id: "g2", type: "graph", name: "Bare Graph", parentId: null } as unknown as ProjectNode;
  const figNode = { id: "f1", type: "figure", name: "Figure 1", parentId: null, panels: [{ graphId: "g1" }] } as unknown as ProjectNode;
  const bareFig = { id: "f2", type: "figure", name: "Bare Figure", parentId: null, panels: [{ graphId: "g2" }] } as unknown as ProjectNode;
  const baseState = (): GraphJobState => ({
    nodes: { t1: tableNode, g1: graphNode, g2: bareGraph, f1: figNode, f2: bareFig },
    rootOrder: ["t1", "f1", "f2"],
    childOrder: { t1: ["g1", "g2"] },
    activeNodeId: "g1",
  });
  const deps = (state: GraphJobState): GraphJobDeps => ({ getState: () => state });

  throws(() => executeCloneGraph(job("clone-graph", { graph_id: "ghost" }), deps(baseState())), /titer_list_projects/, "coverage executeCloneGraph unknown graph throws");
  throws(() => executeCloneGraph(job("clone-graph", { graph_id: "t1" }), deps(baseState())), /not a graph/, "coverage executeCloneGraph a table id throws not-a-graph");
  throws(() => executeCloneGraph(job("clone-graph", { graph_id: "g2" }), deps(baseState())), /no data table to clone/, "coverage executeCloneGraph graph without a parent table throws");
  throws(() => executeCloneGraph(job("clone-graph", { graph_id: "g1", options: { bogus: true } }), deps(baseState())), /unknown clone option/, "coverage executeCloneGraph unknown option key throws");
  throws(() => executeCloneGraph(job("clone-graph", { graph_id: "g1", options: { clearY: "yes" } }), deps(baseState())), /must be a boolean/, "coverage executeCloneGraph non-boolean option throws");
  let cloneId = "";
  let cloneOpts: unknown;
  const cloneDeps: GraphJobDeps = { getState: baseState, cloneGraph: (id, opts) => { cloneId = id; cloneOpts = opts; return "g_new"; } };
  const cloned = executeCloneGraph(job("clone-graph", { graph_id: "g1", options: { clearY: true } }), cloneDeps);
  ok(cloned.result.graph_id === "g_new" && cloned.created?.graph_id === "g_new" && cloneId === "g1" && (cloneOpts as { clearY?: boolean })?.clearY === true, "coverage executeCloneGraph dispatches the clone with caller options");

  throws(() => executeUnifyGraphs(job("unify-graphs", { source_graph_id: "g1", target_graph_ids: "g2" }), deps(baseState())), /must be a list of graph ids/, "coverage executeUnifyGraphs non-list targets throw");
  throws(() => executeUnifyGraphs(job("unify-graphs", { source_graph_id: "g1", target_graph_ids: [] }), deps(baseState())), /at least one target/, "coverage executeUnifyGraphs empty targets throw");
  throws(() => executeUnifyGraphs(job("unify-graphs", { source_graph_id: "g1", target_graph_ids: ["g2", "g2"] }), deps(baseState())), /listed twice/, "coverage executeUnifyGraphs duplicate target throws");
  throws(() => executeUnifyGraphs(job("unify-graphs", { source_graph_id: "t1", target_graph_ids: ["g1"] }), deps(baseState())), /not a graph/, "coverage executeUnifyGraphs a table source throws not-a-graph");

  throws(() => executeFreezeFigure(job("freeze-figure", { figure_id: "f1", frozen: "yes" }), deps(baseState())), /must be true or false/, "coverage executeFreezeFigure non-boolean frozen throws");
  throws(() => executeFreezeFigure(job("freeze-figure", { figure_id: "ghost", frozen: true }), deps(baseState())), /titer_list_projects/, "coverage executeFreezeFigure unknown figure throws");
  throws(() => executeFreezeFigure(job("freeze-figure", { figure_id: "g1", frozen: true }), deps(baseState())), /not a figure/, "coverage executeFreezeFigure a graph id throws not-a-figure");
  throws(() => executeFreezeFigure(job("freeze-figure", { figure_id: "f2", frozen: true }), deps(baseState())), /no panel with a data table/, "coverage executeFreezeFigure freezing a figure with no panel data throws");
  let frozenKind = "";
  const freezeDeps: GraphJobDeps = { getState: baseState, setGraphFrozen: (_id, kind) => { frozenKind = kind; } };
  ok(executeFreezeFigure(job("freeze-figure", { figure_id: "f2", frozen: false }), freezeDeps).result.frozen === false && frozenKind === "figure", "coverage executeFreezeFigure unfreezing needs no panel data and dispatches as a figure");

  throws(() => executeUpdateFigure(job("update-figure", { figure_id: "f1" }), deps(baseState())), /needs .layout./, "coverage executeUpdateFigure missing layout throws");
  throws(() => executeUpdateFigure(job("update-figure", { figure_id: "ghost", layout: {} }), deps(baseState())), /titer_list_projects/, "coverage executeUpdateFigure unknown figure throws");
  throws(() => executeUpdateFigure(job("update-figure", { figure_id: "g1", layout: {} }), deps(baseState())), /not a figure/, "coverage executeUpdateFigure a graph id throws not-a-figure");

  const emptyState: GraphJobState = { nodes: { t1: tableNode }, rootOrder: ["t1"], childOrder: { t1: [] }, activeNodeId: "t1" };
  throws(() => executeCreateFigure(job("create-figure", {}), deps(emptyState)), /no graphs yet/, "coverage executeCreateFigure with no graphs and no graph_ids throws");
  throws(() => executeListRegenerableGraphs(job("list-regenerable-graphs", {}), deps(baseState())), /no import-time graph plans/, "coverage executeListRegenerableGraphs without plans throws");
}

// ── use-project-store: tab titles, tabs machine, undo byte budget ───────
{
  const s0 = makeInitialState();
  ok(tabTitle(s0) === "Untitled" && tabTitle({ ...s0, filePath: "/x/Data.hlx" }) === "Data", "coverage tabTitle falls back file name then Untitled");
  ok(tabTitle({ ...s0, filePath: "/x/Data.hlx", projectName: "My Study" }) === "My Study", "coverage tabTitle script-set project name wins over the file name");

  const t0 = makeInitialTabsState();
  ok(t0.order.length === 1 && t0.activeId === t0.order[0] && t0.tabs[t0.activeId] !== undefined, "coverage makeInitialTabsState seeds one active tab");
  const t1 = tabsReducer(t0, { type: "openTab", id: "tab_new" });
  ok(eq(t1.order, [t0.activeId, "tab_new"]) && t1.activeId === "tab_new", "coverage tabsReducer openTab appends and activates the new tab");
  ok(tabsReducer(t1, { type: "openTab", id: "tab_new" }) === t1, "coverage tabsReducer openTab with a taken id is a no-op (same state)");
  const st = makeInitialState();
  const three = { tabs: { x: st, y: st, z: st }, order: ["x", "y", "z"], activeId: "x" };
  const closedFirst = tabsReducer(three, { type: "closeTab", id: "x" });
  ok(eq(closedFirst.order, ["y", "z"]) && closedFirst.activeId === "y", "coverage tabsReducer closing the active first tab activates its right neighbour");
  ok(tabsReducer(three, { type: "closeTab", id: "ghost" }) === three, "coverage tabsReducer closing an unknown tab is a no-op (same state)");
  const closedLast = tabsReducer(t0, { type: "closeTab", id: t0.activeId });
  ok(closedLast.order.length === 1 && closedLast.activeId !== t0.activeId && closedLast.tabs[closedLast.activeId] !== undefined, "coverage tabsReducer closing the last tab leaves a fresh blank tab");
  ok(eq(tabsReducer(three, { type: "moveTab", id: "x", toIndex: 2 }).order, ["y", "z", "x"]), "coverage tabsReducer moveTab reorders");
  ok(eq(tabsReducer(three, { type: "moveTab", id: "y", toIndex: 99 }).order, ["x", "z", "y"]), "coverage tabsReducer moveTab clamps the target index");
  ok(tabsReducer(three, { type: "moveTab", id: "ghost", toIndex: 0 }) === three, "coverage tabsReducer moveTab of an unknown tab is a no-op (same state)");

  const srcState = { ...makeInitialState(), filePath: "/x/Data.hlx" };
  const copy = duplicateProjectTab(srcState, "tabX");
  const srcTable = Object.values(srcState.nodes)[0];
  const copyTable = Object.values(copy.nodes)[0];
  ok(copy.projectName === "Data copy" && copy.filePath === null && copyTable !== undefined && srcTable !== copyTable && copyTable?.id === srcTable?.id, "coverage duplicateProjectTab clones under a copy name, file path cleared");

  // Undo byte budget: the cell-count trim is covered in plane18/g.ts;
  // these are the byte-budget twin's identity and last-resort paths.
  const version = (cell: string): TableData => ({ columns: ["Title", "A"], rows: [["r", cell]] });
  const contentOf = (data: TableData) => ({ nodes: { t: { id: "t", type: "table", name: "T", parentId: null, data } }, rootOrder: ["t"], childOrder: {}, activeNodeId: "t" });
  const stepOf = (data: TableData): Step => ({ label: "edit", content: contentOf(data) }) as unknown as Step;
  const current = contentOf(version("3")) as never;
  ok(undoRetainedBytes([], [], current) === 0, "coverage undoRetainedBytes with no history retains nothing");
  const past = [stepOf(version("1")), stepOf(version("2"))];
  ok(trimUndoPastBytes([past[0]!] as Step[], [], current, 0).length === 1, "coverage trimUndoPastBytes keeps a single step even over budget");
  ok(trimUndoPastBytes(past, [], current, Number.MAX_SAFE_INTEGER) === past, "coverage trimUndoPastBytes within budget returns past unchanged (identity)");
  const trimmed = trimUndoPastBytes(past, [], current, 0);
  ok(trimmed.length === 1 && trimmed[0] === past[1], "coverage trimUndoPastBytes over budget drops the oldest step, keeps the newest");
}

console.log(failed ? `\nplane19/g: FAIL (${failed})` : "\nplane19/g: PASS");
process.exitCode = failed ? 1 : 0;
