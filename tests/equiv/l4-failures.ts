/// <reference types="node" />
// L4 — failure equivalence: the same failing operation via three routes
// must fail the same way (classification, message, state aftermath).
//
//   (a) UI store route: the store actions as `use-project-store` builds
//       them (genId + reducer dispatch) plus `runAnalysis` — the exact
//       call the analysis view makes (`useAnalysis` in
//       src/views/analyses/use-analysis.ts).
//   (b) MCP dispatch: `executeJob("create-analysis")` then
//       `executeJob("run-analysis")` (src/store/mcp-dispatch.ts →
//       mcp-dispatch-analyses.ts) over the same headless reducer.
//   (c) Workflow host: `runWorkflow` (src/workflows/run.ts) with a host
//       backed by the same headless store + `runAnalysis`. There is no
//       production WorkflowHost yet (the engine is built first —
//       src/workflows/index.ts), so the host mirrors the store actions
//       verbatim; every failure string asserted here comes from the
//       engine/runner, never from harness invention.
//
// Cases: (1) missing table/analysis id, (2) malformed XY table the
// store accepts but no runner can use, (3) impossible 4PL fits (flat Y,
// one distinct X). For each: error classification (name/code — there
// are none anywhere; plain Error / { error } outcomes), message shape
// after id normalization, and aftermath (which nodes exist afterwards).
//
// Run: node --import tsx tests/equiv/l4-failures.ts  (boots webR once
// for the case-3 fits, like tests/checks.ts does.)

import { fileURLToPath } from "node:url";
import { buildElisaFixture, FIXTURE_TABLE_NAME } from "./fixture";
import {
  captureRoute,
  compareRoutes,
  deepEqual,
  equal,
  ok,
  runAll,
  test,
  type RouteResult,
} from "./harness";
import { analysisTitle, runAnalysis } from "../../src/stats";
import { startR } from "../../src/stats/webr";
import { executeJob, type JobDeps } from "../../src/store/mcp-dispatch";
import { makeInitialState, reducer } from "../../src/store/use-project-store";
import { runWorkflow, type WorkflowHost } from "../../src/workflows/run";
import type { Workflow } from "../../src/workflows/types";
import type { AnalysisParams, AnalysisType } from "../../src/stats/types";
import type { TableData, TableType } from "../../src/store/types";

const ANALYSIS: AnalysisType = "nonlinear-regression";
const PARAMS = { model: "sigmoidal-4pl-logx", y: "Y1" } as unknown as AnalysisParams;
const MISSING_TABLE_ID = "table_40404040";
const MISSING_ANALYSIS_ID = "analysis_40404040";

// Exact engine/runner strings (observed via headless runAnalysis probes;
// the flat-Y parenthetical is base R's nls message under the pinned
// webR repo — the route wrappers around it are what this lane compares).
const ERR_EMPTY_Y = "“Y1” holds no numbers yet.";
const ERR_TEXT_X = "“X”, the X column, holds text (“zero”). X values must be numbers.";
const ERR_FLAT_Y =
  'This curve ("Sigmoidal, 4PL, X is log(concentration)") could not be fitted to these data (singular gradient matrix at initial parameter estimates). Try another model or Y data set.';
const ERR_IDENTICAL_X =
  'This curve ("Sigmoidal, 4PL, X is log(concentration)") could not be fitted to these data (This sigmoid fit needs at least 4 distinct X values to estimate 4 parameters. The fitted data have 1.). Try another model or Y data set.';
const ERR_MCP_NO_TABLE = `No table with id “${MISSING_TABLE_ID}” in this project.`;
const ERR_MCP_NO_ANALYSIS = `No analysis with id “${MISSING_ANALYSIS_ID}” in this project.`;

// ── Headless store (L0 pattern, extended with createAnalysis) ─────────

function headlessStore() {
  let s = makeInitialState();
  let n = 0;
  const gen = (t: string) => `${t}_${String(++n).padStart(8, "0")}`;
  const dispatch = (action: Parameters<typeof reducer>[1]) => {
    s = reducer(s, action);
  };
  // Store actions verbatim from use-project-store.tsx.
  const createTableWithData = (tableType: TableType, data: TableData, name: string) => {
    const id = gen("table");
    dispatch({ type: "createTable", id, tableType, data, name });
    return id;
  };
  const createAnalysis = (parentId: string, analysisType: AnalysisType, analysisParams?: AnalysisParams) => {
    const id = gen("analysis");
    dispatch({
      type: "create",
      node: { id, type: "analysis", name: analysisTitle(analysisType, analysisParams), parentId, analysisType, analysisParams },
    });
    return id;
  };
  const published: { analysisId: string; error: string | null }[] = [];
  const cached: string[] = [];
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
    cacheAnalysisResult: (id) => {
      cached.push(id);
    },
    publishResult: (analysisId, outcome) => {
      const o = outcome as { error?: string };
      published.push({ analysisId, error: o.error ?? null });
    },
    createAnalysis,
    renameNode: (id, name) => dispatch({ type: "rename", id, name }),
    actions: { createTableWithData } as unknown as JobDeps["actions"],
  };
  // Structural inventory: what exists afterwards, including parent
  // linkage, stored params, and cached-result presence — a route that
  // parents the analysis elsewhere, stores different params, or
  // caches on failure must not compare equal. (Node ids themselves
  // are excluded. Low#211: the linkage is the parent's structural
  // "type:name" ref, resolved in this state — a raw parentId alone
  // normalizes to <generated-id:1> on every route (it is the only
  // generated id in the payload), so an analysis parented to the
  // wrong table used to pass assertInventoriesEqual. Names/types are
  // route-stable where generated ids are not, and an unresolvable
  // parentId reads "<unresolved-parent>" instead of vanishing.)
  const inventory = () =>
    Object.values(s.nodes)
      .map((node) => {
        const parent = node.parentId != null ? s.nodes[node.parentId] : undefined;
        return {
          type: node.type,
          name: node.name,
          tableType: node.tableType ?? null,
          analysisType: node.analysisType ?? null,
          parentRef:
            node.parentId == null ? null : parent ? `${parent.type}:${parent.name}` : "<unresolved-parent>",
          analysisParams: node.analysisParams ?? null,
          hasCachedResult: node.cachedResult != null,
        };
      })
      .sort((a, b) => `${a.name}|${a.type}`.localeCompare(`${b.name}|${b.type}`));
  return { state: () => s, dispatch, createTableWithData, createAnalysis, deps, published, cached, inventory };
}

// ── Fixture variants (from the L0 ELISA fixture) ───────────────────────

function variant(transform: (rows: TableData["rows"]) => TableData["rows"]): TableData {
  const fx = buildElisaFixture({ includeExclusion: false });
  return { columns: [...fx.tableData.columns], rows: transform(fx.tableData.rows.map((r) => [...r])) };
}

const DATA_EMPTY_Y = variant((rows) => rows.map((r) => [r[0], r[1], null, r[3]]));
const DATA_TEXT_X = variant((rows) => rows.map((r, i) => [r[0], i === 0 ? "zero" : i === 1 ? "one" : "many", r[2], r[3]]));
const DATA_FLAT_Y = variant((rows) => rows.slice(0, 6).map((r) => [r[0], r[1], "1", "1"]));
const DATA_IDENTICAL_X = variant((rows) => rows.slice(0, 6).map((r) => [r[0], "3", r[2], r[3]]));

// ── webR (case 3 fits run real R nls, as in tests/checks.ts) ───────────

let rBooted: Promise<void> | null = null;
function ensureR(): Promise<void> {
  rBooted ??= startR(fileURLToPath(new URL("../../node_modules/webr/dist/", import.meta.url))).then(() => {});
  return rBooted;
}

// ── Route runners: same logical operation, three entry points ──────────

interface RoutePayload {
  /** Per-route failure record in that route's own shape. */
  failure: unknown;
  inventory: ReturnType<ReturnType<typeof headlessStore>["inventory"]>;
}

/** (a) UI: create the table + analysis nodes, then runAnalysis. */
async function routeUi(data: TableData): Promise<RoutePayload> {
  const store = headlessStore();
  const tableId = store.createTableWithData("xy", data, FIXTURE_TABLE_NAME);
  store.createAnalysis(tableId, ANALYSIS, PARAMS);
  const outcome = await runAnalysis(ANALYSIS, data, PARAMS);
  return { failure: { kind: "outcome", error: "error" in outcome ? outcome.error : null }, inventory: store.inventory() };
}

/** (b) MCP: create-table + create-analysis + run-analysis jobs. */
async function routeMcp(data: TableData): Promise<RoutePayload & { publishedErrors: (string | null)[]; cachedCount: number; createError: string | null }> {
  const store = headlessStore();
  const created = await executeJob(
    { job_id: "l4-create-table", project_id: "project-1", action: "create-table", args: { table_type: "xy", name: FIXTURE_TABLE_NAME, columns: data.columns, rows: data.rows }, status: "queued" },
    store.deps,
  );
  const tableId = (created.result as { table_id: string }).table_id;
  let createError: string | null = null;
  let runError: string | null = null;
  try {
    const made = await executeJob(
      { job_id: "l4-create-analysis", project_id: "project-1", action: "create-analysis", args: { table_id: tableId, analysis_type: ANALYSIS, params: PARAMS }, status: "queued" },
      store.deps,
    );
    const analysisId = (made.result as { analysis_id: string }).analysis_id;
    const ran = await executeJob(
      { job_id: "l4-run-analysis", project_id: "project-1", action: "run-analysis", args: { analysis_id: analysisId }, status: "queued" },
      store.deps,
    );
    const outcome = ran.result as { error?: string };
    runError = outcome.error ?? null;
  } catch (err) {
    createError = err instanceof Error ? err.message : String(err);
  }
  return {
    failure: createError ? { kind: "thrown", message: createError } : { kind: "job-result", error: runError },
    inventory: store.inventory(),
    publishedErrors: store.published.map((p) => p.error),
    cachedCount: store.cached.length,
    createError,
  };
}

/** (c) Workflow: import + analyze steps over a store-backed host. */
async function routeWorkflow(data: TableData): Promise<RoutePayload & { reportStatus: string; stepMessage: string }> {
  const store = headlessStore();
  const neverUnused = (): never => {
    throw new Error("unused in this lane");
  };
  const host: WorkflowHost = {
    createTable: async (tableType, tableData, name) => {
      const nodeId = store.createTableWithData(tableType, tableData, name ?? FIXTURE_TABLE_NAME);
      return { nodeId, name: name ?? FIXTURE_TABLE_NAME };
    },
    updateTable: async (nodeId, tableData) => {
      store.dispatch({ type: "updateTable", id: nodeId, data: tableData, label: "Clean" });
    },
    createAnalysis: async (tableNodeId, analysisType, params, name) => {
      const nodeId = store.createAnalysis(tableNodeId, analysisType, params);
      const table = store.state().nodes[tableNodeId];
      const outcome = table?.type === "table" && table.data ? await runAnalysis(analysisType, table.data, params) : { error: `No table with id “${tableNodeId}” in this project.` };
      return { nodeId, name: name ?? analysisTitle(analysisType, params), outcome };
    },
    createGraph: neverUnused,
    createFigure: neverUnused,
    exportFile: neverUnused,
  };
  const workflow: Workflow = {
    id: "l4-failures",
    name: "L4 failures",
    steps: [
      { kind: "import", id: "s1", tableType: "xy", sourceName: FIXTURE_TABLE_NAME },
      { kind: "analyze", id: "s2", table: { source: "import-step", stepId: "s1" }, analysisType: ANALYSIS, params: PARAMS },
    ],
  };
  const report = await runWorkflow(workflow, host, { inputs: [data] });
  const step = report.steps.find((s) => s.stepId === "s2");
  return {
    failure: { kind: "step", status: step?.status ?? null, message: step?.message ?? null, flags: report.flags },
    inventory: store.inventory(),
    reportStatus: report.status,
    stepMessage: step?.message ?? "",
  };
}

function inventoryOf(result: RouteResult): unknown {
  if (result.status !== "ok") throw new Error(`route ${result.route} unexpectedly ${result.status}`);
  return (result.value as RoutePayload).inventory;
}

function assertInventoriesEqual(label: string, results: Record<string, RouteResult>): void {
  const normalized: Record<string, RouteResult> = Object.fromEntries(
    Object.entries(results).map(([route, r]) => [
      route,
      { route, status: "ok", value: { inventory: inventoryOf(r) } } satisfies RouteResult,
    ]),
  );
  const comparison = compareRoutes(`${label} aftermath (node inventory)`, normalized);
  equal(comparison.equivalent, true, `${label} inventories diverge: ${comparison.diffs.join("; ")}`);
}

// ── Case 1: missing ids ────────────────────────────────────────────────

test("DIVERGENCE case 1: missing table id — UI silently refuses, MCP throws, workflow fails the step", async () => {
  // Exact current values, pinned (not fixed here — tests only):
  //   ui-store:       createAnalysis(missing) returns a fresh id, no node
  //                   exists under it, nothing thrown (reducer "create"
  //                   returns state unchanged for a non-table parent).
  //   mcp-dispatch:   create-analysis THROWS Error
  //                   `No table with id “table_40404040” in this project.`
  //                   run-analysis (missing analysis id) THROWS Error
  //                   `No analysis with id “analysis_40404040” in this project.`
  //                   Neither publishes nor caches anything.
  //   workflow-host:  analyze on run-input 6 (only 1 supplied) fails the
  //                   step with `Run input 6 does not exist — the run
  //                   only supplied 1 input table.`, report "failed",
  //                   zero nodes created.
  // Classification: no route carries an error code/name taxonomy — MCP
  // throws plain Error; UI and workflow never throw. That absence is
  // itself equivalent (asserted: code === undefined on the captures).
  const uiStore = headlessStore();
  const ui = await captureRoute("ui-store", async () => {
    const returnedId = uiStore.createAnalysis(MISSING_TABLE_ID, ANALYSIS, PARAMS);
    return {
      returnedIdExists: returnedId in uiStore.state().nodes,
      readMissing: uiStore.state().nodes[MISSING_TABLE_ID] ?? null,
      inventory: uiStore.inventory(),
    };
  });

  const mcpStore = headlessStore();
  const mcpCreate = await captureRoute("mcp-dispatch", () =>
    executeJob(
      { job_id: "l4-missing-table", project_id: "project-1", action: "create-analysis", args: { table_id: MISSING_TABLE_ID, analysis_type: ANALYSIS, params: PARAMS }, status: "queued" },
      mcpStore.deps,
    ),
  );
  const mcpRun = await captureRoute("mcp-run-analysis", () =>
    executeJob(
      { job_id: "l4-missing-analysis", project_id: "project-1", action: "run-analysis", args: { analysis_id: MISSING_ANALYSIS_ID }, status: "queued" },
      mcpStore.deps,
    ),
  );

  const wfStore = headlessStore();
  const wf = await captureRoute("workflow-host", async () => {
    const host: WorkflowHost = {
      createTable: async () => {
        throw new Error("host.createTable must not be called for a missing run input");
      },
      updateTable: async () => {},
      createAnalysis: async () => {
        throw new Error("host.createAnalysis must not be called for a missing run input");
      },
      createGraph: async () => {
        throw new Error("unused in this lane");
      },
      createFigure: async () => {
        throw new Error("unused in this lane");
      },
      exportFile: async () => {
        throw new Error("unused in this lane");
      },
    };
    const workflow: Workflow = {
      id: "l4-missing",
      name: "L4 missing",
      steps: [
        { kind: "analyze", id: "s2", table: { source: "run-input", index: 5, tableType: "xy" }, analysisType: ANALYSIS, params: PARAMS },
      ],
    };
    const report = await runWorkflow(workflow, host, { inputs: [DATA_EMPTY_Y] });
    return { report, inventory: wfStore.inventory() };
  });

  // UI pin: silent refusal, phantom id, no throw, baseline-only inventory.
  equal(ui.status, "ok");
  if (ui.status === "ok") {
    const v = ui.value as { returnedIdExists: boolean; readMissing: unknown; inventory: unknown[] };
    equal(v.returnedIdExists, false);
    equal(v.readMissing, null);
    equal(v.inventory.length, 1, "UI aftermath is baseline-only (no stray node)");
  }
  // MCP pins: exact thrown messages, plain Error, no code, no aftermath.
  equal(mcpCreate.status, "error");
  if (mcpCreate.status === "error") {
    equal(mcpCreate.name, "Error");
    equal(mcpCreate.code, undefined);
    equal(mcpCreate.message, ERR_MCP_NO_TABLE, "exact message, including the missing id it names");
  }
  equal(mcpRun.status, "error");
  if (mcpRun.status === "error") {
    equal(mcpRun.name, "Error");
    equal(mcpRun.code, undefined);
    equal(mcpRun.message, ERR_MCP_NO_ANALYSIS);
  }
  equal(mcpStore.published.length, 0);
  equal(mcpStore.cached.length, 0);
  equal(mcpStore.inventory().length, 1, "MCP aftermath is baseline-only (no stray node)");
  // Workflow pin: engine-level step failure, zero host calls, no nodes.
  equal(wf.status, "ok");
  if (wf.status === "ok") {
    const v = wf.value as { report: Awaited<ReturnType<typeof runWorkflow>>; inventory: unknown[] };
    equal(v.report.status, "failed");
    equal(v.report.steps[0]?.status, "failed");
    equal(v.report.steps[0]?.message, "Run input 6 does not exist — the run only supplied 1 input table.");
    deepEqual(v.report.flags, ["Step “s2” (analyze) failed: Run input 6 does not exist — the run only supplied 1 input table."]);
    equal(v.inventory.length, 1, "only the baseline table exists");
  }
  // Cross-route: the three failure records do NOT compare equal —
  // pin the divergence instead of asserting equivalence.
  const comparison = compareRoutes("case 1 missing id", {
    "ui-store": ui,
    "mcp-dispatch": mcpCreate,
    "workflow-host": wf,
  });
  equal(comparison.equivalent, false);
  ok(comparison.diffs.length >= 2, `each non-base route diverges: ${comparison.diffs.join("; ")}`);
});

// ── Cases 2–3: runner failures (the engine string is shared) ───────────

async function assertRunnerFailure(label: string, data: TableData, engineError: string): Promise<void> {
  const ui = await captureRoute("ui-store", () => routeUi(data));
  const mcp = await captureRoute("mcp-dispatch", () => routeMcp(data));
  const wf = await captureRoute("workflow-host", () => routeWorkflow(data));
  for (const r of [ui, mcp, wf]) equal(r.status, "ok", `${label}: ${r.route} completed its route fn`);

  // DIVERGENCE (message wrapping, pinned exact): the engine error text
  // is byte-identical on all three routes; only the envelope differs.
  //   ui-store:      outcome.error === engineError (no throw)
  //   mcp-dispatch:  job DONE, result.error === engineError (no throw);
  //                  the error outcome IS published, never cached.
  //   workflow-host: step failed, message ===
  //                  `The analysis could not run: ${engineError}`, plus
  //                  flag `Step “s2” (analyze) failed: …`, report failed.
  if (ui.status === "ok") deepEqual((ui.value as RoutePayload).failure, { kind: "outcome", error: engineError });
  if (mcp.status === "ok") {
    const v = mcp.value as Awaited<ReturnType<typeof routeMcp>>;
    deepEqual(v.failure, { kind: "job-result", error: engineError });
    equal(v.createError, null);
    deepEqual(v.publishedErrors, [engineError]);
    equal(v.cachedCount, 0);
  }
  if (wf.status === "ok") {
    const v = wf.value as Awaited<ReturnType<typeof routeWorkflow>>;
    // Import succeeded + analyze failed ⇒ "completed-with-failures"
    // (src/workflows/run.ts report status rule), pinned exact.
    equal(v.reportStatus, "completed-with-failures");
    equal(v.stepMessage, `The analysis could not run: ${engineError}`);
    deepEqual((v.failure as { flags: string[] }).flags, [`Step “s2” (analyze) failed: The analysis could not run: ${engineError}`]);
  }
  // Core equivalence: strip each route's envelope and the engine
  // strings are exactly equal (no tolerance — same runner, same data).
  const core = (r: RouteResult): string => {
    if (r.status !== "ok") throw new Error(`route ${r.route} did not complete`);
    const f = (r.value as RoutePayload).failure as { error?: string; message?: string };
    return f.error ?? f.message ?? "";
  };
  equal(core(mcp), core(ui));
  ok(core(wf).endsWith(core(ui)), `${label}: workflow message ends with the shared engine string`);
  // Full-payload comparison diverges only at the envelope/message paths.
  // (Compared on the failure records alone so the first-diff path names
  // the envelope, not route-specific bookkeeping keys.)
  const failureOnly = (r: RouteResult): RouteResult =>
    r.status === "ok"
      ? { route: r.route, status: "ok", value: { failure: (r.value as RoutePayload).failure } }
      : r;
  const comparison = compareRoutes(label, {
    "ui-store": failureOnly(ui),
    "mcp-dispatch": failureOnly(mcp),
    "workflow-host": failureOnly(wf),
  });
  equal(comparison.equivalent, false);
  ok(
    comparison.diffs.some((d) => d.includes("$.value.failure.kind")),
    `${label}: diff names the envelope kind: ${comparison.diffs.join("; ")}`,
  );
  // Aftermath: identical node inventories on all three routes — the
  // failed run rolls nothing back anywhere (baseline table + fixture
  // table + analysis node persist on every route).
  assertInventoriesEqual(label, { "ui-store": ui, "mcp-dispatch": mcp, "workflow-host": wf });
}

test("case 2 malformed: empty Y1 column — store accepts, runner refuses (all routes)", async () => {
  await assertRunnerFailure("case 2 empty Y1", DATA_EMPTY_Y, ERR_EMPTY_Y);
});

test("case 2 malformed: text X column — store accepts, runner refuses (all routes)", async () => {
  await assertRunnerFailure("case 2 text X", DATA_TEXT_X, ERR_TEXT_X);
});

test("case 3 impossible fit: flat Y — real nls convergence failure (all routes)", async () => {
  await ensureR();
  await assertRunnerFailure("case 3 flat Y", DATA_FLAT_Y, ERR_FLAT_Y);
});

test("case 3 impossible fit: a single distinct X — real fit refusal (all routes)", async () => {
  await ensureR();
  await assertRunnerFailure("case 3 identical X", DATA_IDENTICAL_X, ERR_IDENTICAL_X);
});

// Entry point: like harness main(), but force-exit — the booted webR
// worker keeps the event loop alive after the last test, so a natural
// drain would hang forever (tests/checks.ts exits explicitly too).
runAll().then((failures) => {
  process.exit(failures > 0 ? 1 : 0);
});


