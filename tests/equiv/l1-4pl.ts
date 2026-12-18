/// <reference types="node" />
// L1: create the ELISA XY table (with the one excluded point), run a
// nonlinear-regression 4PL fit, and read the result — through all
// three routes, each from a fresh headless store:
//
//   UI store:        createTableWithData semantics + a create-analysis
//                    dispatch + runAnalysis + cacheAnalysisResult
//                    (src/store/use-project-store.tsx, src/stats).
//   MCP dispatch:    executeJob create-table (carries the excluded
//                    mark since seq 757) → create-analysis →
//                    run-analysis (src/store/mcp-dispatch*.ts).
//   Workflow host:   runWorkflow import + analyze steps over a host
//                    backed by the same headless store
//                    (src/workflows/run.ts).
//
// Single-series fit: PARAMS selects Y1 only, so the fixture's Y2
// replicate is ballast here — replicate pooling is not under test.
//
// The fit itself is one engine call (runAnalysis) on all routes, so
// fitted values must agree to 1e-9 relative. Upstream, MCP
// create-table used to drop `excluded` (seq 757), so a bare MCP
// create-table fitted the excluded point too (N=10, EC50 3.121 vs
// UI N=9, EC50 3.164); the second test pins that bare-create parity
// now holds at the exact with-exclusion values.
//
// Run: node --import tsx tests/equiv/l1-4pl.ts

import { createTableOperation } from "../../src/services/tables";
import { prepareAnalysis, runPreparedAnalysis } from "../../src/services/analyses";
import { buildElisaFixture, EXPECTED_4PL, EXCLUDED_POINT, UNKNOWN_TRUTH } from "./fixture";
import {
  assertRoutesEquivalent,
  captureRoute,
  compareRoutes,
  deepClose,
  deepEqual,
  equal,
  ok,
  runAll,
  test,
  type RouteResult,
} from "./harness";
import { executeJob, type JobDeps } from "../../src/store/mcp-dispatch";
import { makeInitialState, reducer } from "../../src/store/use-project-store";
import { runAnalysis, analysisTitle } from "../../src/stats";
import { setPackageRepo, startR } from "../../src/stats/webr";
import { runWorkflow, type Workflow, type WorkflowHost } from "../../src/workflows";
import { createProductionWorkflowHost } from "../../src/store/workflow-host";
import { infoSheetsOf } from "../../src/lib/info-sheets";
import type { AnalysisOutcome, AnalysisParams, AnalysisType } from "../../src/stats/types";
import type { TableData, TableType } from "../../src/store/types";
import { fileURLToPath } from "node:url";
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";

// The stats engine (webR) boots the way tests/checks.ts and
// tests/reference.ts boot it: the bundled webr-repo/ served on
// localhost for package installs, then startR on the installed webR.
const REPO_DIR = fileURLToPath(new URL("../../webr-repo/", import.meta.url));
const repoServer = createServer((req, res) => {
  const path = decodeURIComponent((req.url ?? "").split("?")[0]).replace(/^\/+/, "");
  const file = resolve(REPO_DIR, path);
  if (!path || !file.startsWith(REPO_DIR) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, { "Content-Type": "text/plain" });
  res.end(readFileSync(file));
});
await new Promise<void>((r) => repoServer.listen(0, "127.0.0.1", r));
setPackageRepo(`http://127.0.0.1:${(repoServer.address() as { port: number }).port}`, { allowCdnFallback: false });
await startR(fileURLToPath(new URL("../../node_modules/webr/dist/", import.meta.url)), { timeoutMs: 120000 });

const PARAMS: AnalysisParams = { y: "Y1", model: "sigmoidal-4pl-x", interpolate: true };
/** Fresh params per route: a shared object would let one route's
 *  in-place mutation contaminate the others and make params equality
 *  a same-reference tautology. */
const params = (): AnalysisParams => structuredClone(PARAMS);
const ANALYSIS_TYPE: AnalysisType = "nonlinear-regression";

// ── Headless store (synchronous twins of the store actions) ───────────

function headlessStore() {
  let s = makeInitialState();
  let n = 0;
  const gen = (t: string) => `${t}_h${++n}`;
  const dispatch = (action: Parameters<typeof reducer>[1]) => {
    s = reducer(s, action);
  };
  const neverUnused = (): never => {
    throw new Error("unused in this check");
  };
  const createTableWithData = (tableType: TableType, data: TableData, name: string) => {
    dispatch(createTableOperation(gen("table"), tableType, data, name));
  };
  const createAnalysisNode = (parentId: string, analysisType: AnalysisType, analysisParams?: AnalysisParams): string => {
    const id = gen("analysis");
    dispatch({
      type: "create",
      node: {
        id,
        type: "analysis",
        name: analysisTitle(analysisType, analysisParams),
        parentId,
        analysisType,
        analysisParams,
      },
    });
    return id;
  };
  const cacheAnalysisResult = (id: string, result: Extract<AnalysisOutcome, { testType: string }>) => {
    dispatch({ type: "cacheAnalysisResult", id, result });
  };
  const createdTableId = (before: Set<string>) => {
    const id = s.rootOrder.find((candidate) => !before.has(candidate));
    if (!id) throw new Error("no table was created");
    return id;
  };
  const tableNode = (id: string) => {
    const node = s.nodes[id];
    if (!node || node.type !== "table") throw new Error(`no table with id ${id}`);
    return node;
  };
  const analysisNode = (id: string) => {
    const node = s.nodes[id];
    if (!node || node.type !== "analysis") throw new Error(`no analysis with id ${id}`);
    return node;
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
    createGraph: neverUnused,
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
  return {
    state: () => s,
    dispatch,
    createTableWithData,
    createAnalysisNode,
    cacheAnalysisResult,
    createdTableId,
    tableNode,
    analysisNode,
    actions,
  };
}

type Store = ReturnType<typeof headlessStore>;

function mcpDeps(store: Store, published: { id: string; outcome: unknown }[]): JobDeps {
  return {
    getState: () => ({
      nodes: store.state().nodes,
      rootOrder: store.state().rootOrder,
      childOrder: store.state().childOrder,
      activeNodeId: store.state().activeNodeId,
      filePath: store.state().filePath,
      isDirty: store.state().isDirty,
      revision: store.state().revision,
      past: store.state().past,
      future: store.state().future,
    }),
    cacheAnalysisResult: (id, result) => {
      if (!("error" in result)) store.dispatch({ type: "cacheAnalysisResult", id, result });
    },
    publishResult: async (id, outcome) => {
      published.push({ id, outcome });
    },
    createAnalysis: (parentId, analysisType, analysisParams) =>
      store.createAnalysisNode(parentId, analysisType, analysisParams),
    actions: store.actions,
  };
}

// ── Route runners: fresh store → create table → 4PL fit → read back ───

interface RouteRun {
  outcome: AnalysisOutcome;
  /** The result persisted on the analysis node (cachedResult). */
  persisted: unknown;
  excluded: string[] | undefined;
  analysisType: string | undefined;
  analysisParams: unknown;
  tableType: string | undefined;
}

/** The common RouteRun shape, without route-specific extras. */
function stripRoute(result: RouteResult): RouteResult {
  if (result.status !== "ok") return result;
  const run = result.value as RouteRun;
  return {
    route: result.route,
    status: "ok",
    value: {
      outcome: run.outcome,
      persisted: run.persisted,
      excluded: run.excluded,
      analysisType: run.analysisType,
      analysisParams: run.analysisParams,
      tableType: run.tableType,
    },
  };
}

function readBack(store: Store, tableId: string, analysisId: string, outcome: AnalysisOutcome): RouteRun {
  const table = store.tableNode(tableId);
  const analysis = store.analysisNode(analysisId);
  return {
    outcome,
    persisted: analysis.cachedResult ?? null,
    excluded: table.data?.excluded,
    analysisType: analysis.analysisType,
    analysisParams: analysis.analysisParams ?? null,
    tableType: table.tableType,
  };
}

/** Run the fit the way the analysis view does, then persist it. */
async function runAndCache(store: Store, tableId: string, analysisId: string): Promise<AnalysisOutcome> {
  const data = store.tableNode(tableId).data!;
  const outcome = await runPreparedAnalysis(ANALYSIS_TYPE, data, prepareAnalysis(ANALYSIS_TYPE, params(), []).params, runAnalysis);
  if (!("error" in outcome)) store.cacheAnalysisResult(analysisId, outcome);
  return outcome;
}

async function runUiRoute(): Promise<RouteRun> {
  const fx = buildElisaFixture();
  const store = headlessStore();
  const before = new Set(store.state().rootOrder);
  store.createTableWithData("xy", fx.tableData, fx.name);
  const tableId = store.createdTableId(before);
  const analysisId = store.createAnalysisNode(tableId, ANALYSIS_TYPE, params());
  const outcome = await runAndCache(store, tableId, analysisId);
  return readBack(store, tableId, analysisId, outcome);
}

async function runMcpRoute(): Promise<RouteRun & { published: unknown }> {
  const fx = buildElisaFixture();
  const store = headlessStore();
  const published: { id: string; outcome: unknown }[] = [];
  const deps = mcpDeps(store, published);
  const job = (jobId: string, action: string, args: unknown) =>
    executeJob({ job_id: jobId, project_id: "project-1", action, args, status: "queued" }, deps);
  const made = await job("l1-mcp-create-table", "create-table", fx.mcpCreateTableArgs);
  const tableId = (made.result as { table_id: string }).table_id;
  const created = await job("l1-mcp-create-analysis", "create-analysis", {
    table_id: tableId,
    analysis_type: ANALYSIS_TYPE,
    params: params(),
  });
  const analysisId = (created.result as { analysis_id: string }).analysis_id;
  const done = await job("l1-mcp-run-analysis", "run-analysis", { analysis_id: analysisId });
  const outcome = done.result as AnalysisOutcome;
  const run = readBack(store, tableId, analysisId, outcome);
  equal(published.length, 1, "run-analysis publishes exactly one result");
  equal(published[0]!.id, analysisId);
  return { ...run, published: published[0]!.outcome };
}

/** The production WorkflowHost (src/store/workflow-host.ts) wired to
 *  the headless store — the same host the UI and MCP workflow routes
 *  run, not a test fake (M11). The wrapper only records the returned
 *  outcome (Low#77) and caches it on the node, as the analysis view
 *  does; creation, constant resolution, drift checks, and the run
 *  itself are the production host's. */
function workflowHost(store: Store, recordOutcome?: (outcome: AnalysisOutcome) => void): WorkflowHost {
  const never = (what: string) => (): never => {
    throw new Error(`${what} is unused in this lane`);
  };
  const host = createProductionWorkflowHost({
    getSheets: () => infoSheetsOf(store.state().nodes, store.state().rootOrder),
    createTableWithData: (tableType, data, name) => {
      const before = new Set(store.state().rootOrder);
      store.createTableWithData(tableType, data, name);
      return store.createdTableId(before);
    },
    getNode: (id) => store.state().nodes[id],
    updateTable: (id, data, label) => store.dispatch({ type: "updateTable", id, data, label }),
    createAnalysis: (parentId, analysisType, params) => store.createAnalysisNode(parentId, analysisType, params),
    renameNode: (id, name) => store.dispatch({ type: "rename", id, name }),
    createGraph: never("createGraph"),
    createFigure: never("createFigure"),
    updateFigure: never("updateFigure"),
  });
  return {
    ...host,
    createAnalysis: async (tableNodeId, analysisType, params, name) => {
      const created = await host.createAnalysis(tableNodeId, analysisType, params, name);
      if (!("error" in created.outcome)) store.cacheAnalysisResult(created.nodeId, created.outcome);
      recordOutcome?.(created.outcome);
      return created;
    },
  };
}

async function runWorkflowRoute(): Promise<RouteRun & { reportStatus: string }> {
  const fx = buildElisaFixture();
  const store = headlessStore();
  const workflow: Workflow = {
    id: "l1-4pl",
    name: "L1 4PL",
    steps: [
      { kind: "import", id: "s1", tableType: "xy", sourceName: fx.name },
      {
        kind: "analyze",
        id: "s2",
        table: { source: "import-step", stepId: "s1" },
        analysisType: ANALYSIS_TYPE,
        params: params(),
        bindings: { y: { role: "y", index: 0 } },
      },
    ],
  };
  // Low#77: the outcome comes from what the host RETURNED to the
  // engine, recorded at the createAnalysis boundary — not from the
  // persisted cache (readBack still reads `persisted` from the node,
  // so a host returning B while persisting A now diverges).
  let returnedOutcome: AnalysisOutcome | undefined;
  const report = await runWorkflow(workflow, workflowHost(store, (o) => { returnedOutcome = o; }), { inputs: [fx.workflowHostArgs.data] });
  equal(report.status, "succeeded", `workflow run succeeds (flags: ${report.flags.join("; ")})`);
  const importStep = report.steps.find((s) => s.stepId === "s1")!;
  const analyzeStep = report.steps.find((s) => s.stepId === "s2")!;
  const tableId = importStep.nodeId!;
  const analysisId = analyzeStep.nodeId!;
  if (returnedOutcome === undefined) throw new Error("workflow host returned no analysis outcome");
  return { ...readBack(store, tableId, analysisId, returnedOutcome), reportStatus: report.status };
}

// ── Reading the fit ─────────────────────────────────────────────────────

function okOutcome(run: RouteRun): Extract<AnalysisOutcome, { testType: string }> {
  if ("error" in run.outcome) throw new Error(`route fit failed: ${run.outcome.error}`);
  return run.outcome;
}

function coefficient(run: RouteRun, term: string): number {
  const found = okOutcome(run).coefficients?.find((c) => c.term === term);
  if (!found || found.estimate == null) throw new Error(`no coefficient “${term}” in fit`);
  return found.estimate;
}

/** The headline 4PL numbers, by term/label name, for exact pinning. */
function fitSummary(run: RouteRun) {
  const out = okOutcome(run);
  const stat = (label: string): number | null | undefined => {
    const rows = [...(out.stats ?? []), ...((out.fit?.rows ?? []) as { label: string; values?: (number | null)[] }[])];
    const row = rows.find((r) => r.label === label) as { value?: number | null; values?: (number | null)[] } | undefined;
    return row ? (row.value !== undefined ? row.value : row.values?.[0]) : undefined;
  };
  return {
    Bottom: coefficient(run, "Bottom"),
    Top: coefficient(run, "Top"),
    EC50: coefficient(run, "EC50"),
    HillSlope: coefficient(run, "Hill slope"),
    N: stat("N") ?? null,
    df: stat("Degrees of freedom") ?? null,
  };
}

// ── Pinned exact values (observed from runAnalysis on this fixture) ────
// The sigmoidal-4pl-x fit converges to the descending parameterization
// (Bottom > Top, negative Hill slope) — the same curve, names swapped
// in sign. The pins record the engine's actual coefficients.

const PINNED_WITH_EXCLUSION = {
  Bottom: 2.5296875166814194,
  Top: 0.04677358050278239,
  EC50: 3.164059878689575,
  HillSlope: -1.0674763136867234,
  N: 9,
  df: 5,
};

// ── Tests ───────────────────────────────────────────────────────────────

test("4PL fit agrees across UI store, MCP dispatch, and workflow routes (exclusion applied on every route)", async () => {
  const ui = await captureRoute("ui-store", () => runUiRoute());
  const mcp = await captureRoute("mcp-dispatch", () => runMcpRoute());
  const wf = await captureRoute("workflow", () => runWorkflowRoute());
  // Compare the common RouteRun shape only (each route also returns
  // route-specific extras asserted separately below).
  const byRoute: Record<string, RouteResult> = {
    "ui-store": stripRoute(ui),
    "mcp-dispatch": stripRoute(mcp),
    workflow: stripRoute(wf),
  };
  for (const [route, result] of Object.entries(byRoute)) {
    if (result.status !== "ok") throw new Error(`${route} route failed: ${result.status === "error" ? result.message : ""}`);
    const run = result.value as RouteRun;
    okOutcome(run);
    deepEqual(run.excluded, [EXCLUDED_POINT.key]);
    equal(run.tableType, "xy");
    equal(run.analysisType, "nonlinear-regression");
    // The result persisted on the node is the result the route returned.
    deepEqual(run.persisted, run.outcome);
  }
  // MCP published exactly the outcome it returned (asserted in the runner).
  if (mcp.status === "ok") deepEqual((mcp.value as RouteRun & { published: unknown }).published, (mcp.value as RouteRun).outcome);
  if (wf.status === "ok") equal((wf.value as RouteRun & { reportStatus: string }).reportStatus, "succeeded");
  assertRoutesEquivalent("4PL fit with exclusion", byRoute);

  // The fit recovers the fixture's known 4PL truth (sanity bounds, not
  // the pin — the pin is the cross-route equality above plus the
  // exact-value divergence test below).
  const run = (ui as { value: RouteRun }).value;
  const summary = fitSummary(run);
  // Orientation-agnostic truth checks: the engine's 4PL-x fit lands on
  // the descending parameterization (Bottom≈Top-truth, Top≈Bottom-truth,
  // HillSlope≈−truth), which is the identical curve.
  const low = Math.min(summary.Bottom, summary.Top);
  const high = Math.max(summary.Bottom, summary.Top);
  ok(Math.abs(low - EXPECTED_4PL.bottom) < 0.05, `low asymptote ≈ ${EXPECTED_4PL.bottom}, got ${low}`);
  ok(Math.abs(high - EXPECTED_4PL.top) < 0.15, `high asymptote ≈ ${EXPECTED_4PL.top}, got ${high}`);
  ok(Math.abs(summary.EC50 - EXPECTED_4PL.ec50) / EXPECTED_4PL.ec50 < 0.1, `EC50 ≈ ${EXPECTED_4PL.ec50}, got ${summary.EC50}`);
  ok(Math.abs(Math.abs(summary.HillSlope) - EXPECTED_4PL.hillSlope) < 0.25, `|HillSlope| ≈ ${EXPECTED_4PL.hillSlope}, got ${summary.HillSlope}`);
  // Interpolated unknowns land near their true concentrations.
  const interpolated = okOutcome(run).interpolated ?? [];
  equal(interpolated.length, UNKNOWN_TRUTH.length);
  interpolated.forEach((row, i) => {
    const truth = UNKNOWN_TRUTH[i]!.concentration;
    ok(row.x != null && Math.abs(row.x - truth) / truth < 0.35, `unknown ${UNKNOWN_TRUTH[i]!.name}: interpolated ${row.x} vs truth ${truth}`);
  });
});

test("bare MCP create-table carries the exclusion, so its 4PL fit matches the UI at 1e-9 (seq 757)", async () => {
  // Exact values, pinned: both routes excluded ["4,2"], N 9, df 5,
  // coefficients PINNED_WITH_EXCLUSION. Before seq 757 the MCP route
  // had excluded undefined, N 10, df 6, EC50 3.1205448574400534.
  const ui = await captureRoute("ui-store", () => runUiRoute());
  const mcp = await captureRoute("mcp-dispatch", () => runMcpRoute());
  if (ui.status !== "ok" || mcp.status !== "ok") throw new Error("both routes must run the fit");
  const uiRun = ui.value as RouteRun;
  const mcpRun = mcp.value as RouteRun;
  okOutcome(uiRun);
  okOutcome(mcpRun);
  deepEqual(uiRun.excluded, ["4,2"]);
  deepEqual(mcpRun.excluded, ["4,2"]);
  deepClose(fitSummary(uiRun), PINNED_WITH_EXCLUSION, { relTol: 1e-9, message: "ui-store fit summary pin" });
  deepClose(fitSummary(mcpRun), PINNED_WITH_EXCLUSION, { relTol: 1e-9, message: "mcp-dispatch bare-create fit summary pin" });

  const comparison = compareRoutes("4PL fit, MCP bare create-table vs UI store", {
    "ui-store": stripRoute(ui),
    "mcp-dispatch": stripRoute(mcp),
  });
  // Sweep-int resolution: seq 757 (on main) fixed the bare-create
  // divergence sweep-125 pinned — routes now agree, as this test's
  // title states; the sweep's equivalent=false pin is obsolete here.
  equal(comparison.equivalent, true);
});

// Exit explicitly (as tests/checks.ts does): the repo server and the
// webR worker would otherwise keep the event loop alive.
runAll().then((failures) => {
  repoServer.close();
  process.exitCode = failures > 0 ? 1 : 0;
  process.exit(process.exitCode);
});


