/// <reference types="node" />
// Plane 31 Lane A (#373 receipts/context, stacked on #373 454af584 +
// #380 f12ddc37 integrated onto main 23729c29): post-commit receipts
// survive a tab switch during settle, retry receipts recheck the
// project before scanning, concurrent same-operation imports claim
// once, on-import workflow outcome is explicit (never run in the
// wrong project), workflow-host creates patch/rename in the create
// tick with no post-settle throw, a committing CSV import settled
// after the TTL still adopts on status, and duplicateProjectTab
// strips the import operation id. Behavioural pins only, using
// exports that exist on the integrated base so the same file fails
// there.
import { strict as assert } from "node:assert";
import { createCsvImportSession } from "../../src/plugins/host-import-csv";
import { sha256 } from "../../src/lib/release-source";
import { WORKFLOW_LIBRARY_KEY } from "../../src/lib/workflow-library";
import { operationContext } from "../../src/services/context";
import { executeCreateTable, executeImportDataFile } from "../../src/store/mcp-dispatch-tables";
import type { JobDeps } from "../../src/store/mcp-dispatch-types";
import {
  duplicateProjectTab,
  makeInitialState,
  reducer,
  type ProjectState,
} from "../../src/store/use-project-store";
import type { ProjectNode, TableData, TableType } from "../../src/store/types";
import { createProductionWorkflowHost } from "../../src/store/workflow-host";
import type { McpJob } from "../../src/native";

let passed = 0;
let failed = 0;
async function section(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`ok - ${name}`);
  } catch (err) {
    failed++;
    console.log(`FAIL - ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

const ORIGIN = "https://lab.example.invalid";
const CSV_TEXT = "Sample,A,B\r\nA1,1,2\r\n";
const OP_ID = "123e4567-e89b-42d3-a456-426614174000";
const GRANTS = [
  "create-table", "read-table", "run-analysis", "write-analysis",
  "update-table", "create-graph", "create-figure", "export",
] as const;
const tick = (ms = 25) => new Promise<void>((r) => setTimeout(r, ms));

// ---------- MCP import/create harness ----------
// Two projects (tabs). A create dispatch is recorded against the
// project active at dispatch time but only becomes visible on flush
// (the deferred React commit); flush may switch the active project,
// modelling a tab switch during settle.
type ProjectId = "a" | "b";
interface PendingCreate {
  origin: ProjectId;
  id: string;
  tableType: TableType;
  data?: TableData;
  name?: string;
  releaseSource?: ProjectNode["releaseSource"];
}
function mcpHarness(opts: { switchOnFlush?: boolean; gateFlush?: boolean } = {}) {
  const projects: Record<ProjectId, ProjectState> = { a: makeInitialState(), b: makeInitialState() };
  const initialTables = {
    a: Object.values(projects.a.nodes).filter((n) => n.type === "table").length,
    b: Object.values(projects.b.nodes).filter((n) => n.type === "table").length,
  };
  let active: ProjectId = "a";
  let seq = 0;
  let createCount = 0;
  let deferCreates = true;
  const pending: PendingCreate[] = [];
  let releaseGate: () => void = () => {};
  const gate = opts.gateFlush
    ? new Promise<void>((r) => { releaseGate = r; })
    : Promise.resolve();

  const applyCreate = (p: PendingCreate) => {
    projects[p.origin] = reducer(projects[p.origin], {
      type: "createTable", id: p.id, tableType: p.tableType,
      data: p.data, name: p.name, releaseSource: p.releaseSource,
    });
  };
  const recordCreate = (p: Omit<PendingCreate, "origin" | "id">) => {
    createCount++;
    const entry: PendingCreate = { ...p, origin: active, id: `created_${++seq}` };
    if (deferCreates) pending.push(entry);
    else applyCreate(entry);
    return entry.id;
  };
  const actions = {
    createTable: (tableType: TableType) => { recordCreate({ tableType }); },
    createTableWithData: (
      tableType: TableType, data: TableData, name: string,
      releaseSource?: ProjectNode["releaseSource"],
    ) => recordCreate({ tableType, data, name, releaseSource }),
    updateTable: () => {},
    renameNode: (id: string, name: string) => {
      projects[active] = reducer(projects[active], { type: "rename", id, name });
    },
    createGraph: () => "graph_1",
    createFigure: () => "figure_1",
    updateFigure: () => {},
  };
  const context = (jobId: string) => operationContext(
    "mcp",
    () => ({ projectId: active, revision: projects[active].revision }),
    jobId,
    [...GRANTS],
  );
  const deps = async (jobId: string, withRelease = true): Promise<JobDeps> => ({
    context: context(jobId),
    ...(withRelease
      ? {
          releaseOperationId: OP_ID,
          releaseReference: {
            pluginId: "example.plugin", origin: ORIGIN, labId: "lab", runId: "run",
            packageId: "pkg", version: 1,
            csvSha256: await sha256(new TextEncoder().encode(CSV_TEXT)),
          },
        }
      : {}),
    getState: () => projects[active],
    cacheAnalysisResult: () => {},
    actions: actions as unknown as JobDeps["actions"],
    io: {
      writeFile: async () => {},
      appVersion: async () => "0",
      readText: async () => CSV_TEXT,
      readPrismText: async () => CSV_TEXT,
      readPrismBytes: async () => new TextEncoder().encode(CSV_TEXT),
      readDataText: async () => CSV_TEXT,
      readDataBytes: async () => new TextEncoder().encode(CSV_TEXT),
    },
    flush: async () => {
      await gate;
      // The deferred commit lands in its origin project; a workflow
      // create after the import commits immediately (deferCreates off
      // once the first settle has run).
      deferCreates = false;
      while (pending.length) applyCreate(pending.shift()!);
      if (opts.switchOnFlush) active = "b";
    },
  });
  const job = (jobId: string, action: string, args: Record<string, unknown>): McpJob => ({
    job_id: jobId, project_id: "project-a", action, args, status: "queued",
  });
  return {
    projects, initialTables, deps, job,
    createCount: () => createCount,
    active: () => active,
    switchTo: (p: ProjectId) => { active = p; },
    releaseGate: () => releaseGate(),
    tablesIn: (p: ProjectId) =>
      Object.values(projects[p].nodes).filter((n) => n.type === "table"),
    importJob: (jobId = "job-import") =>
      job(jobId, "import-data-file", { path: "/tmp/results.csv", name: "Results" }),
  };
}
type Receipt = {
  table_id: string; name: string;
  release_source?: ProjectNode["releaseSource"];
  workflow_outcome?: { status: string; reason?: string; count?: number };
  workflow_reports?: unknown[];
};

await section("MCP import: deferred settle + tab switch -> one table + receipt", async () => {
  const h = mcpHarness({ switchOnFlush: true });
  const done = await executeImportDataFile(h.importJob(), await h.deps("job-import"));
  const receipt = done.result as Receipt;
  assert.equal(h.active(), "b", "tab switched during settle");
  assert.equal(h.createCount(), 1, "exactly one create dispatch");
  assert.equal(h.tablesIn("a").length, h.initialTables.a + 1, "one table in origin project");
  assert.equal(h.tablesIn("b").length, h.initialTables.b, "no table in switched-to project");
  assert.ok(h.projects.a.nodes[receipt.table_id], "receipt id is the origin table");
  assert.equal(receipt.name, h.projects.a.nodes[receipt.table_id]?.name,
    "captured receipt names the table as it landed");
  assert.equal(receipt.release_source?.importOperationId, OP_ID);
  assert.deepEqual(receipt.workflow_outcome, { status: "none" }, "explicit no-workflow outcome");
  assert.equal(done.created?.table_id, receipt.table_id);
});

await section("MCP create: deferred settle + tab switch -> one table + receipt", async () => {
  const h = mcpHarness({ switchOnFlush: true });
  const done = await executeCreateTable(
    h.job("job-create", "create-table", {
      table_type: "column", name: "Created",
      columns: ["Title", "A"], rows: [["r1", "1"]],
    }),
    await h.deps("job-create", false),
  );
  const receipt = done.result as Receipt;
  assert.equal(h.createCount(), 1);
  assert.equal(h.tablesIn("a").length, h.initialTables.a + 1);
  assert.equal(h.tablesIn("b").length, h.initialTables.b);
  assert.ok(h.projects.a.nodes[receipt.table_id], "receipt id is the origin table");
  assert.equal(receipt.name, h.projects.a.nodes[receipt.table_id]?.name,
    "captured receipt names the table as it landed");
});

await section("MCP create (empty): deferred settle + tab switch -> receipt", async () => {
  const h = mcpHarness({ switchOnFlush: true });
  const done = await executeCreateTable(
    h.job("job-create-empty", "create-table", { table_type: "column" }),
    await h.deps("job-create-empty", false),
  );
  const receipt = done.result as Receipt;
  assert.ok(receipt.table_id, "receipt carries the created id");
  assert.equal(h.tablesIn("a").length, h.initialTables.a + 1);
  assert.equal(h.tablesIn("b").length, h.initialTables.b);
  assert.ok(h.projects.a.nodes[receipt.table_id], "receipt id is the origin table");
});

await section("MCP import retry in same project returns receipt, workflows not re-run", async () => {
  const h = mcpHarness();
  const first = await executeImportDataFile(h.importJob("job-1"), await h.deps("job-1"));
  const retry = await executeImportDataFile(h.importJob("job-2"), await h.deps("job-2"));
  assert.equal((retry.result as Receipt).table_id, (first.result as Receipt).table_id);
  assert.deepEqual((retry.result as Receipt).workflow_outcome,
    { status: "not-run", reason: "already-imported" });
  assert.equal(h.createCount(), 1, "retry never recreates");
  assert.equal(h.tablesIn("a").length, h.initialTables.a + 1);
});

await section("MCP import retry after tab switch is rejected before scan/return", async () => {
  const h = mcpHarness();
  const first = await executeImportDataFile(h.importJob("job-1"), await h.deps("job-1"));
  const created = h.projects.a.nodes[(first.result as Receipt).table_id]!;
  // A duplicated tab carries a copy of the imported table (same
  // operation id). The retry context was captured in project a; the
  // switch lands while the retry reads the file, before its scan.
  const retryDeps = await h.deps("job-2");
  const copy = structuredClone(created);
  h.projects.b = {
    ...h.projects.b,
    nodes: { ...h.projects.b.nodes, [copy.id]: copy },
    rootOrder: [...h.projects.b.rootOrder, copy.id],
  };
  h.switchTo("b");
  await assert.rejects(
    executeImportDataFile(h.importJob("job-2"), retryDeps),
    /project changed/i,
    "switched retry must not return the other project's receipt",
  );
  assert.equal(h.createCount(), 1, "no second create");
});

await section("MCP import concurrent same operation id -> one table, both receipts", async () => {
  const h = mcpHarness({ gateFlush: true });
  const deps1 = await h.deps("job-1");
  const deps2 = await h.deps("job-2");
  const p1 = executeImportDataFile(h.importJob("job-1"), deps1);
  await tick(50);
  const p2 = executeImportDataFile(h.importJob("job-2"), deps2);
  await tick(50);
  const createsBeforeRelease = h.createCount();
  h.releaseGate();
  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(createsBeforeRelease, 1, "duplicate waits on the claim instead of creating");
  assert.equal(h.createCount(), 1, "exactly one create dispatch");
  assert.equal(h.tablesIn("a").length, h.initialTables.a + 1, "exactly one imported table");
  assert.equal((r1.result as Receipt).table_id, (r2.result as Receipt).table_id,
    "both callers reconcile to the one receipt");
});

// ---------- On-import workflow outcome ----------
function seedSavedWorkflow() {
  const store = new Map<string, string>();
  store.set(WORKFLOW_LIBRARY_KEY, JSON.stringify([{
    id: "wf-laneA", name: "Lane A on import",
    triggers: { onImport: { tableType: "column" } },
    steps: [{ kind: "import", id: "imp", tableType: "column" }],
  }]));
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
  };
  return () => { delete (globalThis as { localStorage?: unknown }).localStorage; };
}

await section("on-import workflow ran outcome is explicit in the receipt", async () => {
  const clear = seedSavedWorkflow();
  try {
    const h = mcpHarness();
    const done = await executeImportDataFile(h.importJob(), await h.deps("job-import"));
    const receipt = done.result as Receipt;
    assert.deepEqual(receipt.workflow_outcome, { status: "ran", count: 1 });
    assert.equal(receipt.workflow_reports?.length, 1, "reports still ride the receipt");
    assert.equal(h.tablesIn("a").length, h.initialTables.a + 2,
      "imported table + workflow import table");
  } finally { clear(); }
});

await section("context change during settle: workflows not run in wrong project", async () => {
  const clear = seedSavedWorkflow();
  try {
    const h = mcpHarness({ switchOnFlush: true });
    const done = await executeImportDataFile(h.importJob(), await h.deps("job-import"));
    const receipt = done.result as Receipt;
    assert.deepEqual(receipt.workflow_outcome,
      { status: "not-run", reason: "project-changed" });
    assert.equal(receipt.workflow_reports, undefined, "no workflow ran");
    assert.equal(h.tablesIn("a").length, h.initialTables.a + 1, "only the imported table");
    assert.equal(h.tablesIn("b").length, h.initialTables.b,
      "workflow created nothing in the switched-to project");
    assert.ok(h.projects.a.nodes[receipt.table_id], "receipt still returned");
  } finally { clear(); }
});

// ---------- Workflow-host same-tick patch/rename ----------
function workflowHarness() {
  let active: ProjectId = "a";
  const nodes = new Map<string, ProjectNode>();
  nodes.set("t1", {
    id: "t1", type: "table", name: "Data", parentId: null, tableType: "column",
    data: { columns: ["Title", "A"], rows: [["r1", "1"]] },
  });
  const context = operationContext(
    "workflow", () => ({ projectId: active, revision: 0 }), "wf-job", [...GRANTS],
  );
  const deps = {
    context,
    getSheets: () => [],
    createTableWithData: (tableType: TableType, data: TableData, name: string) => {
      const id = "wt1";
      nodes.set(id, { id, type: "table", name, parentId: null, tableType, data });
      active = "b"; // tab switch lands during the settle window
      return id;
    },
    getNode: (id: string) => (active === "a" ? nodes.get(id) : undefined),
    updateTable: () => {},
    createAnalysis: () => {
      const id = "wa1";
      nodes.set(id, {
        id, type: "analysis", name: "Analysis", parentId: "t1", tableType: "column",
      });
      active = "b";
      return id;
    },
    renameNode: (id: string, name: string) => {
      const node = nodes.get(id);
      if (node) node.name = name;
    },
    createGraph: () => "wg1",
    createFigure: () => {
      const id = "wf1";
      nodes.set(id, { id, type: "figure", name: "Figure", parentId: null, figureTitle: "" });
      active = "b";
      return id;
    },
    updateFigure: (id: string, patch: Partial<{ figureTitle: string; dpi: string }>) => {
      const node = nodes.get(id) as (ProjectNode & Record<string, unknown>) | undefined;
      if (node) Object.assign(node, patch);
    },
  };
  return { host: createProductionWorkflowHost(deps as never), nodes };
}

await section("workflow createFigure: patch applied in create tick, no post-settle throw", async () => {
  const h = workflowHarness();
  const made = await h.host.createFigure([], { title: "Lane A figure", dpi: "300" });
  assert.equal(made.nodeId, "wf1");
  assert.equal(h.nodes.get("wf1")?.figureTitle, "Lane A figure", "title patch landed");
  assert.equal((h.nodes.get("wf1") as { dpi?: string })?.dpi, "300", "dpi patch landed");
});

await section("workflow createTable: no post-settle throw after tab switch", async () => {
  const h = workflowHarness();
  const made = await h.host.createTable("column",
    { columns: ["Title", "A"], rows: [["r1", "1"]] }, "Workflow table");
  assert.equal(made.nodeId, "wt1");
  assert.equal(made.name, "Workflow table");
  assert.ok(h.nodes.has("wt1"), "table exists in origin project");
});

await section("workflow createAnalysis: rename same tick, explicit not-run outcome", async () => {
  const h = workflowHarness();
  const made = await h.host.createAnalysis("t1", "compare-two-groups", {}, "Lane A analysis");
  assert.equal(made.nodeId, "wa1");
  assert.equal(h.nodes.get("wa1")?.name, "Lane A analysis", "rename landed in create tick");
  assert.ok("error" in made.outcome, "outcome is explicit, not a throw");
  assert.match((made.outcome as { error: string }).error, /project changed|not run/i);
});

// ---------- CSV session late settle ----------
await section("CSV status adopts a committing import settled after the TTL", async () => {
  const state = { nodes: {}, rootOrder: [], childOrder: {}, activeNodeId: null, revision: 0 } as never;
  let pending: ProjectNode | undefined;
  let time = 0;
  const session = createCsvImportSession(
    { id: "example.plugin", networkHosts: [ORIGIN] },
    {
      get: () => state,
      title: () => "Untitled",
      now: () => time,
      confirm: async () => true,
      create: (_expected, tableType, data, name, source) => {
        pending = {
          id: "fresh", type: "table", name, parentId: null, tableType, data,
          releaseSource: source,
        } as ProjectNode;
        throw new Error("ack lost after dispatch");
      },
    },
  );
  const { operationId } = await session.handle({ action: "target" }) as { operationId: string };
  await session.handle({
    action: "confirm", operationId, name: "Results",
    releaseSource: {
      origin: ORIGIN, labId: "lab", runId: "run", packageId: "pkg", version: 1,
      csvSha256: await sha256(new TextEncoder().encode(CSV_TEXT)),
    },
  });
  await assert.rejects(
    session.handle({ action: "commit", operationId, dataBase64: btoa(CSV_TEXT) }),
    /ack lost/,
  );
  // The store settles only after the two-minute TTL has passed.
  time = 10 * 60_000;
  assert.deepEqual(await session.handle({ action: "status", operationId }),
    { status: "unresolved" }, "nothing to adopt before settle");
  const st = state as unknown as { nodes: Record<string, ProjectNode>; rootOrder: string[] };
  st.nodes[pending!.id] = pending!;
  st.rootOrder.push(pending!.id);
  const after = await session.handle({ action: "status", operationId }) as
    { status: string; table_id?: string };
  assert.equal(after.status, "imported", "read-only adoption is not gated by the write TTL");
  assert.equal(after.table_id, "fresh");
  assert.equal(st.rootOrder.length, 1, "exactly one table");
  await assert.rejects(
    session.handle({ action: "commit", operationId, dataBase64: btoa(CSV_TEXT) }),
    /fresh confirmation/,
    "expiry still gates writes: commit retry never recreates",
  );
});

// ---------- duplicateProjectTab ----------
await section("duplicateProjectTab strips importOperationId, keeps provenance", async () => {
  const table: ProjectNode = {
    id: "t", type: "table", name: "Results", parentId: null, tableType: "column",
    data: { columns: ["Title", "A"], rows: [["r1", "1"]] },
    releaseSource: {
      pluginId: "example.plugin", origin: ORIGIN, labId: "lab", runId: "run",
      packageId: "pkg", version: 1, csvSha256: "a".repeat(64),
      tableSha256: "b".repeat(64), importOperationId: OP_ID,
    },
  };
  const source: ProjectState = {
    ...makeInitialState(), nodes: { t: table }, rootOrder: ["t"],
    childOrder: { t: [] }, activeNodeId: "t",
  };
  const copy = duplicateProjectTab(source, "tab-copy");
  const copied = Object.values(copy.nodes).find((n) => n.type === "table");
  assert.ok(copied, "copied table exists");
  assert.equal(copied.releaseSource?.importOperationId, undefined,
    "operation id stripped so the copy cannot answer a retry");
  assert.equal(copied.releaseSource?.packageId, "pkg", "provenance kept");
  assert.equal(copied.releaseSource?.tableSha256, "b".repeat(64), "digest kept");
  assert.equal(table.releaseSource?.importOperationId, OP_ID, "source untouched");
});

console.log(`plane31/373-laneA-receipts: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
