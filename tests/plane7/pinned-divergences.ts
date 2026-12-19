/// <reference types="node" />
// Plane 7 lane C — pinned-divergence production fixes.
//
// Inventory on base origin/main c122cf5d (verified by running the
// equiv lanes; see PR body):
//   FIXED on main (regression re-pins below): seq 758 MCP stale rerun,
//     seq 760 canonical missing-id messages, 500 ms debounce reads
//     fresh state at fire + immediate post-job publish, L0 excluded
//     carry (757), L3 defaults-title parity (761).
//   PRODUCT-DECISION pinned (no semantics change here): UI reducer
//     silent refusal for missing-parent creates (L4 case 1 UI half),
//     tab-switch "gone" legacy publish/cache-loss (seq 758's own
//     documented behaviour; L5 lane pins it behaviourally).
//   TRUE REMAINING DIVERGENCE, fixed by this lane: the production
//     workflow host (src/store/workflow-host.ts) never implemented
//     the engine's opt-in readTableData verification surface, so on
//     the real MCP/in-app workflow route a mid-run table mutation
//     still reported success on the pre-mutation outcome (the L5
//     DIVERGENCE, masked there by a test host without readTableData),
//     a refused clean still reported "Cleaned", and a phantom import
//     still reported success. These pins drive the REAL production
//     host over a headless reducer store: FAIL on base, PASS head.
//
// Run: node --import tsx tests/plane7/pinned-divergences.ts

import { readFileSync } from "node:fs";
import { executeJob, type JobDeps } from "../../src/store/mcp-dispatch";
import {
  createProductionWorkflowHost,
  type WorkflowHostDeps,
} from "../../src/store/workflow-host";
import { makeInitialState, reducer, type Action } from "../../src/store/use-project-store";
import { runWorkflow } from "../../src/workflows/run";
import type { Workflow } from "../../src/workflows/types";
import type { TableData, TableType } from "../../src/store/types";
import type { AnalysisOutcome, AnalysisParams, AnalysisType } from "../../src/stats/types";

let failures = 0;
let checks = 0;
function check(name: string, cond: boolean, detail = ""): void {
  checks++;
  if (cond) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

const tick = (): Promise<void> => new Promise<void>((r) => setTimeout(r, 0));
async function flush(): Promise<void> {
  await tick();
  await tick();
}

// ── Headless reducer store ─────────────────────────────────────────────

function headlessStore() {
  let s = makeInitialState();
  let n = 0;
  const gen = (t: string) => `${t}_h${String(++n).padStart(7, "0")}`;
  const dispatch = (action: Action) => {
    s = reducer(s, action);
  };
  const tableData = (id: string): TableData | undefined => {
    const node = s.nodes[id];
    return node?.type === "table" ? node.data : undefined;
  };
  return { state: () => s, dispatch, gen, tableData };
}
type Store = ReturnType<typeof headlessStore>;

const XY: TableData = {
  columns: ["Title", "X", "Y1"],
  rows: [
    ["r1", "1", "10"],
    ["", "", ""],
    ["r3", "3", "30"],
  ],
};
const MUTATED: TableData = {
  ...XY,
  rows: XY.rows.map((r, i) => (i === 0 ? [r[0], r[1], "99"] : r)),
};

/** Integer fingerprint of Y cells (the L5 trick): which snapshot a
 *  stub outcome ran on stays observable after a mutation. */
function fingerprint(data: TableData): number {
  let total = 0;
  for (const row of data.rows) {
    for (let c = 2; c < row.length; c++) {
      const cell = row[c];
      if (cell == null) continue;
      const v = Number(cell);
      if (Number.isFinite(v)) total += Math.round(v * 10000);
    }
  }
  return total;
}
const FP_BEFORE = fingerprint(XY);
const FP_AFTER = fingerprint(MUTATED);

function outcomeFor(fp: number): AnalysisOutcome {
  return { testType: "compare-two-groups", stats: [{ label: "fingerprint", value: fp }], groups: [], notes: "plane7 stub" };
}

// ── Production-host deps over the headless store ───────────────────────

interface HostOpts {
  /** Refuse the create dispatch (model a phantom create). */
  applyCreate?: boolean;
  /** Refuse the update dispatch (model a refused/frozen write). */
  applyUpdate?: boolean;
  /** Deferred runner: the test resolves each call by hand. */
  deferred?: boolean;
}

function productionDeps(store: Store, opts: HostOpts = {}) {
  const applyCreate = opts.applyCreate ?? true;
  const applyUpdate = opts.applyUpdate ?? true;
  let lastTableId = "";
  const runCalls: { fp: number }[] = [];
  let release: (o: AnalysisOutcome) => void = () => {};
  let started: () => void = () => {};
  const runStarted = new Promise<void>((r) => {
    started = r;
  });
  const pending = new Promise<AnalysisOutcome>((r) => {
    release = r;
  });
  const deps: WorkflowHostDeps = {
    createTableWithData: (tableType: TableType, data: TableData, name: string) => {
      const id = store.gen("table");
      lastTableId = id;
      if (applyCreate) store.dispatch({ type: "createTable", id, tableType, data, name });
      return id;
    },
    getNode: (id) => store.state().nodes[id],
    updateTable: (id, data, label) => {
      if (applyUpdate) store.dispatch({ type: "updateTable", id, data, label });
    },
    createAnalysis: (parentId, analysisType, params) => {
      const id = store.gen("analysis");
      store.dispatch({
        type: "create",
        node: {
          id,
          type: "analysis",
          name: "Analysis",
          parentId,
          analysisType,
          analysisParams: params,
        },
      });
      return id;
    },
    renameNode: (id, name) => store.dispatch({ type: "rename", id, name }),
    createGraph: () => store.gen("graph"),
    createFigure: () => store.gen("figure"),
    updateFigure: () => {},
    runAnalysis: async (_type: AnalysisType, data: TableData, _params: AnalysisParams) => {
      runCalls.push({ fp: fingerprint(data) });
      started();
      return opts.deferred ? pending : outcomeFor(fingerprint(data));
    },
  };
  return {
    deps,
    runCalls,
    runStarted,
    resolveRun: (o: AnalysisOutcome) => release(o),
    createdTableId: () => lastTableId,
  };
}

const ANALYZE_WF: Workflow = {
  id: "p7-stale",
  name: "P7 stale",
  steps: [
    { kind: "import", id: "s1", tableType: "xy", sourceName: "plate" },
    {
      kind: "analyze",
      id: "s2",
      table: { source: "import-step", stepId: "s1" },
      analysisType: "compare-two-groups",
      params: {},
    },
  ],
};

const CLEAN_WF: Workflow = {
  id: "p7-clean",
  name: "P7 clean",
  steps: [
    { kind: "import", id: "s1", tableType: "xy", sourceName: "plate" },
    {
      kind: "clean",
      id: "s2",
      table: { source: "import-step", stepId: "s1" },
      ops: [{ op: "drop-empty-rows" }],
    },
  ],
};

// ── Fix pins: production host verification (FAIL base -> PASS head) ────

async function testProductionStaleDiscarded(): Promise<void> {
  const store = headlessStore();
  const { deps, runStarted, resolveRun, createdTableId } = productionDeps(store, { deferred: true });
  const host = createProductionWorkflowHost(deps);
  const reportPromise = runWorkflow(ANALYZE_WF, host, { inputs: [XY] });
  await runStarted;
  const tableId = createdTableId();
  check("759/prod setup: import created the workflow table", tableId !== "" && store.tableData(tableId) === XY, tableId);
  store.dispatch({ type: "updateTable", id: tableId, data: MUTATED, label: "Edit cell" });
  resolveRun(outcomeFor(FP_BEFORE)); // outcome computed on the pre-mutation snapshot
  const report = await reportPromise;
  const step = report.steps.find((s) => s.stepId === "s2");
  check(
    "759/prod: mid-run mutation fails the analyze step as stale (not success on the old outcome)",
    // #373 M8 (dc905057): host-side data-drift discard copy preempts the
    // runner's stale-table message on the production route.
    step?.status === "failed" && (step.message ?? "").includes("analysis inputs changed during execution. The stale result was discarded"),
    `status=${step?.status} message=${step?.message}`,
  );
  check("759/prod: report is completed-with-failures", report.status === "completed-with-failures", report.status);
}

async function testProductionFreshSucceeds(): Promise<void> {
  const store = headlessStore();
  const { deps } = productionDeps(store);
  const host = createProductionWorkflowHost(deps);
  const report = await runWorkflow(ANALYZE_WF, host, { inputs: [XY] });
  const step = report.steps.find((s) => s.stepId === "s2");
  check("759/prod control: unmutated run still succeeds", step?.status === "succeeded", `status=${step?.status} ${step?.message}`);
}

async function testProductionCleanRefusedFails(): Promise<void> {
  const store = headlessStore();
  const { deps } = productionDeps(store, { applyUpdate: false });
  const host = createProductionWorkflowHost(deps);
  const report = await runWorkflow(CLEAN_WF, host, { inputs: [XY] });
  const step = report.steps.find((s) => s.stepId === "s2");
  check(
    "759/prod: a clean whose write never landed fails instead of reporting Cleaned",
    step?.status === "failed" && (step.message ?? "").includes("did not apply"),
    `status=${step?.status} message=${step?.message}`,
  );
}

async function testProductionCleanApplied(): Promise<void> {
  const store = headlessStore();
  const { deps, createdTableId } = productionDeps(store);
  const host = createProductionWorkflowHost(deps);
  const report = await runWorkflow(CLEAN_WF, host, { inputs: [XY] });
  const step = report.steps.find((s) => s.stepId === "s2");
  check("759/prod control: an applied clean succeeds", step?.status === "succeeded", `status=${step?.status} ${step?.message}`);
  const tableId = createdTableId();
  check("762/prod: the clean lands under the engine label", store.state().past.at(-1)?.label === "Workflow clean", store.state().past.at(-1)?.label);
  check("759/prod control: empty row dropped", store.tableData(tableId)?.rows.length === 2, String(store.tableData(tableId)?.rows.length));
}

async function testProductionPhantomImportFails(): Promise<void> {
  const store = headlessStore();
  const { deps } = productionDeps(store, { applyCreate: false });
  const host = createProductionWorkflowHost(deps);
  const wf: Workflow = {
    id: "p7-import",
    name: "P7 import",
    steps: [{ kind: "import", id: "s1", tableType: "xy", sourceName: "plate" }],
  };
  const report = await runWorkflow(wf, host, { inputs: [XY] });
  const step = report.steps.find((s) => s.stepId === "s1");
  check(
    "759/prod: a phantom import (node never appeared) fails the step",
    step?.status === "failed" && (step.message ?? "").includes("did not create"),
    `status=${step?.status} message=${step?.message}`,
  );
}

// ── Regression re-pins: already fixed on main (pass base + head) ───────

async function testMcpStaleRerun758(): Promise<void> {
  const store = headlessStore();
  const tableId = store.gen("table");
  store.dispatch({ type: "createTable", id: tableId, tableType: "xy", data: XY, name: "T" });
  const analysisId = store.gen("analysis");
  store.dispatch({
    type: "create",
    node: {
      id: analysisId,
      type: "analysis",
      name: "Analysis",
      parentId: tableId,
      analysisType: "compare-two-groups",
      analysisParams: {},
    },
  });
  const calls: { fp: number; resolve: (o: AnalysisOutcome) => void }[] = [];
  let started: () => void = () => {};
  const runStarted = new Promise<void>((r) => {
    started = r;
  });
  const deps: JobDeps = {
    getState: () => {
      const s = store.state();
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
    cacheAnalysisResult: (id, result) => store.dispatch({ type: "cacheAnalysisResult", id, result }),
    run: (_type, data) =>
      new Promise<AnalysisOutcome>((resolve) => {
        calls.push({ fp: fingerprint(data), resolve });
        started();
      }),
  };
  const jobPromise = executeJob(
    { job_id: "p7-run", project_id: "project-1", action: "run-analysis", args: { analysis_id: analysisId }, status: "queued" },
    deps,
  );
  await runStarted;
  store.dispatch({ type: "updateTable", id: tableId, data: MUTATED, label: "Edit cell" });
  calls[0]!.resolve(outcomeFor(calls[0]!.fp));
  // Seq 758 reruns on current data: resolve each rerun as it appears.
  for (let i = 1; i < 4; i++) {
    await flush();
    if (calls.length > i) calls[i]!.resolve(outcomeFor(calls[i]!.fp));
    else break;
  }
  const done = await jobPromise;
  const jobFp = (done.result as { stats?: { value?: unknown }[] }).stats?.[0]?.value;
  const cached = store.state().nodes[analysisId];
  const cachedFp =
    cached?.type === "analysis"
      ? (cached.cachedResult as { stats?: { value?: unknown }[] } | undefined)?.stats?.[0]?.value
      : undefined;
  check("758: MCP job reruns and reports the post-mutation fingerprint", jobFp === FP_AFTER, `jobFp=${jobFp} want ${FP_AFTER}`);
  check("758: MCP node caches the post-mutation outcome", cachedFp === FP_AFTER, `cachedFp=${cachedFp}`);
}

async function testMissingNodeCanonical760(): Promise<void> {
  const store = headlessStore();
  const deps: JobDeps = {
    getState: () => {
      const s = store.state();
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
    cacheAnalysisResult: () => {},
  };
  let createMsg = "";
  try {
    await executeJob(
      {
        job_id: "p7-missing-table",
        project_id: "project-1",
        action: "create-analysis",
        args: { table_id: "table_40404040", analysis_type: "compare-two-groups", params: {} },
        status: "queued",
      },
      deps,
    );
  } catch (err) {
    createMsg = err instanceof Error ? err.message : String(err);
  }
  check(
    "760: MCP missing-table throw is the canonical core",
    createMsg === "No table with id “table_40404040” in this project.",
    createMsg,
  );
  let runMsg = "";
  try {
    await executeJob(
      {
        job_id: "p7-missing-analysis",
        project_id: "project-1",
        action: "run-analysis",
        args: { analysis_id: "analysis_40404040" },
        status: "queued",
      },
      deps,
    );
  } catch (err) {
    runMsg = err instanceof Error ? err.message : String(err);
  }
  check(
    "760: MCP missing-analysis throw is the canonical core",
    runMsg === "No analysis with id “analysis_40404040” in this project.",
    runMsg,
  );
}

function testUiSilentRefusalPinned(): void {
  const store = headlessStore();
  const before = store.state();
  store.dispatch({
    type: "create",
    node: {
      id: "analysis_ghost1",
      type: "analysis",
      name: "Analysis",
      parentId: "table_40404040",
      analysisType: "compare-two-groups",
      analysisParams: {},
    },
  });
  check(
    "L4 pinned: UI reducer silently refuses a missing-parent create (no mutation, no throw)",
    store.state() === before,
    "state identity changed",
  );
}

function testDebounceAndTabSwitchSourcePins(): void {
  const publish = readFileSync("src/store/mcp-publish.ts", "utf8");
  const timerAt = publish.indexOf("}, 500);");
  const timerSlice = publish.slice(Math.max(0, publish.indexOf("setTimeout") ), timerAt);
  check(
    "debounce: the 500 ms publisher reads store.get() at fire time (fresh, not captured)",
    timerSlice.includes("store.get()") && timerSlice.includes("snapshotPayload(s)"),
    timerSlice.slice(0, 120),
  );
  check("debounce: immediate post-job publish exists", publish.includes("export function publishMcpSnapshotNow"));
  const dispatchSrc = readFileSync("src/store/mcp-dispatch.ts", "utf8");
  check(
    "debounce: the job drain publishes immediately after completion",
    dispatchSrc.includes("publishMcpSnapshotNow(getState())"),
  );
  const analyses = readFileSync("src/store/mcp-dispatch-analyses.ts", "utf8");
  check(
    "758/tab-switch: freshness distinguishes gone (switch/deletion) from stale",
    analyses.includes('return "gone"') && analyses.includes("checkFreshness"),
  );
}

async function main(): Promise<void> {
  await testProductionStaleDiscarded();
  await testProductionFreshSucceeds();
  await testProductionCleanRefusedFails();
  await testProductionCleanApplied();
  await testProductionPhantomImportFails();
  await testMcpStaleRerun758();
  await testMissingNodeCanonical760();
  testUiSilentRefusalPinned();
  testDebounceAndTabSwitchSourcePins();
  await tick();
  console.log(
    failures === 0
      ? `\nplane7/pinned-divergences: all ${checks} checks passed`
      : `\nplane7/pinned-divergences: ${failures}/${checks} check(s) FAILED`,
  );
  process.exit(failures === 0 ? 0 : 1);
}

await main();
