/// <reference types="node" />
// L3: graph creation from an analysis — spec equivalence across the
// three routes (NOT pixels; the stored graph node spec is compared):
//
//   UI store route:  the store's createGraph action semantics — caller
//                    options verbatim, else newGraphOptions defaults
//                    plus the autocomplete-titles suggestion
//                    (src/store/use-project-store.tsx createGraph).
//   MCP route:       executeJob("build-graph") (src/store/mcp-graphs.ts
//                    executeBuildGraph): validates a partial
//                    GraphOptions patch, merges it over
//                    newGraphOptions, then calls the same store action.
//   Workflow route:  runWorkflow (src/workflows/run.ts) drives a
//                    WorkflowHost whose createTable/createAnalysis/
//                    createGraph dispatch the same store actions as the
//                    UI route; the graph step's recorded options pass
//                    through verbatim and its `links` overwrite the
//                    linked-analysis option with the created node's id.
//                    (No production WorkflowHost is wired in the app
//                    yet — the engine is host-agnostic, see
//                    src/workflows/types.ts — so this lane's host is
//                    the headless twin of the UI actions, exactly as
//                    L0 did for createTable.)
//
// The graph: an xy-scatter of the fixture ELISA table linked to a
// sigmoidal-4pl-logx nonlinear-regression analysis (regAnalysisId),
// created with the same explicit patch on every route (titles, axis
// scale + limits, xyStyle, fit-line toggles, per-series styles).
// The analysis node is created but never run — the spec carries only
// its id, and webR is out of scope for a spec comparison.
//
// Run: node --import tsx tests/equiv/l3-graph.ts

import { buildElisaFixture, type ElisaFixture } from "./fixture";
import {
  assertRoutesEquivalent,
  captureRoute,
  compareRoutes,
  deepEqual,
  equal,
  main,
  test,
  type RouteResult,
} from "./harness";
import { collectGeneratedIds, normalizeForCompare } from "./normalize";
import { executeJob, type JobDeps } from "../../src/store/mcp-dispatch";
import { makeInitialState, reducer } from "../../src/store/use-project-store";
import { GRAPHS, newGraphOptions } from "../../src/views/graphs";
import { paintOf } from "../../src/views/graphs/plot-helpers";
import { readTable } from "../../src/lib/dataset";
import { loadAutocompleteTitles } from "../../src/lib/preferences";
import { runWorkflow, type Workflow, type WorkflowHost } from "../../src/workflows";
import type { GraphOptions, GraphType, TableData, TableType } from "../../src/store/types";
import type { AnalysisParams } from "../../src/stats/types";

const GRAPH_TYPE: GraphType = "xy-scatter";

/** The 4PL analysis every route creates under the fixture table. */
const ANALYSIS_PARAMS: AnalysisParams = { y: "Y1", model: "sigmoidal-4pl-logx", interpolate: true };

/** The explicit intent shared by all three routes: the same patch each
 *  route applies its own way (UI/workflow spread it over
 *  newGraphOptions; MCP merges it over newGraphOptions after
 *  validation; the workflow's regAnalysisId arrives via `links`). */
const BASE_PATCH: Partial<GraphOptions> = {
  title: "ELISA standard curve",
  xLabel: "Concentration (ng/mL)",
  yLabel: "Absorbance (450 nm)",
  xScale: "log10",
  yMin: 0,
  yMax: 3,
  xyStyle: "points+line",
  regShowLine: true,
  regShowBand: false,
  regShowEquation: false,
  series: {
    Y1: { color: "#d62728", shape: "diamond" },
    Y2: { color: "#1f77b4", shape: "circle" },
  },
};

// ── Headless store (synchronous twin of the L0 harness, plus graphs) ──

function headlessStore() {
  let s = makeInitialState();
  let n = 0;
  // Padded counter suffixes keep the store genId shape
  // (`<type>_<8 base36 chars>`) so normalize.ts washes generated ids
  // out. Call order is identical on every route (table, analysis,
  // graph), so ids line up structurally across stores too.
  const gen = (t: string) => `${t}_h${String(++n).padStart(7, "0")}`;
  const dispatch = (action: Parameters<typeof reducer>[1]) => {
    s = reducer(s, action);
  };
  const neverUnused = (): never => {
    throw new Error("unused in this check");
  };
  const createTableWithData = (tableType: TableType, data: TableData, name: string) => {
    const id = gen("table");
    dispatch({ type: "createTable", id, tableType, data, name });
    return id;
  };
  const createAnalysisNode = (parentId: string, params: AnalysisParams, name?: string) => {
    const id = gen("analysis");
    dispatch({
      type: "create",
      node: {
        id,
        type: "analysis",
        name: name ?? "Nonlinear regression",
        parentId,
        analysisType: "nonlinear-regression",
        analysisParams: params,
      },
    });
    return id;
  };
  // The UI store action, exactly as use-project-store builds it:
  // caller options verbatim; otherwise the type's defaults, with the
  // table's name suggested as title when autocomplete is on.
  const createGraph = (
    parentId: string,
    graphType: GraphType,
    graphOptions?: GraphOptions,
    sourceTableIds?: string[],
  ) => {
    const parent = s.nodes[parentId];
    const options =
      graphOptions ??
      (loadAutocompleteTitles() && parent
        ? { ...newGraphOptions(graphType, parent?.data?.errorFormat), title: parent.name }
        : newGraphOptions(graphType, parent?.data?.errorFormat));
    const id = gen("graph");
    dispatch({
      type: "create",
      node: {
        id,
        type: "graph",
        name: GRAPHS[graphType].label,
        parentId,
        graphType,
        graphOptions: options,
        ...(sourceTableIds?.length ? { sourceTableIds: [...sourceTableIds] } : {}),
      },
    });
    return id;
  };
  const actions: NonNullable<JobDeps["actions"]> = {
    createTable: (tableType) =>
      dispatch({
        type: "create",
        node: { id: gen("table"), type: "table", name: "Table", parentId: null, tableType },
      }),
    createTableWithData,
    createSimulatedTable: neverUnused,
    updateTable: (id, data, label, move) => dispatch({ type: "updateTable", id, data, label, move }),
    removeDataSet: neverUnused,
    convertTableToNested: neverUnused,
    convertNestedImportToNested: neverUnused,
    duplicateFamily: (id) => dispatch({ type: "duplicateFamily", id }),
    duplicateNode: (id) => dispatch({ type: "duplicateNode", id }),
    renameNode: (id, name) => dispatch({ type: "rename", id, name }),
    removeNode: (id) => dispatch({ type: "remove", id }),
    reorderTables: (order) => dispatch({ type: "reorderRoot", order }),
    reorderChildren: (parentId, order) => dispatch({ type: "reorderChildren", parentId, order }),
    undo: () => dispatch({ type: "undo" }),
    redo: () => dispatch({ type: "redo" }),
    createGraph,
    updateGraph: neverUnused,
    setGraphSources: neverUnused,
    repointAnalysis: neverUnused,
    changeGraphType: neverUnused,
    cloneGraph: neverUnused,
    unifyGraphs: neverUnused,
    createFigure: neverUnused,
    updateFigure: neverUnused,
    createInfoSheet: neverUnused,
    updateInfoSheet: neverUnused,
    mergeProject: neverUnused,
    setGraphFrozen: neverUnused,
    addDrawingObject: neverUnused,
    updateDrawingObject: neverUnused,
    deleteDrawingObject: neverUnused,
    arrangeDrawingObjects: neverUnused,
    saveLayout: neverUnused,
    applyLayout: neverUnused,
    renameLayout: neverUnused,
    updateLayout: neverUnused,
    deleteLayout: neverUnused,
    getTabEntries: () => [],
    openTab: neverUnused,
    closeTab: neverUnused,
    activateTab: neverUnused,
  };
  const deps: JobDeps = {
    getState: () => ({
      nodes: s.nodes,
      rootOrder: s.rootOrder,
      childOrder: s.childOrder,
      activeNodeId: s.activeNodeId,
      filePath: s.filePath,
      isDirty: s.isDirty,
      revision: s.revision,
      past: s.past,
      future: s.future,
    }),
    cacheAnalysisResult: () => {},
    actions,
  };
  return { state: () => s, dispatch, createTableWithData, createAnalysisNode, createGraph, deps };
}

// ── Spec snapshot + plotted-point counts ───────────────────────────────

interface RouteOutcome {
  spec: Record<string, unknown>;
  plotted: {
    coords: { perSeries: Record<string, number>; total: number };
    drawable: { perSeries: Record<string, number>; total: number };
  };
  tableId: string;
  analysisId: string;
  graphId: string;
}

/** The stored graph-node spec, uniformly picked across routes (extra
 *  source tables ride along only when the node carries them). */
function graphSpecOf(store: ReturnType<typeof headlessStore>, graphId: string): Record<string, unknown> {
  const node = store.state().nodes[graphId]!;
  return {
    type: node.type,
    name: node.name,
    graphType: node.graphType,
    graphOptions: node.graphOptions,
    parentId: node.parentId,
    ...(node.sourceTableIds?.length ? { sourceTableIds: node.sourceTableIds } : {}),
  };
}

/** Plotted points derived through the PRODUCTION path (Low#75):
 *  readTable (src/lib/dataset) → paintOf → the xy-scatter builder
 *  (GRAPHS[GRAPH_TYPE].build) with the graph node's own stored
 *  options — the same call graph-view makes, minus DOM/Plotly.
 *  `coords` counts every trace coordinate the builder emits;
 *  `drawable` drops coordinates a log10 X axis cannot draw
 *  (x ≤ 0 — the graph view's atOrUnder0 accounting), so a builder
 *  regression that drops or invents points fails here. */
function plottedPointCounts(store: ReturnType<typeof headlessStore>, tableId: string, graphId: string): RouteOutcome["plotted"] {
  const data = store.state().nodes[tableId]!.data!;
  const options = store.state().nodes[graphId]!.graphOptions!;
  const dataset = readTable(data);
  const names = dataset.columns.map((c) => c.name);
  const fig = GRAPHS[GRAPH_TYPE].build(dataset.columns, options, paintOf(options, names.length, names), dataset.titles, dataset.summary, "xy");
  const coords: RouteOutcome["plotted"]["coords"] = { perSeries: {}, total: 0 };
  const drawable: RouteOutcome["plotted"]["drawable"] = { perSeries: {}, total: 0 };
  for (const trace of fig.data as Array<Record<string, unknown>>) {
    const xs = trace.x as unknown[] | undefined;
    const ys = trace.y as unknown[] | undefined;
    if (!Array.isArray(xs) || !Array.isArray(ys)) continue;
    const name = String(trace.name ?? "");
    coords.perSeries[name] = (coords.perSeries[name] ?? 0) + xs.length;
    coords.total += xs.length;
    let drawn = 0;
    xs.forEach((x, i) => {
      if (typeof x !== "number" || typeof ys[i] !== "number") return;
      if (options.xScale === "log10" && x <= 0) return;
      drawn++;
    });
    drawable.perSeries[name] = (drawable.perSeries[name] ?? 0) + drawn;
    drawable.total += drawn;
  }
  return { coords, drawable };
}

function outcomeOf(
  store: ReturnType<typeof headlessStore>,
  tableId: string,
  analysisId: string,
  graphId: string,
): RouteOutcome {
  return {
    spec: graphSpecOf(store, graphId),
    plotted: plottedPointCounts(store, tableId, graphId),
    tableId,
    analysisId,
    graphId,
  };
}

// ── The three routes ───────────────────────────────────────────────────

/** UI store action: defaults + the explicit patch handed to
 *  createGraph as the full options (as the Format-panel/new-graph
 *  callers pass them), regAnalysisId naming the created analysis. */
async function routeUiStore(fx: ElisaFixture): Promise<RouteOutcome> {
  const store = headlessStore();
  const tableId = store.createTableWithData("xy", fx.tableData, fx.name);
  const analysisId = store.createAnalysisNode(tableId, ANALYSIS_PARAMS);
  const options: GraphOptions = {
    ...newGraphOptions(GRAPH_TYPE, fx.tableData.errorFormat),
    ...structuredClone(BASE_PATCH),
    regAnalysisId: analysisId,
  };
  const graphId = store.createGraph(tableId, GRAPH_TYPE, options);
  return outcomeOf(store, tableId, analysisId, graphId);
}

/** MCP dispatch: create-table, the same analysis node, then
 *  build-graph with the patch as a partial GraphOptions (the handler
 *  validates and merges it over newGraphOptions itself). */
async function routeMcpDispatch(fx: ElisaFixture): Promise<RouteOutcome> {
  const store = headlessStore();
  const created = await executeJob(
    { job_id: "l3-create-table", project_id: "project-1", action: "create-table", args: fx.mcpCreateTableArgs, status: "queued" },
    store.deps,
  );
  const tableId = (created.result as { table_id: string }).table_id;
  const analysisId = store.createAnalysisNode(tableId, ANALYSIS_PARAMS);
  const done = await executeJob(
    {
      job_id: "l3-build-graph",
      project_id: "project-1",
      action: "build-graph",
      args: { table_id: tableId, graph_type: GRAPH_TYPE, options: { ...structuredClone(BASE_PATCH), regAnalysisId: analysisId } },
      status: "queued",
    },
    store.deps,
  );
  const graphId = (done.result as { graph_id: string }).graph_id;
  return outcomeOf(store, tableId, analysisId, graphId);
}

/** Workflow host: import → analyze (4PL) → graph with the recorded
 *  full options; `links` supplies regAnalysisId at replay. */
async function routeWorkflow(fx: ElisaFixture): Promise<RouteOutcome> {
  const store = headlessStore();
  const host: WorkflowHost = {
    createTable: async (tableType, data, name) => {
      const nodeId = store.createTableWithData(tableType, data, name ?? fx.name);
      return { nodeId, name: store.state().nodes[nodeId]!.name };
    },
    updateTable: async (nodeId, data) => {
      store.dispatch({ type: "updateTable", id: nodeId, data, label: "Clean" });
    },
    createAnalysis: async (tableNodeId, analysisType, params, name) => {
      equal(analysisType, "nonlinear-regression");
      const nodeId = store.createAnalysisNode(tableNodeId, params, name);
      return {
        nodeId,
        name: store.state().nodes[nodeId]!.name,
        outcome: { testType: "nonlinear-regression", stats: [], groups: [], notes: "" },
      };
    },
    createGraph: async (tableNodeId, graphType, options) => {
      const nodeId = store.createGraph(tableNodeId, graphType, options);
      return { nodeId, name: store.state().nodes[nodeId]!.name };
    },
    createFigure: async () => {
      throw new Error("unused in this check");
    },
    exportFile: async (req) => ({ path: `/tmp/${req.fileName}` }),
  };
  const workflow: Workflow = {
    id: "l3-elisa-graph",
    name: "L3 ELISA graph",
    steps: [
      { kind: "import", id: "s1", tableType: "xy" },
      {
        kind: "analyze",
        id: "s2",
        table: { source: "import-step", stepId: "s1" },
        analysisType: "nonlinear-regression",
        params: ANALYSIS_PARAMS,
        bindings: { y: { role: "y", index: 0 } },
      },
      {
        kind: "graph",
        id: "s3",
        table: { source: "import-step", stepId: "s1" },
        graphType: GRAPH_TYPE,
        options: { ...newGraphOptions(GRAPH_TYPE, fx.tableData.errorFormat), ...structuredClone(BASE_PATCH) },
        links: { regAnalysisId: "s2" },
      },
    ],
  };
  const report = await runWorkflow(workflow, host, { inputs: [fx.tableData] });
  equal(report.status, "succeeded", `workflow run flags: ${report.flags.join("; ")}`);
  const tableId = report.steps.find((s) => s.stepId === "s1")!.nodeId!;
  const analysisId = report.steps.find((s) => s.stepId === "s2")!.nodeId!;
  const graphId = report.steps.find((s) => s.stepId === "s3")!.nodeId!;
  return outcomeOf(store, tableId, analysisId, graphId);
}

// ── Tests ──────────────────────────────────────────────────────────────

test("explicit patch: ui-store = mcp-dispatch = workflow-host (xy-scatter from the 4PL analysis)", async () => {
  // No-exclusion fixture: the graph spec is what this lane compares;
  // the excluded mark's table-level parity is pinned in l0-smoke.ts.
  const fx = buildElisaFixture({ includeExclusion: false });

  const ui = await captureRoute("ui-store", () => routeUiStore(fx));
  const mcp = await captureRoute("mcp-dispatch", () => routeMcpDispatch(fx));
  const wf = await captureRoute("workflow-host", () => routeWorkflow(fx));

  for (const [route, result] of [
    ["ui-store", ui],
    ["mcp-dispatch", mcp],
    ["workflow-host", wf],
  ] as const) {
    if (result.status !== "ok") throw new Error(`${route} route failed: ${result.message}`);
    const out = result.value as RouteOutcome;
    // Structure: graph under the table, fit linked to its analysis.
    equal(out.spec.type, "graph", `${route}: node type`);
    equal(out.spec.graphType, GRAPH_TYPE, `${route}: graph type`);
    equal(out.spec.parentId, out.tableId, `${route}: graph parented under its table`);
    const opts = out.spec.graphOptions as GraphOptions;
    equal(opts.regAnalysisId, out.analysisId, `${route}: regAnalysisId names the created 4PL analysis`);
    // The patch landed verbatim (the equality below is not vacuous).
    equal(opts.title, "ELISA standard curve", `${route}: title`);
    equal(opts.xLabel, "Concentration (ng/mL)", `${route}: xLabel`);
    equal(opts.yLabel, "Absorbance (450 nm)", `${route}: yLabel`);
    equal(opts.xScale, "log10", `${route}: xScale`);
    equal(opts.yMin, 0, `${route}: yMin`);
    equal(opts.yMax, 3, `${route}: yMax`);
    equal(opts.xyStyle, "points+line", `${route}: xyStyle`);
    equal(opts.regShowLine, true, `${route}: regShowLine`);
    equal(opts.regShowBand, false, `${route}: regShowBand`);
    equal(opts.regShowEquation, false, `${route}: regShowEquation`);
    deepEqual(opts.series, BASE_PATCH.series, `${route}: per-series styles`);
    // Through the production builder: 10 standards × 2 series trace
    // coordinates (unknown rows have no X), of which the X=0 standard
    // is not drawable on the log10 X axis — 18 drawable (Low#75).
    deepEqual(out.plotted.coords, { perSeries: { Y1: 10, Y2: 10 }, total: 20 }, `${route}: trace coordinates`);
    deepEqual(out.plotted.drawable, { perSeries: { Y1: 9, Y2: 9 }, total: 18 }, `${route}: drawable points (log10 drops X=0)`);
    // Normalization really washed the generated ids out.
    deepEqual(collectGeneratedIds(normalizeForCompare(out.spec)), [], `${route}: no raw generated ids survive`);
  }

  const specOf = (r: RouteResult) => (r as { value: RouteOutcome }).value.spec;
  assertRoutesEquivalent("xy-scatter spec from 4PL analysis (explicit patch)", {
    "ui-store": { route: "ui-store", status: "ok", value: specOf(ui) },
    "mcp-dispatch": { route: "mcp-dispatch", status: "ok", value: specOf(mcp) },
    "workflow-host": { route: "workflow-host", status: "ok", value: specOf(wf) },
  });
});

test("defaults-only creation — autocomplete title on every route (seq 759-762)", async () => {
  // Exact current values, pinned:
  //   ui-store:      graphOptions.title === "ELISA fixture 1"
  //                  (createGraph with no options suggests the table
  //                  name; loadAutocompleteTitles defaults on. The
  //                  " 1" is the reducer's nextName numbering, applied
  //                  to the fixture name on every route's table.)
  //   mcp-dispatch:  graphOptions.title === "ELISA fixture 1"
  //                  (executeBuildGraph now consults the autocomplete
  //                  preference — plane B, seq 759-762; this was a
  //                  pinned DIVERGENCE with title "" before that fix)
  //   workflow-host: graphOptions.title === "ELISA fixture 1"
  //                  (a recorded workflow carries the source graph's
  //                  options verbatim, autocomplete title included,
  //                  and run.ts passes them through untouched)
  // The whole defaults-only spec is identical across routes.
  const fx = buildElisaFixture({ includeExclusion: false });
  const recordedTitle = "ELISA fixture 1"; // UI-created defaults graph's title, as recorded

  const ui = await captureRoute("ui-store", async () => {
    const store = headlessStore();
    const tableId = store.createTableWithData("xy", fx.tableData, fx.name);
    const graphId = store.createGraph(tableId, GRAPH_TYPE); // no options: the app-menu path
    return graphSpecOf(store, graphId);
  });
  const mcp = await captureRoute("mcp-dispatch", async () => {
    const store = headlessStore();
    const created = await executeJob(
      { job_id: "l3-defaults-table", project_id: "project-1", action: "create-table", args: fx.mcpCreateTableArgs, status: "queued" },
      store.deps,
    );
    const tableId = (created.result as { table_id: string }).table_id;
    const done = await executeJob(
      {
        job_id: "l3-defaults-graph",
        project_id: "project-1",
        action: "build-graph",
        args: { table_id: tableId, graph_type: GRAPH_TYPE }, // no options
        status: "queued",
      },
      store.deps,
    );
    return graphSpecOf(store, (done.result as { graph_id: string }).graph_id);
  });
  const wf = await captureRoute("workflow-host", async () => {
    // Through the real workflow engine: a recorded graph step carrying
    // the defaults options verbatim (autocomplete title included).
    // run.ts must pass them to the host untouched — hardcoding the
    // title into a direct createGraph call would assert nothing.
    const store = headlessStore();
    const host: WorkflowHost = {
      createTable: async (tableType, data, name) => {
        const nodeId = store.createTableWithData(tableType, data, name ?? fx.name);
        return { nodeId, name: store.state().nodes[nodeId]!.name };
      },
      updateTable: async (nodeId, data) => {
        store.dispatch({ type: "updateTable", id: nodeId, data, label: "Clean" });
      },
      createAnalysis: async () => {
        throw new Error("unused in this check");
      },
      createGraph: async (tableNodeId, graphType, options) => {
        const nodeId = store.createGraph(tableNodeId, graphType, options);
        return { nodeId, name: store.state().nodes[nodeId]!.name };
      },
      createFigure: async () => {
        throw new Error("unused in this check");
      },
      exportFile: async (req) => ({ path: `/tmp/${req.fileName}` }),
    };
    const workflow: Workflow = {
      id: "l3-defaults-graph",
      name: "L3 defaults graph",
      steps: [
        { kind: "import", id: "s1", tableType: "xy" },
        {
          kind: "graph",
          id: "s2",
          table: { source: "import-step", stepId: "s1" },
          graphType: GRAPH_TYPE,
          options: { ...newGraphOptions(GRAPH_TYPE, fx.tableData.errorFormat), title: recordedTitle },
        },
      ],
    };
    const report = await runWorkflow(workflow, host, { inputs: [fx.tableData] });
    equal(report.status, "succeeded", `workflow run flags: ${report.flags.join("; ")}`);
    const graphId = report.steps.find((s) => s.stepId === "s2")!.nodeId!;
    return graphSpecOf(store, graphId);
  });

  if (ui.status !== "ok" || mcp.status !== "ok" || wf.status !== "ok") throw new Error("all routes must succeed");
  const titleOf = (value: unknown) => ((value as Record<string, unknown>).graphOptions as GraphOptions).title;
  equal(titleOf(ui.value), "ELISA fixture 1");
  equal(titleOf(mcp.value), "ELISA fixture 1");
  equal(titleOf(wf.value), "ELISA fixture 1");

  const comparison = compareRoutes("defaults-only xy-scatter spec", {
    "ui-store": ui,
    "mcp-dispatch": mcp,
    "workflow-host": wf,
  });
  equal(comparison.equivalent, true, `defaults-only specs equivalent: ${comparison.diffs.join("; ")}`);
});

main();

