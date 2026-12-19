/// <reference types="node" />
// L5 — cancellation / stale revision + project-switch safety across the
// three async-analysis routes, on the shared ELISA fixture with a
// deferred (stubbed) runner, so the in-flight window is controlled:
//
//   UI store route:   useAnalysis (src/views/analyses/use-analysis.ts) —
//                     the effect cleanup flips `current`, and the return
//                     requires `done.data === data` (the data OBJECT the
//                     run started on). AnalysisView then caches a
//                     successful, unfrozen outcome on the node
//                     (src/views/analyses/analysis-view.tsx). Headless
//                     twin below mirrors those exact lines (source-pinned
//                     in the first test); the store side is the real
//                     reducer.
//   MCP route:        executeJob "run-analysis"
//                     (src/store/mcp-dispatch-analyses.ts) — reads the
//                     parent table's data object, awaits deps.run, then
//                     publish + cacheAnalysisResult. Post-await guards:
//                     isJobCancelled + data-identity freshness
//                     (seq 758: stale outcomes rerun, never land).
//   Workflow route:   runWorkflow (src/workflows/run.ts) through a
//                     WorkflowHost backed by the same headless store
//                     (create node + run + cache, as the interface
//                     contract states). The runner holds its own
//                     LiveTable.data snapshot and stores whatever outcome
//                     the host returns; there is no production host in
//                     src/ today (only test stub hosts), so the host
//                     here is modeled on the store actions, active-tab
//                     dispatch included.
//
// The stub runner fingerprints the data object it was handed (integer
// checksum of the Y cells, in the outcome's first stat row), so
// "ran on the old snapshot" is observable exactly after a mutation.
// Mutation = dispatch updateTable with row 0 / Y1 changed
// "0.0493" -> "9.9999" (fingerprint 398831 -> 498337). updateTable
// itself drops a non-frozen child analysis's cachedResult (Issue 33).
//
// Project switch = the real tabsReducer (src/store/project-tabs.ts):
// activateTab flips activeId only; plain actions route to the ACTIVE
// tab, exactly as the store's actions do.
//
// Run: node --import tsx tests/equiv/l5-stale.ts

import { readFileSync } from "node:fs";
import { buildElisaFixture } from "./fixture";
import {
  assertRoutesEquivalent,
  captureRoute,
  compareRoutes,
  deepEqual,
  equal,
  main,
  ok,
  test,
} from "./harness";
import { normalizeForCompare } from "./normalize";
import { executeJob, type JobDeps } from "../../src/store/mcp-dispatch";
import { createTabsMachine, type TabsAction, type TabsState } from "../../src/store/project-tabs";
import { makeInitialState, reducer, type Action } from "../../src/store/use-project-store";
import { runWorkflow, type WorkflowHost } from "../../src/workflows/run";
import type { Workflow } from "../../src/workflows/types";
import type { AnalysisOutcome, AnalysisParams, AnalysisResult, AnalysisType } from "../../src/stats/types";
import type { ProjectState } from "../../src/store/use-project-store";
import type { TableData } from "../../src/store/types";

const ANALYSIS_TYPE: AnalysisType = "nonlinear-regression";
const PARAMS = { model: "sigmoidal-4pl-logx", y: "Y1" } as unknown as AnalysisParams;

/** Exact pinned values (fixture seed fixed; see header). */
export const FP_BEFORE = 398831;
export const FP_AFTER = 498337;
const MUTATED_CELL = { row: 0, col: 2, value: "9.9999" } as const;

/** Integer checksum of a table's Y cells — the stub outcome carries the
 *  fingerprint of the exact data object the run received. */
function fingerprint(data: TableData): number {
  let total = 0;
  for (const row of data.rows) {
    for (let c = 2; c < row.length; c++) {
      const cell = row[c];
      if (cell == null) continue;
      const n = Number(cell);
      if (Number.isFinite(n)) total += Math.round(n * 10000);
    }
  }
  return total;
}

function mutatedData(data: TableData): TableData {
  return {
    ...data,
    rows: data.rows.map((row, r) =>
      r === MUTATED_CELL.row ? row.map((cell, c) => (c === MUTATED_CELL.col ? MUTATED_CELL.value : cell)) : row,
    ),
  };
}

function fpOfOutcome(outcome: unknown): number | null {
  if (outcome === null || typeof outcome !== "object") return null;
  const stats = (outcome as { stats?: { value?: unknown }[] }).stats;
  const value = stats?.[0]?.value;
  return typeof value === "number" ? value : null;
}

function outcomeFor(testType: AnalysisType, fp: number): AnalysisResult {
  return { testType, stats: [{ label: "fingerprint", value: fp }], groups: [], notes: "l5 stub" };
}

// ── Deferred stub runner (the in-flight window, under test control) ───

interface StubCall {
  testType: AnalysisType;
  data: TableData;
  fp: number;
  resolve: (outcome: AnalysisOutcome) => void;
}

class StubRunner {
  readonly calls: StubCall[] = [];

  readonly run = (testType: AnalysisType, data: TableData, params?: AnalysisParams): Promise<AnalysisOutcome> => {
    void params;
    let release: (outcome: AnalysisOutcome) => void = () => {};
    const promise = new Promise<AnalysisOutcome>((resolve) => {
      release = resolve;
    });
    this.calls.push({ testType, data, fp: fingerprint(data), resolve: release });
    return promise;
  };

  resolveCall(index: number): void {
    const call = this.calls[index];
    if (!call) throw new Error(`no stub call ${index} to resolve`);
    call.resolve(outcomeFor(call.testType, call.fp));
  }
}

const tick = (): Promise<void> => new Promise<void>((resolve) => setTimeout(resolve, 0));

async function flush(): Promise<void> {
  await tick();
  await tick();
}

async function waitForCalls(runner: StubRunner, n: number): Promise<void> {
  for (let i = 0; i < 200 && runner.calls.length < n; i++) await tick();
  if (runner.calls.length < n) {
    throw new Error(`stub run never started (wanted ${n} call(s), got ${runner.calls.length})`);
  }
}

async function settle<T>(promise: Promise<T>, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} did not settle within 5s`)), 5000);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// ── Headless window: real tabsReducer + real project reducer ──────────
// Plain actions route to the active tab (project-tabs.ts default case),
// so a cache dispatch after a tab switch lands in the newly active tab —
// the real store behaviour. Setup in a background tab uses applyToTab.

function tableDataOf(state: ProjectState, id: string): TableData | undefined {
  const node = state.nodes[id];
  return node?.type === "table" ? node.data : undefined;
}

function cachedFpOf(state: ProjectState, id: string): number | null {
  const node = state.nodes[id];
  if (node?.type !== "analysis") return null;
  return fpOfOutcome(node.cachedResult);
}

interface WindowHarness {
  dispatch: (action: Action | TabsAction) => void;
  active: () => ProjectState;
  tabState: (id: string) => ProjectState;
  setupElisa: (tabId: string | null) => { tableId: string; data: TableData };
  setupSecondTab: () => void;
  createAnalysisNode: (parentId: string, params: AnalysisParams) => string;
  mutateTable: (tableId: string) => TableData;
  secondTabSnapshot: () => unknown;
  deps: (runner: StubRunner) => JobDeps;
  published: { analysisId: string; fp: number | null }[];
  cancelled: Set<string>;
}

function windowHarness(): WindowHarness {
  const machine = createTabsMachine({
    makeInitialState,
    reducer,
    uniqueNodeId: (base, nodes) => {
      let id = base;
      let k = 2;
      while (nodes[id]) id = `${base}_${k++}`;
      return id;
    },
  });
  let tabs: TabsState = { tabs: { tabA: makeInitialState() }, order: ["tabA"], activeId: "tabA" };
  let counter = 0;
  const gen = (kind: string) => `${kind}_h${++counter}`;
  const dispatch = (action: Action | TabsAction) => {
    tabs = machine.tabsReducer(tabs, action);
  };
  const active = (): ProjectState => tabs.tabs[tabs.activeId]!;
  const tabState = (id: string): ProjectState => tabs.tabs[id]!;

  const createAnalysisNode = (parentId: string, params: AnalysisParams): string => {
    const id = gen("analysis");
    dispatch({
      type: "create",
      node: { id, type: "analysis", name: "Nonlinear regression", parentId, analysisType: ANALYSIS_TYPE, analysisParams: params },
    });
    return id;
  };

  const h: WindowHarness = {
    dispatch,
    active,
    tabState,
    setupElisa: (tabId) => {
      const fx = buildElisaFixture({ includeExclusion: false });
      const tableId = gen("table");
      const action: Action = { type: "createTable", id: tableId, tableType: "xy", data: fx.tableData, name: fx.name };
      if (tabId) dispatch({ type: "applyToTab", tabId, action });
      else dispatch(action);
      return { tableId, data: fx.tableData };
    },
    setupSecondTab: () => {
      dispatch({ type: "openTab", id: "tabB" });
      dispatch({
        type: "applyToTab",
        tabId: "tabB",
        action: {
          type: "createTable",
          id: "table_b1",
          tableType: "xy",
          data: { columns: ["Title", "X", "Y1"], rows: [["only", "1", "2"]] },
          name: "B table",
        },
      });
      dispatch({ type: "activateTab", id: "tabA" });
    },
    createAnalysisNode,
    mutateTable: (tableId) => {
      const before = tableDataOf(active(), tableId);
      if (!before) throw new Error(`no table ${tableId} in the active tab`);
      const data = mutatedData(before);
      dispatch({ type: "updateTable", id: tableId, data, label: "Edit cell" });
      return data;
    },
    secondTabSnapshot: () => {
      const s = tabState("tabB");
      return normalizeForCompare({
        rootOrder: s.rootOrder,
        nodes: Object.fromEntries(
          Object.entries(s.nodes).map(([id, n]) => [
            id,
            { type: n.type, name: n.name, tableType: n.type === "table" ? n.tableType : undefined, data: n.type === "table" ? n.data : undefined },
          ]),
        ),
      });
    },
    deps: (runner) => ({
      getState: () => {
        const s = active();
        return {
          nodes: s.nodes,
          rootOrder: s.rootOrder,
          childOrder: s.childOrder,
          activeNodeId: s.activeNodeId,
          filePath: s.filePath,
          isDirty: s.isDirty,
          revision: s.revision,
          past: s.past,
          future: s.future,
        };
      },
      cacheAnalysisResult: (id, result) => dispatch({ type: "cacheAnalysisResult", id, result }),
      createAnalysis: (parentId, _type, params) => createAnalysisNode(parentId, params ?? PARAMS),
      run: runner.run,
      publishResult: (analysisId, outcome) => {
        h.published.push({ analysisId, fp: fpOfOutcome(outcome) });
      },
      isJobCancelled: (jobId) => h.cancelled.has(jobId),
    }),
    published: [],
    cancelled: new Set<string>(),
  };
  return h;
}

// ── Route classifications at the moment the in-flight run settles ─────

interface RouteClassification {
  /** Fingerprint of the outcome the caller can see (null = none yet). */
  visibleFp: number | null;
  /** Fingerprint cached on the analysis node in project A (null = none). */
  cachedFp: number | null;
  /** Fingerprint of project A's table data right now. */
  tableFp: number;
}

// ── UI route twin (use-analysis.ts:83-100 + analysis-view.tsx:131) ─────

class UiSession {
  shownFp: number | null = null;
  private alive = true;
  private data: TableData;

  constructor(
    private readonly startRun: (data: TableData) => Promise<AnalysisOutcome>,
    private readonly onCache: (outcome: AnalysisOutcome) => void,
    data: TableData,
  ) {
    this.data = data;
    void this.startRun(data).then((outcome) => this.settle(data, outcome));
  }

  private settle(dataAtStart: TableData, outcome: AnalysisOutcome): void {
    // The hook's double guard: effect cleanup (`current = false`) and the
    // identity check `done.data === data` on return.
    if (!this.alive || this.data !== dataAtStart) return;
    if ("error" in outcome) return;
    this.shownFp = fpOfOutcome(outcome);
    this.onCache(outcome);
  }

  /** Effect re-run after the data object changed: the same session
   *  (component) now points at the new data object and starts a fresh
   *  run, so the identity guard in settle() is what discards the
   *  in-flight outcome — as in the hook, where one `done` state is
   *  guarded by `done.data === data`. */
  restart(data: TableData): UiSession {
    this.data = data;
    this.shownFp = null;
    void this.startRun(data).then((outcome) => this.settle(data, outcome));
    return this;
  }

  /** Unmount (tab switch away / sheet closed). */
  dispose(): void {
    this.alive = false;
  }
}

interface UiScenarioResult {
  classification: RouteClassification;
  eventualShownFp: number | null;
  eventualCachedFp: number | null;
  firstCallFp: number | null;
  secondCallFp: number | null;
  oldSnapshotIntact: boolean;
  /** Low#78 (mutate only): cache fingerprint seeded before the edit. */
  seededCachedFp: number | null;
  /** Low#78 (mutate only): cache fingerprint immediately after the edit. */
  cachedAfterEditFp: number | null;
}

async function runUiScenario(opts: { mutate: boolean; switchTab?: boolean }): Promise<UiScenarioResult> {
  const h = windowHarness();
  const { tableId } = h.setupElisa(null);
  if (opts.switchTab) h.setupSecondTab();
  const analysisId = h.createAnalysisNode(tableId, PARAMS);
  const data0 = tableDataOf(h.active(), tableId)!;
  equal(fingerprint(data0), FP_BEFORE);
  const runner = new StubRunner();
  const onCache = (outcome: AnalysisOutcome) => {
    if (!("error" in outcome)) h.dispatch({ type: "cacheAnalysisResult", id: analysisId, result: outcome });
  };
  const startRun = (data: TableData) => runner.run(ANALYSIS_TYPE, data, PARAMS);

  // Low#78: in the mutate scenario, first complete a warm-up run so a
  // successful result IS cached before the pending run starts. Without
  // the seed, "cache empty after edit" passes even if updateTable
  // stops clearing cached results. `pendingIndex` is the stub-call
  // index of the session's first (pending) run after the warm-up.
  let seededCachedFp: number | null = null;
  let cachedAfterEditFp: number | null = null;
  let pendingIndex = 0;
  if (opts.mutate) {
    const warm = runner.run(ANALYSIS_TYPE, data0, PARAMS);
    await waitForCalls(runner, 1);
    runner.resolveCall(0);
    const warmOutcome = await warm;
    if ("error" in warmOutcome) throw new Error(`warm-up run failed: ${warmOutcome.error}`);
    onCache(warmOutcome);
    seededCachedFp = cachedFpOf(h.active(), analysisId);
    equal(seededCachedFp, FP_BEFORE, "seeded cache exists before the edit");
    pendingIndex = 1;
  }

  const session = new UiSession(startRun, onCache, data0);
  await waitForCalls(runner, pendingIndex + 1);

  let live: UiSession = session;
  if (opts.mutate) {
    const data1 = h.mutateTable(tableId);
    ok(tableDataOf(h.active(), tableId) !== data0, "mutation replaces the data object");
    cachedAfterEditFp = cachedFpOf(h.active(), analysisId);
    equal(cachedAfterEditFp, null, "the edit clears the seeded cache immediately");
    live = session.restart(data1);
    await waitForCalls(runner, pendingIndex + 2);
  } else if (opts.switchTab) {
    h.dispatch({ type: "activateTab", id: "tabB" });
    session.dispose();
  }

  runner.resolveCall(pendingIndex);
  await flush();
  const classification: RouteClassification = {
    visibleFp: live.shownFp,
    cachedFp: cachedFpOf(h.tabState("tabA"), analysisId),
    tableFp: fingerprint(tableDataOf(h.tabState("tabA"), tableId)!),
  };

  let eventualShownFp: number | null = null;
  let eventualCachedFp: number | null = null;
  if (opts.mutate) {
    runner.resolveCall(pendingIndex + 1);
    await flush();
    eventualShownFp = live.shownFp;
    eventualCachedFp = cachedFpOf(h.tabState("tabA"), analysisId);
  }
  return {
    classification,
    eventualShownFp,
    eventualCachedFp,
    firstCallFp: runner.calls[pendingIndex]?.fp ?? null,
    secondCallFp: runner.calls[pendingIndex + 1]?.fp ?? null,
    oldSnapshotIntact: data0.rows[MUTATED_CELL.row]![MUTATED_CELL.col] !== MUTATED_CELL.value,
    seededCachedFp,
    cachedAfterEditFp,
  };
}

// ── MCP route (real executeJob create-analysis + run-analysis) ─────────

interface McpScenarioResult {
  classification: RouteClassification;
  jobFp: number | null;
  publishedFp: number | null;
  cachedAfterMutate: number | null;
  secondTabUnchanged: boolean;
}

async function runMcpScenario(opts: {
  mutate?: boolean;
  switchTab?: boolean;
  cancel?: boolean;
}): Promise<McpScenarioResult> {
  const h = windowHarness();
  const { tableId } = h.setupElisa(null);
  if (opts.switchTab) h.setupSecondTab();
  const runner = new StubRunner();
  const deps = h.deps(runner);

  const created = await settle(
    executeJob(
      {
        job_id: "l5-create",
        project_id: "project-1",
        action: "create-analysis",
        args: { table_id: tableId, analysis_type: ANALYSIS_TYPE, params: PARAMS },
        status: "queued",
      },
      deps,
    ),
    "create-analysis",
  );
  const analysisId = (created.result as { analysis_id: string }).analysis_id;

  const bBefore = opts.switchTab ? h.secondTabSnapshot() : null;
  const bRefBefore = opts.switchTab ? h.tabState("tabB") : null;

  const jobPromise = executeJob(
    { job_id: "l5-run", project_id: "project-1", action: "run-analysis", args: { analysis_id: analysisId }, status: "running" },
    deps,
  );
  await waitForCalls(runner, 1);

  let cachedAfterMutate: number | null = null;
  if (opts.mutate) {
    h.mutateTable(tableId);
    cachedAfterMutate = cachedFpOf(h.tabState("tabA"), analysisId);
  }
  if (opts.cancel) h.cancelled.add("l5-run");
  if (opts.switchTab) h.dispatch({ type: "activateTab", id: "tabB" });

  runner.resolveCall(0);
  // Seq 758: a mid-run mutation makes the MCP route rerun on current
  // data — resolve each rerun call as it appears until the job settles.
  for (let i = 1; i < 8; i++) {
    await flush();
    if (runner.calls.length > i) runner.resolveCall(i);
    else break;
  }
  const done = await settle(jobPromise, "run-analysis");
  const jobFp = fpOfOutcome(done.result);

  return {
    classification: {
      visibleFp: jobFp,
      cachedFp: cachedFpOf(h.tabState("tabA"), analysisId),
      tableFp: fingerprint(tableDataOf(h.tabState("tabA"), tableId)!),
    },
    jobFp,
    publishedFp: h.published[0]?.fp ?? null,
    cachedAfterMutate,
    secondTabUnchanged: opts.switchTab
      ? h.tabState("tabB") === bRefBefore && JSON.stringify(h.secondTabSnapshot()) === JSON.stringify(bBefore)
      : true,
  };
}

// ── Workflow route (real runWorkflow engine, store-backed host) ────────

interface WorkflowScenarioResult {
  classification: RouteClassification;
  stepStatus: string | null;
  hostOutcomeFp: number | null;
  secondTabUnchanged: boolean;
}

async function runWorkflowScenario(opts: {
  mutate?: boolean;
  switchTab?: boolean;
}): Promise<WorkflowScenarioResult> {
  const h = windowHarness();
  const fx = buildElisaFixture({ includeExclusion: false });
  if (opts.switchTab) h.setupSecondTab();
  const runner = new StubRunner();
  const rec: { hostOutcomeFp: number | null; tableId: string | null; analysisId: string | null } = {
    hostOutcomeFp: null,
    tableId: null,
    analysisId: null,
  };
  const host: WorkflowHost = {
    createTable: async (tableType, data, name) => {
      // The host creates through the same active-tab dispatch the UI
      // actions use; capture the id from the pre-dispatch id set.
      const before = new Set(Object.keys(h.active().nodes));
      h.dispatch({ type: "createTable", id: "table_w1", tableType, data, name });
      const createdId = Object.keys(h.active().nodes).find((candidate) => !before.has(candidate)) ?? "table_w1";
      rec.tableId = createdId;
      return { nodeId: createdId, name: name ?? tableType };
    },
    updateTable: async (nodeId, data) => {
      h.dispatch({ type: "updateTable", id: nodeId, data, label: "Workflow clean" });
    },
    createAnalysis: async (tableNodeId, analysisType, params, name) => {
      const id = h.createAnalysisNode(tableNodeId, params);
      rec.analysisId = id;
      const data = tableDataOf(h.active(), tableNodeId)!;
      const outcome = await runner.run(analysisType, data, params);
      rec.hostOutcomeFp = fpOfOutcome(outcome);
      if (!("error" in outcome)) h.dispatch({ type: "cacheAnalysisResult", id, result: outcome });
      return { nodeId: id, name: name ?? "Nonlinear regression", outcome };
    },
    createGraph: async () => {
      throw new Error("graph steps are not exercised in L5");
    },
    createFigure: async () => {
      throw new Error("figure steps are not exercised in L5");
    },
    exportFile: async () => {
      throw new Error("export steps are not exercised in L5");
    },
  };

  const workflow: Workflow = {
    id: "w-l5",
    name: "L5 stale check",
    steps: [
      { kind: "import", id: "imp", tableType: "xy" },
      {
        kind: "analyze",
        id: "an",
        table: { source: "import-step", stepId: "imp" },
        analysisType: ANALYSIS_TYPE,
        params: PARAMS,
        name: "4PL",
      },
    ],
  };

  const bBefore = opts.switchTab ? h.secondTabSnapshot() : null;
  const bRefBefore = opts.switchTab ? h.tabState("tabB") : null;

  const reportPromise = runWorkflow(workflow, host, { inputs: [fx.tableData] });
  await waitForCalls(runner, 1);
  if (opts.mutate) h.mutateTable(rec.tableId!);
  if (opts.switchTab) h.dispatch({ type: "activateTab", id: "tabB" });

  runner.resolveCall(0);
  const report = await settle(reportPromise, "runWorkflow");

  return {
    classification: {
      visibleFp: rec.hostOutcomeFp,
      cachedFp: rec.analysisId ? cachedFpOf(h.tabState("tabA"), rec.analysisId) : null,
      tableFp: fingerprint(tableDataOf(h.tabState("tabA"), rec.tableId!)!),
    },
    stepStatus: report.steps.find((s) => s.stepId === "an")?.status ?? null,
    hostOutcomeFp: rec.hostOutcomeFp,
    secondTabUnchanged: opts.switchTab
      ? h.tabState("tabB") === bRefBefore && JSON.stringify(h.secondTabSnapshot()) === JSON.stringify(bBefore)
      : true,
  };
}

// ── Tests ──────────────────────────────────────────────────────────────

test("source pins: UI identity guard, MCP cancel-only guards, workflow snapshot, tab routing", () => {
  const hook = readFileSync("src/views/analyses/use-analysis.ts", "utf8");
  // Scope to useAnalysis itself: the same strings appear in
  // usePluginAnalysis/useAnalyses, so whole-file pins would stay
  // green if the guard were deleted from useAnalysis alone.
  const hookStart = hook.indexOf("export function useAnalysis(");
  const hookSlice = hook.slice(hookStart, hook.indexOf("export function usePluginAnalysis", hookStart));
  ok(hookStart >= 0 && hookSlice.length > 0, "useAnalysis slice found");
  const shared = readFileSync("src/services/analyses.ts", "utf8");
  ok(hookSlice.includes("sameInputs(done.data, data, done.key, key)") && shared.includes("data === live && key === liveKey"), "useAnalysis returns only the outcome for the current data object");
  ok(hookSlice.includes("current && setDone"), "useAnalysis drops outcomes after effect cleanup");
  ok(hookSlice.includes("current = false"), "useAnalysis cleanup flips current");

  const analyses = readFileSync("src/store/mcp-dispatch-analyses.ts", "utf8");
  const runStart = analyses.indexOf("export async function executeRunAnalysis");
  const runSlice = analyses.slice(runStart, analyses.indexOf("executeFreezeAnalysis", runStart));
  ok(runStart >= 0 && runSlice.includes("isJobCancelled"), "run-analysis checks job cancellation after the await");
  ok(runSlice.includes("cacheAnalysisResult(analysisId, outcome)"), "run-analysis caches the outcome on the node");
  ok(runSlice.includes("checkFreshness"), "run-analysis re-checks data identity after the await (seq 758 fix)");

  const runnerSrc = readFileSync("src/workflows/run.ts", "utf8");
  ok(runnerSrc.includes("outcomeById.set(step.id, created.outcome)"), "workflow runner stores the host outcome verbatim");
  ok(runnerSrc.includes("resolved.table.data"), "workflow runner reads its LiveTable snapshot");

  const tabs = readFileSync("src/store/project-tabs.ts", "utf8");
  const tabSlice = tabs.slice(tabs.indexOf('case "activateTab"'), tabs.indexOf('case "moveTab"'));
  ok(tabSlice.includes("activeId: action.id"), "activateTab flips only activeId");
  ok(!tabSlice.includes("reducer("), "activateTab touches no tab state");
});

test("UI route: a mutation mid-run discards the stale outcome; the fresh run then caches", async () => {
  const r = await runUiScenario({ mutate: true });
  // Low#78: the seeded cache existed before the edit and the edit
  // itself cleared it (asserted in-scenario too) — a no-clear
  // regression now fails instead of passing vacuously.
  equal(r.seededCachedFp, FP_BEFORE);
  equal(r.cachedAfterEditFp, null);
  equal(r.firstCallFp, FP_BEFORE);
  equal(r.secondCallFp, FP_AFTER);
  ok(r.oldSnapshotIntact, "the pre-mutation data object is untouched by the edit");
  deepEqual(r.classification, { visibleFp: null, cachedFp: null, tableFp: FP_AFTER });
  equal(r.eventualShownFp, FP_AFTER);
  equal(r.eventualCachedFp, FP_AFTER);
});

test("FIXED seq 758: MCP run-analysis reruns on current data after a mid-run mutation", async () => {
  // Pre-fix pinned values were job/published/cached = 398831 (stale)
  // against table 498337. Post-fix the stale outcome is neither
  // published nor cached; the job reruns and every surface carries
  // the post-mutation fingerprint 498337.
  const r = await runMcpScenario({ mutate: true });
  equal(r.cachedAfterMutate, null);
  equal(r.jobFp, FP_AFTER);
  equal(r.publishedFp, FP_AFTER);
  deepEqual(r.classification, { visibleFp: FP_AFTER, cachedFp: FP_AFTER, tableFp: FP_AFTER });
});

test("DIVERGENCE: workflow analyze step reports success on the pre-mutation outcome", async () => {
  // Exact current values, pinned (not fixed here — tests only):
  //   host outcome fingerprint:  398831 (pre-mutation data)
  //   node cachedResult fp:      398831 (pre-mutation data)
  //   table fingerprint now:     498337 (post-mutation data)
  //   analyze step status:       "succeeded"
  // Why: the runner's LiveTable holds the import-step input snapshot
  // and stores the host outcome verbatim (outcomeById), and the host
  // caches it without a data-version re-check — same stale-kept class
  // as MCP, unlike the UI hook's identity guard.
  const r = await runWorkflowScenario({ mutate: true });
  equal(r.hostOutcomeFp, FP_BEFORE);
  equal(r.stepStatus, "succeeded");
  deepEqual(r.classification, { visibleFp: FP_BEFORE, cachedFp: FP_BEFORE, tableFp: FP_AFTER });
});

test("no mutation, no switch: all three routes agree (cached fingerprint 398831)", async () => {
  const ui = await captureRoute("ui-store", async () => (await runUiScenario({ mutate: false })).classification);
  const mcp = await captureRoute("mcp-dispatch", async () => (await runMcpScenario({})).classification);
  const wf = await captureRoute("workflow", async () => (await runWorkflowScenario({})).classification);
  assertRoutesEquivalent("unmutated 4PL run classification", { "ui-store": ui, "mcp-dispatch": mcp, workflow: wf });
});

test("cross-route mutation: MCP fixed (fresh), workflow still stale, UI discards-then-reruns", async () => {
  //   mcp-dispatch: { visibleFp: 498337, cachedFp: 498337, tableFp: 498337 }
  //   workflow:     { visibleFp: 398831, cachedFp: 398831, tableFp: 498337 } (seq 759)
  //   ui-store:     { visibleFp: null,   cachedFp: null,   tableFp: 498337 } at settle
  const mcp = await captureRoute("mcp-dispatch", async () => (await runMcpScenario({ mutate: true })).classification);
  const wf = await captureRoute("workflow", async () => (await runWorkflowScenario({ mutate: true })).classification);
  const ui = await captureRoute("ui-store", async () => (await runUiScenario({ mutate: true })).classification);
  for (const [route, result] of [["mcp-dispatch", mcp], ["workflow", wf], ["ui-store", ui]] as const) {
    if (result.status !== "ok") throw new Error(`${route} scenario failed: ${result.message}`);
  }
  deepEqual((mcp as { value: unknown }).value, { visibleFp: FP_AFTER, cachedFp: FP_AFTER, tableFp: FP_AFTER });
  deepEqual((wf as { value: unknown }).value, { visibleFp: FP_BEFORE, cachedFp: FP_BEFORE, tableFp: FP_AFTER });
  deepEqual((ui as { value: unknown }).value, { visibleFp: null, cachedFp: null, tableFp: FP_AFTER });
});

test("MCP cancellation mid-run: outcome returned to the job, but neither published nor cached", async () => {
  // Exact current values: jobFp 398831, publishedFp null, cachedFp null.
  // The isJobCancelled check after the run await returns before publish;
  // the job result still carries the outcome (Rust discards it for a
  // cancelled job, and the drain's cancel handler purges any cache).
  const r = await runMcpScenario({ cancel: true });
  equal(r.jobFp, FP_BEFORE);
  equal(r.publishedFp, null);
  deepEqual(r.classification, { visibleFp: FP_BEFORE, cachedFp: null, tableFp: FP_BEFORE });
});

test("project switch mid-run (MCP): nothing lands in B; A's cache write is lost with the switch", async () => {
  // Exact current values: jobFp 398831, publishedFp 398831, A cachedFp
  // null, B state object identical (reference) and normalized-equal.
  // Why: deps.cacheAnalysisResult dispatches to the ACTIVE tab; after
  // activateTab("tabB") the cache action finds no such analysis node in
  // B and the reducer returns B unchanged. The publish already happened
  // (per-analysis-id map), and the job result still carries the outcome.
  const r = await runMcpScenario({ switchTab: true });
  equal(r.jobFp, FP_BEFORE);
  equal(r.publishedFp, FP_BEFORE);
  equal(r.classification.cachedFp, null);
  equal(r.classification.tableFp, FP_BEFORE);
  ok(r.secondTabUnchanged, "project B is untouched by A's finishing run");
});

test("project switch mid-run (UI): the outcome is discarded on unmount; B untouched, A uncached", async () => {
  const r = await runUiScenario({ mutate: false, switchTab: true });
  equal(r.firstCallFp, FP_BEFORE);
  deepEqual(r.classification, { visibleFp: null, cachedFp: null, tableFp: FP_BEFORE });
});

test("project switch mid-run (workflow): step succeeds on the outcome, but A's cache write lands in B and is lost", async () => {
  // Exact current values: hostOutcomeFp 398831, step "succeeded",
  // A cachedFp null, B unchanged. Same active-tab dispatch as MCP.
  const r = await runWorkflowScenario({ switchTab: true });
  equal(r.hostOutcomeFp, FP_BEFORE);
  equal(r.stepStatus, "succeeded");
  equal(r.classification.cachedFp, null);
  equal(r.classification.tableFp, FP_BEFORE);
  ok(r.secondTabUnchanged, "project B is untouched by A's finishing run");
});

test("DIVERGENCE: cross-route project-switch classifications — MCP and workflow agree, UI discards", async () => {
  // Exact classifications after the switch + settle:
  //   mcp-dispatch: { visibleFp: 398831, cachedFp: null, tableFp: 398831 }
  //   workflow:     { visibleFp: 398831, cachedFp: null, tableFp: 398831 }
  //   ui-store:     { visibleFp: null,   cachedFp: null, tableFp: 398831 }
  const mcp = await captureRoute("mcp-dispatch", async () => (await runMcpScenario({ switchTab: true })).classification);
  const wf = await captureRoute("workflow", async () => (await runWorkflowScenario({ switchTab: true })).classification);
  const ui = await captureRoute("ui-store", async () => (await runUiScenario({ mutate: false, switchTab: true })).classification);
  const comparison = compareRoutes("project-switch classification", {
    "mcp-dispatch": mcp,
    workflow: wf,
    "ui-store": ui,
  });
  equal(comparison.equivalent, false);
  equal(comparison.diffs.length, 1);
  ok(comparison.diffs[0]!.includes("$.value.visibleFp"), `the one diff is the caller-visible outcome: ${comparison.diffs[0]}`);
});

main();




