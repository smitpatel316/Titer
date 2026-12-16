/// <reference types="node" />
// Plane lane B — equivalence/staleness semantics (seq 759-762).
//
// Cross-route pins: the same logical operation via the UI store
// (reducer + store-action twins), MCP dispatch (executeJob), and the
// workflow host (runWorkflow) must land on the same normalized
// outcome. UI route semantics are the reference (use-analysis.ts
// identity guard, store createGraph title suggestion, grid undo
// labels). Atlas's seq 758 (MCP run-analysis staleness) is out of
// scope here — the workflow twin (759) is pinned, the MCP twin is not
// touched.
//
//   759 workflow pre-mutation success: an analyze step whose table
//       changed under the in-flight run must NOT report success on
//       the stale outcome (the UI hook discards it); a clean step
//       whose write did not apply must NOT report "Cleaned"; an
//       import whose node never appeared must fail. Verification is
//       opt-in via the host's readTableData (legacy hosts unchanged).
//   760 missing-id envelopes: the same missing kind+id failure on
//       every MCP op throws with the canonical core
//       `<kind> with id “<id>” in this project`, creates nothing,
//       and the workflow engine surfaces the same core in its
//       failed step message. The UI reducer refuses silently
//       (no mutation) — pinned as the no-mutation half.
//   761 MCP graph title: build-graph title precedence mirrors the
//       UI — explicit options.title > explicit name > autocomplete
//       suggestion (table name, pref on by default in node) — and a
//       name a sibling already holds is refused before creation
//       (the reducer's rename refusal, surfaced instead of silent).
//   762 undo labels + host undo: a caller-supplied label lands
//       verbatim in the undo entry on every route (MCP undo job
//       reports it back); the workflow engine passes its clean
//       label to the host; the WorkflowHost surface declares
//       label + undo/redo + readTableData.
//
// Run: node --import tsx tests/plane/equiv-staleness.ts

import { readFileSync } from "node:fs";
import { executeJob, type JobDeps } from "../../src/store/mcp-dispatch";
import { makeInitialState, reducer, type Action } from "../../src/store/use-project-store";
import { runWorkflow, type WorkflowHost } from "../../src/workflows/run";
import type { Workflow } from "../../src/workflows/types";
import type { TableData } from "../../src/store/types";
import type { AnalysisOutcome } from "../../src/stats/types";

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

// ── Headless store ─────────────────────────────────────────────────────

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

const MUTATED: TableData = { ...XY, rows: XY.rows.map((r, i) => (i === 0 ? [r[0], r[1], "99"] : r)) };

const P_OUTCOME: AnalysisOutcome = {
  testType: "compare-two-groups",
  stats: [{ label: "P value", value: 0.01, p: true }],
  groups: [],
  notes: "",
};

// ── 759 hosts ──────────────────────────────────────────────────────────

/** Store-backed host with the verification surface (readTableData).
 *  `applyWrites` false models a host whose write silently does not
 *  land (the store refused it and nobody checked). */
function verifyHost(
  store: Store,
  opts: { applyWrites: boolean; deferredRun?: boolean },
): WorkflowHost & {
  labels: (string | undefined)[];
  createdTableIds: string[];
  resolveRun: (o: AnalysisOutcome) => void;
  runStarted: Promise<void>;
} {
  let release: (o: AnalysisOutcome) => void = () => {};
  let started: () => void = () => {};
  const runStarted = new Promise<void>((r) => {
    started = r;
  });
  const pending = new Promise<AnalysisOutcome>((r) => {
    release = r;
  });
  const labels: (string | undefined)[] = [];
  const createdTableIds: string[] = [];
  const host: WorkflowHost & {
    labels: (string | undefined)[];
    createdTableIds: string[];
    resolveRun: (o: AnalysisOutcome) => void;
    runStarted: Promise<void>;
  } = {
    labels,
    createdTableIds,
    resolveRun: (o) => release(o),
    runStarted,
    createTable: async (tableType, data, name) => {
      const nodeId = store.gen("table");
      createdTableIds.push(nodeId);
      if (opts.applyWrites) store.dispatch({ type: "createTable", id: nodeId, tableType, data, name: name ?? "T" });
      return { nodeId, name: name ?? "T" };
    },
    updateTable: async (nodeId, data, label) => {
      labels.push(label);
      if (opts.applyWrites) store.dispatch({ type: "updateTable", id: nodeId, data, label: label ?? "Edit Table" });
    },
    createAnalysis: async (tableNodeId, _type, params, name) => {
      const nodeId = store.gen("analysis");
      store.dispatch({
        type: "create",
        node: { id: nodeId, type: "analysis", name: name ?? "Analysis", parentId: tableNodeId, analysisType: "compare-two-groups", analysisParams: params },
      });
      started();
      const outcome = opts.deferredRun ? await pending : P_OUTCOME;
      if (!("error" in outcome)) store.dispatch({ type: "cacheAnalysisResult", id: nodeId, result: outcome });
      return { nodeId, name: name ?? "Analysis", outcome };
    },
    createGraph: async (_t, graphType) => ({ nodeId: store.gen("graph"), name: graphType }),
    createFigure: async (ids) => ({ nodeId: store.gen("figure"), name: `Figure ${ids.length}` }),
    exportFile: async (req) => ({ path: `/tmp/${req.fileName}` }),
    readTableData: (nodeId: string) => store.tableData(nodeId),
    undo: async () => {
      const label = store.state().past.at(-1)?.label ?? null;
      store.dispatch({ type: "undo" });
      return label;
    },
    redo: async () => {
      const label = store.state().future.at(-1)?.label ?? null;
      store.dispatch({ type: "redo" });
      return label;
    },
  };
  return host;
}

const ANALYZE_WF: Workflow = {
  id: "w759",
  name: "W759",
  steps: [
    { kind: "import", id: "s1", tableType: "xy", sourceName: "plate.csv" },
    {
      kind: "analyze",
      id: "s2",
      table: { source: "import-step", stepId: "s1" },
      analysisType: "compare-two-groups",
      params: { sets: ["Y1"], paired: false } as never,
    },
    {
      kind: "branch",
      id: "s3",
      condition: { kind: "analysis-p-below", step: "s2", threshold: 0.05 },
      thenSteps: ["s4"],
    },
    { kind: "graph", id: "s4", table: { source: "import-step", stepId: "s1" }, graphType: "xy-scatter", options: {} as never },
  ],
};

async function test759Stale(): Promise<void> {
  const store = headlessStore();
  const host = verifyHost(store, { applyWrites: true, deferredRun: true });
  const reportPromise = runWorkflow(ANALYZE_WF, host, { inputs: [XY] });
  await host.runStarted;
  const tableId = host.createdTableIds[0]!;
  store.dispatch({ type: "updateTable", id: tableId, data: MUTATED, label: "Typing" });
  host.resolveRun(P_OUTCOME);
  const report = await reportPromise;
  const s2 = report.steps.find((s) => s.stepId === "s2");
  check("759 stale: analyze step does not report success", s2?.status === "failed", `got ${s2?.status}: ${s2?.message}`);
  check("759 stale: failure names the mid-run change", /changed while/.test(s2?.message ?? ""), s2?.message);
  check("759 stale: branch cannot consume the discarded outcome", report.steps.find((s) => s.stepId === "s3")?.status === "failed");
  check("759 stale: gated graph is not-run", report.steps.find((s) => s.stepId === "s4")?.status === "not-run");
}

async function test759Fresh(): Promise<void> {
  const store = headlessStore();
  const host = verifyHost(store, { applyWrites: true });
  const report = await runWorkflow(ANALYZE_WF, host, { inputs: [XY] });
  check("759 fresh: unchanged table still succeeds end-to-end", report.status === "succeeded", JSON.stringify(report.flags));
  check(
    "759 fresh: branch consumed the outcome (gated graph ran)",
    report.steps.find((s) => s.stepId === "s4")?.status === "succeeded",
  );
}

const CLEAN_WF: Workflow = {
  id: "w759c",
  name: "W759C",
  steps: [
    { kind: "import", id: "s1", tableType: "xy", sourceName: "plate.csv" },
    { kind: "clean", id: "s2", table: { source: "import-step", stepId: "s1" }, ops: [{ op: "drop-empty-rows" }] },
  ],
};

async function test759CleanRefused(): Promise<void> {
  const store = headlessStore();
  const host = verifyHost(store, { applyWrites: false });
  const report = await runWorkflow(CLEAN_WF, host, { inputs: [XY] });
  const s1 = report.steps.find((s) => s.stepId === "s1");
  const s2 = report.steps.find((s) => s.stepId === "s2");
  check("759 phantom import: step fails when the node never appeared", s1?.status === "failed", `got ${s1?.status}`);
  check("759 phantom import: dependent clean is not-run", s2?.status === "not-run", `got ${s2?.status}`);
}

async function test759CleanApplied(): Promise<void> {
  const store = headlessStore();
  const host = verifyHost(store, { applyWrites: true });
  const report = await runWorkflow(CLEAN_WF, host, { inputs: [XY] });
  const s2 = report.steps.find((s) => s.stepId === "s2");
  check("759 clean applied: step succeeds", s2?.status === "succeeded", s2?.message);
  check("762 clean label: engine passes its label to the host", host.labels[0] === "Workflow clean", `got ${String(host.labels[0])}`);
  const tableId = host.createdTableIds[0]!;
  check("759 clean applied: blank row dropped in the store", store.tableData(tableId)?.rows.length === 2);
  check("762 clean label: undo entry carries the engine label", store.state().past.at(-1)?.label === "Workflow clean", store.state().past.at(-1)?.label);
  const undone = await host.undo?.();
  check("762 host undo: returns the label and restores the row", undone === "Workflow clean" && store.tableData(tableId)?.rows.length === 3);
}

// ── MCP deps for 760/761/762 ───────────────────────────────────────────

function mcpDeps(store: Store): JobDeps {
  const never = (): never => {
    throw new Error("unused in this lane");
  };
  return {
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
    createAnalysis: (parentId, analysisType, analysisParams) => {
      const id = store.gen("analysis");
      store.dispatch({ type: "create", node: { id, type: "analysis", name: "Analysis", parentId, analysisType, analysisParams } });
      return id;
    },
    actions: {
      createTable: never,
      createTableWithData: (tableType: string, data: TableData, name: string) => {
        const id = store.gen("table");
        store.dispatch({ type: "createTable", id, tableType: tableType as never, data, name });
      },
      createSimulatedTable: never,
      updateTable: (id: string, data: TableData, label: string) => store.dispatch({ type: "updateTable", id, data, label }),
      removeDataSet: never,
      convertTableToNested: never,
      convertNestedImportToNested: never,
      duplicateFamily: never,
      duplicateNode: never,
      renameNode: (id: string, name: string) => store.dispatch({ type: "rename", id, name }),
      removeNode: never,
      reorderTables: never,
      reorderChildren: never,
      undo: () => store.dispatch({ type: "undo" }),
      redo: () => store.dispatch({ type: "redo" }),
      createGraph: never,
      updateGraph: never,
      setGraphSources: never,
      repointAnalysis: never,
      changeGraphType: never,
      cloneGraph: never,
      unifyGraphs: never,
      createFigure: never,
      updateFigure: never,
      createInfoSheet: never,
      updateInfoSheet: never,
      mergeProject: never,
      setGraphFrozen: never,
      addDrawingObject: never,
      updateDrawingObject: never,
      deleteDrawingObject: never,
      arrangeDrawingObjects: never,
      saveLayout: never,
      applyLayout: never,
      renameLayout: never,
      updateLayout: never,
      deleteLayout: never,
      getTabEntries: () => [],
      openTab: never,
      closeTab: never,
      activateTab: never,
    } as unknown as JobDeps["actions"],
  };
}

const job = (action: string, args: unknown, id = "job-plane") => ({
  job_id: id,
  project_id: "project-1",
  action,
  args,
  status: "queued" as const,
});

async function expectThrow(name: string, fn: () => Promise<unknown> | unknown): Promise<string> {
  try {
    await fn();
  } catch (err) {
    check(name, err instanceof Error, String(err));
    return err instanceof Error ? err.message : String(err);
  }
  check(name, false, "did not throw");
  return "";
}

// ── 760 ────────────────────────────────────────────────────────────────

async function test760(): Promise<void> {
  const store = headlessStore();
  const tableId = store.gen("table");
  store.dispatch({ type: "createTable", id: tableId, tableType: "xy", data: XY, name: "Assay 1" });
  const deps = mcpDeps(store);
  const MISSING_T = "table_missing1";
  const MISSING_G = "graph_missing1";
  const nodesBefore = Object.keys(store.state().nodes).length;

  const m1 = await expectThrow("760 create-analysis missing table throws", () =>
    executeJob(job("create-analysis", { table_id: MISSING_T, analysis_type: "compare-two-groups", params: {} }), deps),
  );
  check("760 create-analysis: canonical core", m1.includes(`table with id “${MISSING_T}” in this project`), m1);

  const m2 = await expectThrow("760 write-table missing table throws", () =>
    executeJob(job("write-table", { table_id: MISSING_T, columns: XY.columns, rows: XY.rows }), deps),
  );
  check("760 write-table: canonical core", m2.includes(`table with id “${MISSING_T}” in this project`), m2);

  const m3 = await expectThrow("760 build-graph missing table throws", () =>
    executeJob(job("build-graph", { table_id: MISSING_T, graph_type: "xy-scatter" }), deps),
  );
  check("760 build-graph: canonical core", m3.includes(`table with id “${MISSING_T}” in this project`), m3);

  const m4 = await expectThrow("760 update-graph missing graph throws", () =>
    executeJob(job("update-graph", { graph_id: MISSING_G, options: { title: "x" } }), deps),
  );
  check("760 update-graph: canonical core", m4.includes(`graph with id “${MISSING_G}” in this project`), m4);

  check("760: no failure created a node", Object.keys(store.state().nodes).length === nodesBefore);

  // UI half: the reducer refuses a child under a missing parent and
  // changes nothing (the no-mutation half of the contract).
  const before = store.state();
  store.dispatch({
    type: "create",
    node: { id: "analysis_phantom", type: "analysis", name: "A", parentId: MISSING_T, analysisType: "compare-two-groups", analysisParams: {} as never },
  });
  check("760 ui-store: missing-parent create changes nothing", store.state() === before && !("analysis_phantom" in store.state().nodes));

  // Workflow half: a host throwing the canonical message surfaces it
  // verbatim inside the failed step (no rewording by the engine).
  const wf: Workflow = {
    id: "w760",
    name: "W760",
    steps: [
      {
        kind: "analyze",
        id: "s1",
        table: { source: "run-input", index: 0, tableType: "xy" },
        analysisType: "compare-two-groups",
        params: { sets: ["Y1"], paired: false } as never,
      },
    ],
  };
  const throwingHost: WorkflowHost = {
    createTable: async (_t, _d, name) => ({ nodeId: "t", name: name ?? "T" }),
    updateTable: async () => {},
    createAnalysis: async () => {
      throw new Error(`No table with id “${MISSING_T}” in this project.`);
    },
    createGraph: async () => ({ nodeId: "g", name: "G" }),
    createFigure: async () => ({ nodeId: "f", name: "F" }),
    exportFile: async (req) => ({ path: `/tmp/${req.fileName}` }),
  };
  const report = await runWorkflow(wf, throwingHost, { inputs: [XY] });
  const s1 = report.steps[0];
  check("760 workflow: host missing-id error fails the step with the core intact", s1?.status === "failed" && (s1?.message ?? "").includes(`table with id “${MISSING_T}” in this project`), s1?.message);
}

// ── 761 ────────────────────────────────────────────────────────────────

async function test761(): Promise<void> {
  const store = headlessStore();
  const tableId = store.gen("table");
  store.dispatch({ type: "createTable", id: tableId, tableType: "xy", data: XY, name: "Assay 1" });
  const takenId = store.gen("graph");
  store.dispatch({
    type: "create",
    node: { id: takenId, type: "graph", name: "Taken", parentId: tableId, graphType: "xy-scatter", graphOptions: {} as never },
  });
  const createdOptions: { title?: string }[] = [];
  const renamed: [string, string][] = [];
  const deps = mcpDeps(store);
  deps.actions = {
    ...(deps.actions as object),
    // Create-with-name (762 remainder, shipped on main): the name rides
    // the create as its 5th arg and the node takes it in the same undo
    // step — there is no follow-up renameNode call to observe. The mock
    // honours the 5th arg and really creates the node, mirroring the
    // store action (plane8 lane B follow-up to the stale 3-arg mock).
    createGraph: (p: string, t: string, options: { title?: string }, _src?: unknown, name?: string) => {
      createdOptions.push(options ?? {});
      const id = store.gen("graph");
      store.dispatch({
        type: "create",
        node: { id, type: "graph", name: name ?? "Graph", parentId: p, graphType: t, graphOptions: options ?? ({} as never) } as never,
      });
      return id;
    },
    renameNode: (id: string, name: string) => {
      renamed.push([id, name]);
      store.dispatch({ type: "rename", id, name });
    },
  } as unknown as JobDeps["actions"];

  await executeJob(job("build-graph", { table_id: tableId, graph_type: "xy-scatter" }), deps);
  // The reducer uniquifies the seeded name ("Assay 1" -> "Assay 1 1");
  // the suggestion is the node's actual name, exactly as the UI
  // store's createGraph (`title: parent.name`) produces it.
  const actualTableName = store.state().nodes[tableId]!.name;
  check("761 defaults: title autocompletes from the table (UI semantics)", createdOptions[0]?.title === actualTableName, `got ${JSON.stringify(createdOptions[0]?.title)} want ${actualTableName}`);

  await executeJob(job("build-graph", { table_id: tableId, graph_type: "xy-scatter", options: { title: "Mine" } }), deps);
  check("761 explicit title wins over the suggestion", createdOptions[1]?.title === "Mine", `got ${JSON.stringify(createdOptions[1]?.title)}`);

  await executeJob(job("build-graph", { table_id: tableId, graph_type: "xy-scatter", name: "My Graph" }), deps);
  check("761 name: node takes the requested name at create (one undo step, no rename follow-up)", Object.values(store.state().nodes).some((n) => n.name === "My Graph") && renamed.length === 0);
  check("761 name: title follows the requested name", createdOptions[2]?.title === "My Graph", `got ${JSON.stringify(createdOptions[2]?.title)}`);

  const createsBefore = createdOptions.length;
  const msg = await expectThrow("761 duplicate name throws", () =>
    executeJob(job("build-graph", { table_id: tableId, graph_type: "xy-scatter", name: "Taken" }), deps),
  );
  check("761 duplicate name: refusal names the clash", /Taken/.test(msg) && /already|exists/.test(msg), msg);
  check("761 duplicate name: nothing was created", createdOptions.length === createsBefore);
}

// ── 762 ────────────────────────────────────────────────────────────────

async function test762(): Promise<void> {
  const store = headlessStore();
  const tableId = store.gen("table");
  store.dispatch({ type: "createTable", id: tableId, tableType: "xy", data: XY, name: "Assay 1" });
  const deps = mcpDeps(store);
  const edited: TableData = { ...XY, rows: XY.rows.map((r, i) => (i === 0 ? [r[0], r[1], "42"] : r)) };

  await executeJob(
    job("write-table", { table_id: tableId, columns: edited.columns, rows: edited.rows.map((r) => r.map((c, i) => (c === null || i === 0 ? c : Number(c)))), label: "Typing" }),
    deps,
  );
  check("762 mcp: caller label lands in the undo entry verbatim", store.state().past.at(-1)?.label === "Typing", store.state().past.at(-1)?.label);
  const undone = await executeJob(job("undo", {}), deps);
  check("762 mcp undo job: reports the same label", (undone.result as { undone?: string }).undone === "Typing", JSON.stringify(undone.result));
  check("762 mcp undo job: data restored", store.tableData(tableId)?.rows[0]?.[2] === "10");

  const runnerSrc = readFileSync("src/workflows/run.ts", "utf8");
  check("762 host surface: WorkflowHost declares undo/redo", /undo\?\(/.test(runnerSrc) && /redo\?\(/.test(runnerSrc));
  check("759 host surface: WorkflowHost declares readTableData", /readTableData\?\((nodeId:|nodeId\?:)/.test(runnerSrc) || runnerSrc.includes("readTableData?"));
  check("762 host surface: updateTable takes a label", /updateTable\(nodeId: string, data: TableData, label\?: string\)/.test(runnerSrc));
}

async function main(): Promise<void> {
  await test759Stale();
  await test759Fresh();
  await test759CleanRefused();
  await test759CleanApplied();
  await test760();
  await test761();
  await test762();
  await tick();
  console.log(failures === 0 ? `\nplane/equiv-staleness: all ${checks} checks passed` : `\nplane/equiv-staleness: ${failures}/${checks} check(s) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

await main();
