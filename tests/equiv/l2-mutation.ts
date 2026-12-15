/// <reference types="node" />
// L2 — table mutation + dependent-analysis invalidation + undo/redo,
// compared across the three routes that can edit a cell:
//
//   UI store:     dispatch { type: "updateTable", label: "Typing" } —
//                 the grid's cell-commit label (src/views/tables/grid.tsx
//                 `write(ed.r, ed.c, [[value]], "Typing")`), through the
//                 store's updateTable action (src/store/use-project-store.tsx).
//   MCP dispatch: executeJob "write-table" (src/store/mcp-dispatch-tables.ts
//                 executeWriteTable), which rebuilds the whole table via
//                 buildTableData and funnels into the same updateTable
//                 reducer action. There is no single-cell MCP op; a cell
//                 edit is a whole-table write with one cell changed.
//   Workflow host: WorkflowHost.updateTable(nodeId, data)
//                 (src/workflows/run.ts) — the method a clean step calls.
//                 No production host implementation exists in src/ (the
//                 runner's only callers are tests), so this lane backs
//                 the host with the real reducer, mirroring the
//                 memoryHost pattern in tests/workflows.ts.
//
// Every route starts from IDENTICAL fresh state: the L0 ELISA fixture
// (exclusion included) seeded through the reducer, plus a completed
// 4PL analysis node whose cachedResult is one real runAnalysis outcome
// (nonlinear-regression, model sigmoidal-4pl-x on Y1), JSON-cloned into
// each store. (sigmoidal-4pl-logx on this fixture fails outright —
// "could not be fitted … NA/NaN/Inf in foreign function call" — in
// probe; the 4PL-X fit completes with N=9, the excluded Y1 standard
// point left out.) Seeding through the reducer isolates the EDIT;
// creation-route differences are L0's pinned divergence.
//
// Run: node --import tsx tests/equiv/l2-mutation.ts

import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { buildElisaFixture, EXCLUDED_POINT } from "./fixture";
import {
  assertRoutesEquivalent,
  deepEqual,
  equal,
  firstDiff,
  ok,
  runAll,
  test,
} from "./harness";
import { normalizeForCompare } from "./normalize";
import { executeJob, type JobDeps } from "../../src/store/mcp-dispatch";
import { makeInitialState, reducer } from "../../src/store/use-project-store";
import type { TableData } from "../../src/store/types";
import { runAnalysis } from "../../src/stats";
import { startR } from "../../src/stats/webr";
import type {
  AnalysisOutcome,
  AnalysisParams,
  AnalysisResult,
  RegressionCoefficient,
} from "../../src/stats/types";
import type { WorkflowHost } from "../../src/workflows/run";

const TABLE_ID = "table_l2seed";
const ANALYSIS_ID = "analysis_l2seed";
const PARAMS = { y: "Y1", model: "sigmoidal-4pl-x" } as AnalysisParams;
/** Fresh params per use: sharing one object across routes would let
 *  an in-place mutation leak and make params equality identity. */
const params = (): AnalysisParams => structuredClone(PARAMS);
/** The edited cell: Std 10 (row 5), Y1 (column 2) — not the excluded point. */
const EDIT_ROW = 5;
const EDIT_COL = 2;
const EDIT_FACTOR = 1.2;

// ── Headless store (L0 pattern, extended with analysis caching) ───────

function headlessStore() {
  let s = makeInitialState();
  let n = 0;
  const gen = (t: string) => `${t}_h${++n}`;
  const dispatch = (action: Parameters<typeof reducer>[1]) => {
    s = reducer(s, action);
  };
  const neverUnused = (): never => {
    throw new Error("unused in this lane");
  };
  const seed = (completed: AnalysisResult) => {
    const fx = buildElisaFixture();
    dispatch({ type: "createTable", id: TABLE_ID, tableType: "xy", data: fx.tableData, name: fx.name });
    dispatch({
      type: "create",
      node: {
        id: ANALYSIS_ID,
        type: "analysis",
        name: "Nonlinear regression",
        parentId: TABLE_ID,
        analysisType: "nonlinear-regression",
        analysisParams: params(),
      },
    });
    // A completed analysis, as the analysis view caches it. Caching is
    // mutating but NOT undoable (use-project-store.tsx UNDOABLE), so
    // seeding mints no undo step after the two creates.
    dispatch({ type: "cacheAnalysisResult", id: ANALYSIS_ID, result: completed });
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
    cacheAnalysisResult: (id, result) => dispatch({ type: "cacheAnalysisResult", id, result }),
    publishResult: () => {},
    createAnalysis: (parentId, analysisType, analysisParams) => {
      const id = gen("analysis");
      dispatch({
        type: "create",
        node: { id, type: "analysis", name: "Nonlinear regression", parentId, analysisType, analysisParams },
      });
      return id;
    },
    actions: {
      createTable: neverUnused,
      createTableWithData: neverUnused,
      createSimulatedTable: neverUnused,
      updateTable: (id, data, label, move) => dispatch({ type: "updateTable", id, data, label, move }),
      removeDataSet: neverUnused,
      convertTableToNested: neverUnused,
      convertNestedImportToNested: neverUnused,
      duplicateFamily: neverUnused,
      duplicateNode: neverUnused,
      renameNode: (id, name) => dispatch({ type: "rename", id, name }),
      removeNode: neverUnused,
      reorderTables: neverUnused,
      reorderChildren: neverUnused,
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
    },
  };
  return { state: () => s, dispatch, seed, deps, gen };
}

// ── Snapshots, edits, route drivers ────────────────────────────────────

interface Snapshot {
  data: TableData;
  hasCachedResult: boolean;
  frozen: boolean | null;
  orphaned: boolean | null;
  params: AnalysisParams | undefined;
  /** The whole cached result (fit/stats/notes included), cloned so
   *  snapshot equality is by value, not object identity. */
  cachedResult: AnalysisResult | null;
  coefficients: RegressionCoefficient[] | null;
}

function snapshot(store: ReturnType<typeof headlessStore>): Snapshot {
  const table = store.state().nodes[TABLE_ID]!;
  const analysis = store.state().nodes[ANALYSIS_ID]!;
  const cached = analysis.cachedResult as AnalysisResult | undefined;
  return {
    data: structuredClone(table.data!),
    hasCachedResult: cached != null,
    frozen: analysis.frozen ?? null,
    orphaned: analysis.orphaned ?? null,
    params: analysis.analysisParams ? structuredClone(analysis.analysisParams) : undefined,
    cachedResult: cached ? structuredClone(cached) : null,
    coefficients: cached?.coefficients ? structuredClone(cached.coefficients) : null,
  };
}

/** The one-cell edit as a fresh TableData (the grid's writeBlock shape:
 *  every field carried, only rows replaced). */
function editedClone(data: TableData): { data: TableData; value: string } {
  const original = data.rows[EDIT_ROW]![EDIT_COL]!;
  const value = String(Math.round(Number(original) * EDIT_FACTOR * 10000) / 10000);
  const rows = data.rows.map((row, r) => (r === EDIT_ROW ? row.map((c, col) => (col === EDIT_COL ? value : c)) : row));
  return { data: { ...data, rows }, value };
}

/** MCP whole-table rows as a real client sends them: numbers outside the
 *  title column (the fixture's mcpCreateTableArgs shape). */
function mcpRows(data: TableData): (string | number | null)[][] {
  return data.rows.map((row) => row.map((c, col) => (c === null || col === 0 ? c : Number(c))));
}

/** A WorkflowHost backed by the real reducer. updateTable takes no label
 *  (run.ts:42) — the host passes "Edit Table" to the store's updateTable,
 *  the same string MCP write-table defaults to. Snapshots in this lane
 *  exclude undo labels; the label divergence is pinned separately. */
function workflowHost(store: ReturnType<typeof headlessStore>): WorkflowHost {
  const neverUnused = async (): Promise<never> => {
    throw new Error("unused in this lane");
  };
  return {
    createTable: async (tableType, data, name) => {
      const id = store.gen("table");
      store.dispatch({ type: "createTable", id, tableType, data, name: name ?? "Table" });
      return { nodeId: id, name: name ?? "Table" };
    },
    updateTable: async (nodeId, data) => {
      store.dispatch({ type: "updateTable", id: nodeId, data, label: "Edit Table" });
    },
    createAnalysis: async (tableNodeId, analysisType, params, name) => {
      const id = store.gen("analysis");
      store.dispatch({
        type: "create",
        node: { id, type: "analysis", name: name ?? "Nonlinear regression", parentId: tableNodeId, analysisType, analysisParams: params },
      });
      const tableData = store.state().nodes[tableNodeId]!.data!;
      const outcome = await runAnalysis(analysisType, tableData, params);
      if (!("error" in outcome)) store.dispatch({ type: "cacheAnalysisResult", id, result: outcome });
      return { nodeId: id, name: name ?? "Nonlinear regression", outcome };
    },
    createGraph: neverUnused,
    createFigure: neverUnused,
    exportFile: neverUnused,
  };
}

interface Lifecycle {
  pre: Snapshot;
  postEdit: Snapshot;
  editValue: string;
  labelAfterEdit: string | null;
  undoneLabel: string | null;
  recompute: { coefficients: RegressionCoefficient[] | undefined; fit: unknown; stats: unknown };
  postUndo: Snapshot;
  postRedo: Snapshot;
}

let fitPromise: Promise<AnalysisOutcome> | undefined;
function completedFit(): Promise<AnalysisOutcome> {
  fitPromise ??= (async () => {
    await startR(fileURLToPath(new URL("../../node_modules/webr/dist/", import.meta.url)));
    return runAnalysis("nonlinear-regression", buildElisaFixture().tableData, params());
  })();
  return fitPromise;
}

const cloneResult = (r: AnalysisResult): AnalysisResult =>
  JSON.parse(JSON.stringify(r)) as AnalysisResult;

const lifecycles = new Map<string, Promise<Lifecycle>>();
function lifecycle(route: "ui-store" | "mcp-dispatch" | "workflow-host"): Promise<Lifecycle> {
  let pending = lifecycles.get(route);
  if (!pending) {
    pending = (async (): Promise<Lifecycle> => {
      const fit = await completedFit();
      if ("error" in fit) throw new Error(`seed fit failed: ${fit.error}`);
      const store = headlessStore();
      store.seed(cloneResult(fit));
      const pre = snapshot(store);
      const { data: edited, value } = editedClone(pre.data);
      let undoneLabel: string | null = null;
      if (route === "ui-store") {
        store.dispatch({ type: "updateTable", id: TABLE_ID, data: edited, label: "Typing" });
      } else if (route === "mcp-dispatch") {
        // No `excluded` arg: buildTableData preserves the base marks on a
        // write (mcp-dispatch-types.ts), as a client that read the table
        // and writes it back whole would rely on.
        const done = await executeJob(
          {
            job_id: "l2-write",
            project_id: "project-1",
            action: "write-table",
            args: { table_id: TABLE_ID, columns: edited.columns, rows: mcpRows(edited) },
            status: "queued",
          },
          store.deps,
        );
        const result = done.result as { rows: number; data_columns: number };
        equal(result.rows, 14);
        equal(result.data_columns, 3);
      } else {
        await workflowHost(store).updateTable(TABLE_ID, edited);
      }
      const labelAfterEdit = store.state().past.at(-1)?.label ?? null;
      const postEdit = snapshot(store);
      const refit = await runAnalysis("nonlinear-regression", postEdit.data, params());
      if ("error" in refit) throw new Error(`recompute failed (${route}): ${refit.error}`);
      const recompute = { coefficients: refit.coefficients, fit: refit.fit, stats: refit.stats };
      if (route === "mcp-dispatch") {
        const done = await executeJob(
          { job_id: "l2-undo", project_id: "project-1", action: "undo", args: {}, status: "queued" },
          store.deps,
        );
        undoneLabel = (done.result as { undone: string | null }).undone;
      } else {
        // WorkflowHost has no undo (see the DIVERGENCE pin): the host's
        // edit still landed as an ordinary undoable updateTable, so the
        // store undo is the restoration path under both remaining routes.
        store.dispatch({ type: "undo" });
      }
      const postUndo = snapshot(store);
      if (route === "mcp-dispatch") {
        await executeJob(
          { job_id: "l2-redo", project_id: "project-1", action: "redo", args: {}, status: "queued" },
          store.deps,
        );
      } else {
        store.dispatch({ type: "redo" });
      }
      const postRedo = snapshot(store);
      return { pre, postEdit, editValue: value, labelAfterEdit, undoneLabel, recompute, postUndo, postRedo };
    })();
    lifecycles.set(route, pending);
  }
  return pending;
}

const ROUTES = ["ui-store", "mcp-dispatch", "workflow-host"] as const;

async function snapshotsAt(
  pick: (life: Lifecycle) => Snapshot,
): Promise<Record<string, { route: string; status: "ok"; value: unknown }>> {
  const out: Record<string, { route: string; status: "ok"; value: unknown }> = {};
  for (const route of ROUTES) {
    out[route] = { route, status: "ok", value: pick(await lifecycle(route)) };
  }
  return out;
}

function sameNormalized(a: unknown, b: unknown): boolean {
  return firstDiff(normalizeForCompare(a), normalizeForCompare(b), "$", 1e-9, 0) === null;
}

// ── Tests ──────────────────────────────────────────────────────────────

test("seed: completed 4PL analysis is cached identically on all three routes", async () => {
  const fit = await completedFit();
  if ("error" in fit) throw new Error(`seed fit failed: ${fit.error}`);
  deepEqual(
    (fit.coefficients ?? []).map((c) => c.term),
    ["Bottom", "Top", "EC50", "Hill slope"],
  );
  const ec50 = fit.coefficients?.find((c) => c.term === "EC50")?.estimate;
  ok(ec50 != null && Number.isFinite(ec50) && ec50 > 2 && ec50 < 4.5, `fitted EC50 sane, got ${ec50}`);
  const r2 = fit.fit?.rows.find((r) => r.label === "R squared")?.values?.[0];
  ok(r2 != null && r2 > 0.99, `fixture fit R² > 0.99, got ${r2}`);
  const n = fit.fit?.rows.find((r) => r.label === "N")?.values?.[0];
  equal(n, 9, "9 fitted points: 10 standards minus the excluded Y1 replicate");
  assertRoutesEquivalent("pre-edit seeded state", await snapshotsAt((l) => l.pre));
});

test("edit one cell: post-edit table data identical across ui-store, mcp-dispatch, workflow-host", async () => {
  assertRoutesEquivalent("post-edit state", await snapshotsAt((l) => l.postEdit));
  for (const route of ROUTES) {
    const life = await lifecycle(route);
    equal(life.postEdit.data.rows[EDIT_ROW]![EDIT_COL], life.editValue, `${route} edited cell`);
    deepEqual(life.postEdit.data.excluded, [EXCLUDED_POINT.key], `${route} keeps the excluded mark`);
    deepEqual(life.postEdit.data.columns, ["Title", "X", "Y1", "Y2"], `${route} columns`);
    equal(life.postEdit.data.rows.length, 14, `${route} row count`);
  }
});

test("edit stales the dependent analysis identically: cachedResult dropped, params untouched", async () => {
  for (const route of ROUTES) {
    const life = await lifecycle(route);
    equal(life.pre.hasCachedResult, true, `${route} starts completed`);
    equal(life.postEdit.hasCachedResult, false, `${route} result stale after edit`);
    equal(life.postEdit.coefficients, null, `${route} coefficients gone with the result`);
    equal(life.postEdit.frozen, null, `${route} not frozen by the edit`);
    equal(life.postEdit.orphaned, null, `${route} not orphaned by the edit`);
    deepEqual(life.postEdit.params, PARAMS, `${route} params unchanged`);
  }
});

test("recompute after edit matches across routes at 1e-9 and differs from the pre-edit fit", async () => {
  const byRoute: Record<string, { route: string; status: "ok"; value: unknown }> = {};
  for (const route of ROUTES) {
    byRoute[route] = { route, status: "ok", value: (await lifecycle(route)).recompute };
  }
  assertRoutesEquivalent("post-edit refit", byRoute, { relTol: 1e-9 });
  const pre = (await lifecycle("ui-store")).pre.coefficients?.find((c) => c.term === "EC50")?.estimate;
  const post = (await lifecycle("ui-store")).recompute.coefficients?.find((c) => c.term === "EC50")?.estimate;
  ok(pre != null && post != null, "EC50 estimated before and after");
  ok(Math.abs(post - pre) / Math.max(Math.abs(post), Math.abs(pre)) > 0.01, `edit moved EC50 (${pre} -> ${post})`);
});

test("undo restores the pre-edit state identically on every route (result included)", async () => {
  assertRoutesEquivalent("post-undo state", await snapshotsAt((l) => l.postUndo));
  for (const route of ROUTES) {
    const life = await lifecycle(route);
    ok(sameNormalized(life.postUndo, life.pre), `${route} undo snapshot equals its pre-edit snapshot`);
    equal(life.postUndo.hasCachedResult, true, `${route} cached result restored`);
    equal(life.postUndo.data.rows[EDIT_ROW]![EDIT_COL], life.pre.data.rows[EDIT_ROW]![EDIT_COL], `${route} cell restored`);
  }
});

test("redo reapplies the edit identically on every route", async () => {
  assertRoutesEquivalent("post-redo state", await snapshotsAt((l) => l.postRedo));
  for (const route of ROUTES) {
    const life = await lifecycle(route);
    ok(sameNormalized(life.postRedo, life.postEdit), `${route} redo snapshot equals its post-edit snapshot`);
    equal(life.postRedo.hasCachedResult, false, `${route} result stale again after redo`);
  }
});

test("DIVERGENCE: the edit's undo step name differs — ui-store 'Typing' vs mcp-dispatch 'Edit Table'", async () => {
  // Exact current values, pinned (not fixed here — tests only):
  //   ui-store:     past top label after the edit === "Typing"
  //                 (the grid's cell-commit label, grid.tsx write(…, "Typing"))
  //   mcp-dispatch: past top label === "Edit Table" (executeWriteTable's
  //                 default label when the caller passes none,
  //                 mcp-dispatch-tables.ts), and its undo job reports
  //                 undone === "Edit Table".
  // Both labels land verbatim in the undo entry (changeName for
  // updateTable returns action.label), so Edit ▸ Undo reads
  // "Undo Typing" on one route and "Undo Edit Table" on the other.
  // State restoration itself is equivalent (previous test); only the
  // step's NAME diverges. A caller passing label "Typing" to write-table
  // would match — the defaults do not.
  const ui = await lifecycle("ui-store");
  const mcp = await lifecycle("mcp-dispatch");
  equal(ui.labelAfterEdit, "Typing");
  equal(mcp.labelAfterEdit, "Edit Table");
  equal(mcp.undoneLabel, "Edit Table");
});

test("DIVERGENCE: WorkflowHost exposes no undo/redo and no label on updateTable", async () => {
  // Exact current surface (src/workflows/run.ts WorkflowHost):
  //   methods: createTable, updateTable(nodeId, data), createAnalysis,
  //            createGraph, createFigure, exportFile — no undo, no redo.
  //   updateTable.length === 2: nodeId and data only; no label param, so
  //   a workflow edit's undo step cannot be named through the host (the
  //   store's updateTable requires one — this lane's host passes
  //   "Edit Table"). Undo/redo exist on the other routes: store actions
  //   undo()/redo() (UI) and executeJob "undo"/"redo" returning
  //   { undone, can_redo } / { redone, can_undo } (MCP). The workflow
  //   lifecycle above therefore undoes through the underlying store
  //   dispatch, which restores the identical state — the gap is the
  //   host surface, not the outcome.
  // Pin the PRODUCTION interface, not this lane's host double (whose
  // shape would pass by construction): slice WorkflowHost out of
  // run.ts and assert the surface there.
  const runSrc = readFileSync("src/workflows/run.ts", "utf8");
  const hostStart = runSrc.indexOf("export interface WorkflowHost");
  ok(hostStart >= 0, "WorkflowHost interface exists in run.ts");
  const hostSlice = runSrc.slice(hostStart, runSrc.indexOf("\n}", hostStart));
  ok(!/\bundo\b/.test(hostSlice), "production WorkflowHost has no undo");
  ok(!/\bredo\b/.test(hostSlice), "production WorkflowHost has no redo");
  ok(hostSlice.includes("updateTable(nodeId: string, data: TableData)"), "production updateTable takes no label");
  const wf = await lifecycle("workflow-host");
  equal(wf.labelAfterEdit, "Edit Table", "test host's chosen label (interface carries none)");
  ok(sameNormalized(wf.postUndo, wf.pre), "store undo under the workflow host restores identically");
});

// Entry point: like checks.ts, exit explicitly once the registry has
// run — the webR workers this lane boots keep the event loop alive
// forever otherwise (the L0 harness main() only sets process.exitCode,
// which suffices for lanes that never start R).
runAll().then((failures) => {
  const code = failures > 0 ? 1 : 0;
  process.stdout.write("", () => process.exit(code));
});
