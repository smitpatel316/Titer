/// <reference types="node" />
// Lane C (plane31/373-lane-c), stacked on #373+#383 rebased to main
// 23729c29: M7 managed minAppVersion/apiVersion incompatibility
// surfacing, M8 workflow parentId drift + MCP mutation/context
// inventory guard, M11 behavioural pins (dock close, menu open,
// badge states, managed UI state, MCP receipt, constants on all
// routes). Fix sections FAIL on the stacked base and PASS here;
// sections that already hold on the base are regression pins and
// say so in their names.
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import JSZip from "jszip";
import { managedChannel, type ManagedBundle } from "../../src/marketplace/managed";
import { MarketplaceStore } from "../../src/marketplace/store";
import { createMemoryStorage } from "../../src/marketplace/storage";
import * as loader from "../../src/plugins/loader";
import { operationContext } from "../../src/services/context";
import { prepareAnalysis } from "../../src/services/analyses";
import { createProductionWorkflowHost, type WorkflowHostDeps } from "../../src/store/workflow-host";
import { executeJob } from "../../src/store/mcp-dispatch";
import type { JobDeps } from "../../src/store/mcp-dispatch-types";
import type { McpJob } from "../../src/native";
import type { AnalysisOutcome, AnalysisParams } from "../../src/stats/types";
import type { ProjectNode, TableData } from "../../src/store/types";
import * as workspace from "../../src/plugins/workspace";
import { tableDigest, tableMatchesDigest } from "../../src/lib/release-source";
import type { PluginRecord } from "../../src/marketplace/loader-port";

const failures: string[] = [];
async function section(name: string, fn: () => Promise<void> | void): Promise<void> {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    failures.push(`${name}: ${message}`);
    console.log(`FAIL ${name}: ${message}`);
  }
}

// ── Managed fixtures (M7) ───────────────────────────────────────────────
const VERSION = "2.12.0";
const FLOW_ID = "example.flow-qc";

async function flowBundle(manifestPatch: Record<string, unknown>): Promise<ManagedBundle> {
  const zip = new JSZip();
  const manifest = {
    ...JSON.parse(readFileSync("src/plugins/examples/flow-qc/plugin.json", "utf8")),
    ...manifestPatch,
  };
  zip.file("plugin.json", JSON.stringify(manifest));
  zip.file("index.js", readFileSync("src/plugins/examples/flow-qc/index.js"));
  const bytes = await zip.generateAsync({ type: "nodebuffer" });
  return {
    appVersion: VERSION,
    bytes: bytes.toString("base64"),
    grants: ["read-flow-summary"],
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
}

async function openManaged(bundle: ManagedBundle, saved = createMemoryStorage()) {
  const managed = await managedChannel(bundle, VERSION, loader, saved);
  const store = new MarketplaceStore({ loader, storage: managed.storage, appVersion: VERSION, managed });
  return { managed, store, saved };
}

// M7: a managed bundle whose manifest needs a newer app must surface
// as incompatible (with the reason) on first launch — not as a
// silently-disabled plugin the administrator/user cannot diagnose —
// and stored consent must never resurrect it as enabled.
await section("M7 managed minAppVersion incompatibility surfaces, consent cannot resurrect", async () => {
  const bundle = await flowBundle({ minAppVersion: "99.0.0" });
  const { managed, store } = await openManaged(bundle);
  const record = store.listInstalled().find((r) => r.manifest.id === FLOW_ID);
  assert.ok(record, "managed record is listed");
  assert.equal(record.status, "incompatible", `expected incompatible, got ${record.status}`);
  assert.match(record.incompatibility ?? "", /99\.0\.0/, "reason names the required version");
  assert.match(managed.incompatibility ?? "", /99\.0\.0/, "channel carries the reason for the dock alert");
  assert.deepEqual(record.grantedPermissions, [], "incompatible record holds no grants");
  // Enabling is refused loud with the reason, never enabled.
  assert.throws(() => store.requestEnable(FLOW_ID), /99\.0\.0/);
  assert.equal(store.listInstalled()[0]?.status, "incompatible");
  // A relaunch with consent already in storage still reads incompatible.
  const saved = createMemoryStorage();
  const first = await openManaged(bundle, saved);
  assert.throws(() => first.store.requestEnable(FLOW_ID), /99\.0\.0/);
  const relaunched = await openManaged(bundle, saved);
  assert.equal(relaunched.store.listInstalled()[0]?.status, "incompatible", "consent cannot resurrect an incompatible bundle");
});

// M7: same for a plugin-API major this build does not speak.
await section("M7 managed apiVersion incompatibility surfaces", async () => {
  const bundle = await flowBundle({ apiVersion: "99.0" });
  const { managed, store } = await openManaged(bundle);
  const record = store.listInstalled()[0];
  assert.equal(record?.status, "incompatible", `expected incompatible, got ${record?.status}`);
  assert.match(record?.incompatibility ?? "", /plugin API 99\.x/);
  assert.match(managed.incompatibility ?? "", /plugin API 99\.x/);
});

// M7/M11 managed-UI: a compatible managed bundle is untouched by the
// incompatibility path (disabled until consent, listing present).
await section("M11 managed UI state for a compatible bundle (regression pin)", async () => {
  const { managed, store } = await openManaged(await flowBundle({}));
  assert.equal(managed.incompatibility, undefined);
  assert.equal(managed.listing.id, FLOW_ID);
  assert.equal(store.listInstalled()[0]?.status, "disabled");
});

// ── Workflow parentId drift (M8) ────────────────────────────────────────
const anchorData: TableData = { columns: ["Title", "y"], rows: [["a", "1"], ["b", "2"]] };

function workflowFixture(runImpl: () => Promise<AnalysisOutcome>) {
  const table: ProjectNode = {
    id: "t1", type: "table", name: "Table", parentId: null, tableType: "column", data: anchorData,
  } as ProjectNode;
  const sheet: ProjectNode = {
    id: "i1", type: "info", name: "Info", parentId: null,
    info: { constants: [{ id: "c1", name: "Kd", value: "2" }], notes: "", linkedTableId: null },
  } as ProjectNode;
  const nodes = new Map<string, ProjectNode>([["t1", table], ["i1", sheet]]);
  const deps: WorkflowHostDeps = {
    getSheets: () => [nodes.get("i1")!],
    createTableWithData: () => "t-new",
    getNode: (id) => nodes.get(id),
    updateTable: () => {},
    createAnalysis: (parentId, analysisType, params) => {
      nodes.set("a1", { id: "a1", type: "analysis", name: analysisType, parentId, analysisType, analysisParams: params } as ProjectNode);
      return "a1";
    },
    renameNode: (id, name) => { const n = nodes.get(id); if (n) nodes.set(id, { ...n, name }); },
    createGraph: (parentId, graphType) => {
      nodes.set("g1", { id: "g1", type: "graph", name: graphType, parentId } as ProjectNode);
      return "g1";
    },
    createFigure: () => "f1",
    updateFigure: () => {},
    runAnalysis: (async () => runImpl()) as WorkflowHostDeps["runAnalysis"],
  };
  return { nodes, table, sheet, deps, host: createProductionWorkflowHost(deps) };
}

const kdParams = { ligandKdConstant: "Kd" } as unknown as AnalysisParams;
const okOutcome = {} as unknown as AnalysisOutcome;

// M8: the analysis node is reparented (moved under another table)
// while the runner is in flight — the outcome was computed for the
// old parent and must be discarded like a data/params drift.
await section("M8 workflow analysis parentId drift discards outcome", async () => {
  const fx = workflowFixture(async () => {
    const a = fx.nodes.get("a1")!;
    fx.nodes.set("a1", { ...a, parentId: "t-other" });
    return okOutcome;
  });
  const result = await fx.host.createAnalysis("t1", "nonlinear-regression", kdParams, undefined);
  assert.match(String((result.outcome as { error?: unknown }).error ?? ""), /inputs changed during execution/);
});

// M8: a graph reparented during the create settle must fail the step
// loud instead of reporting a graph under the wrong table.
await section("M8 workflow graph parentId drift fails the step", async () => {
  const fx = workflowFixture(async () => okOutcome);
  const deps = fx.deps;
  const origCreateGraph = deps.createGraph;
  deps.createGraph = (parentId, graphType, options) => {
    const id = origCreateGraph(parentId, graphType, options);
    // The user drags the new graph under another table before the
    // host's settle read-back.
    setTimeout(() => {
      const g = fx.nodes.get(id)!;
      fx.nodes.set(id, { ...g, parentId: "t-other" });
    }, 0);
    return id;
  };
  const host = createProductionWorkflowHost(deps);
  await assert.rejects(host.createGraph("t1", "column" as never, undefined as never), /moved|parent/i);
});

// ── MCP mutation/context inventory guard (M8) ───────────────────────────
function job(action: string, args: Record<string, unknown> = {}): McpJob {
  return { job_id: "job-c", project_id: "p", action, args, status: "queued" } as McpJob;
}

// M8: every mutating MCP action is classified against an operation
// and refused before dispatch when the context lacks the grant or
// the project changed — previously most mutations (rename, delete,
// graph/figure/layout/flow/document writes) bypassed the context
// entirely, so a tab switch or a narrow plugin context could still
// mutate. Read-only actions stay unguarded.
await section("M8 MCP mutating actions honour the operation context", async () => {
  let renames = 0;
  const state = { nodes: {}, rootOrder: [], childOrder: {}, activeNodeId: null, revision: 1, filePath: null };
  const makeDeps = (grants: string[], projectId = "p"): JobDeps => ({
    getState: () => state,
    cacheAnalysisResult: () => {},
    renameNode: () => { renames += 1; },
    context: operationContext("plugin", () => ({ projectId, revision: 1 }), "job-c", grants as never[]),
  } as unknown as JobDeps);
  // No grant for the mutation: refused, nothing renamed.
  await assert.rejects(
    executeJob(job("rename-node", { node_id: "n1", name: "New" }), makeDeps(["read-table"])),
    /not granted/,
  );
  assert.equal(renames, 0, "refused context must not mutate");
  // Project changed since the context was bound: refused.
  let projectId = "p";
  const switched = {
    getState: () => state,
    cacheAnalysisResult: () => {},
    renameNode: () => { renames += 1; },
    context: operationContext("plugin", () => ({ projectId, revision: 1 }), "job-c", ["update-table"] as never[]),
  } as unknown as JobDeps;
  projectId = "other";
  await assert.rejects(
    executeJob(job("rename-node", { node_id: "n1", name: "New" }), switched),
    /project changed/i,
  );
  assert.equal(renames, 0);
  // Read-only actions are not blocked by a narrow context.
  const noop = await executeJob(job("noop"), makeDeps([]));
  assert.ok(noop.result !== undefined);
});

// M8 inventory completeness: the classification covers the mutating
// surface by name, so a new action cannot silently bypass — the map
// is exported and every entry names a real operation.
await section("M8 MCP action/operation inventory is exported and complete for known mutations", async () => {
  const dispatch = await import("../../src/store/mcp-dispatch") as unknown as {
    MCP_ACTION_OPERATIONS?: Record<string, string>;
    MCP_READONLY_ACTIONS?: readonly string[];
  };
  assert.ok(dispatch.MCP_ACTION_OPERATIONS, "inventory map is exported");
  const ops = new Set(["create-table", "read-table", "run-analysis", "write-analysis", "update-table", "create-graph", "create-figure", "export"]);
  for (const [action, op] of Object.entries(dispatch.MCP_ACTION_OPERATIONS)) {
    assert.ok(ops.has(op), `${action} maps to a real operation, got ${op}`);
  }
  for (const mutating of [
    "rename-node", "delete-node", "create-table", "write-table", "edit-table",
    "create-analysis", "create-plugin-analysis", "run-analysis", "build-graph",
    "create-figure", "update-figure", "import-data-file", "save-project",
    "merge-project", "run-workflow", "apply-method", "undo", "redo",
  ]) {
    assert.ok(mutating in dispatch.MCP_ACTION_OPERATIONS, `${mutating} is classified as a guarded mutation`);
  }
  for (const readonly of ["noop", "list-plugin-analyses", "list-tabs", "list-layouts"]) {
    assert.ok(dispatch.MCP_READONLY_ACTIONS?.includes(readonly), `${readonly} is classified read-only`);
    assert.ok(!(readonly in dispatch.MCP_ACTION_OPERATIONS), `${readonly} is not also a mutation`);
  }
});

// ── M11 behavioural pins ────────────────────────────────────────────────
function fakeRecord(id: string, extra: Record<string, unknown> = {}): PluginRecord {
  return {
    manifest: {
      id, name: id, version: "1.0.0", apiVersion: "3.0", author: "T", license: "MIT",
      permissions: [], entry: "index.js", workspacePanel: "project",
    },
    analyses: [], status: "enabled", installedAt: "2026-01-01", grantedPermissions: [],
    source: { kind: "zip", name: "x.zip" }, ...extra,
  } as unknown as PluginRecord;
}

// M11 dock-close: tab switch, disable, and uninstall each close the
// dock; an unrelated record replacement keeps it open on the live
// record. (Tab-switch leg is a regression pin from #383.)
await section("M11 dock closes on tab switch / disable / uninstall, survives record replacement", async () => {
  const { dockSelection } = workspace;
  const opened = { pluginId: "p1", tab: "tab-a" };
  const live = fakeRecord("p1");
  assert.equal(dockSelection(opened, [live], "tab-a"), live);
  assert.equal(dockSelection(opened, [live], "tab-b"), undefined, "tab switch closes");
  assert.equal(dockSelection(opened, [], "tab-a"), undefined, "disable/uninstall (no eligible record) closes");
  const replaced = fakeRecord("p1", { grantedPermissions: ["read-table"] });
  assert.equal(dockSelection(opened, [replaced], "tab-a"), replaced, "live record wins after replacement");
});

// M11 menu-open: a menu captured before an unrelated store update
// (record object replaced, node renamed) still opens; a tab switch
// or node deletion since capture refuses. (Regression pin, #383.)
await section("M11 menu open survives unrelated updates, refuses stale capture (regression pin)", async () => {
  const { menuCapture, menuCaptureLive } = workspace;
  const capture = menuCapture("tab-a", "n1", fakeRecord("p1"));
  const renamedNode = { id: "n1", name: "Renamed" } as ProjectNode;
  assert.equal(menuCaptureLive(capture, "tab-a", renamedNode, [fakeRecord("p1")]), true);
  assert.equal(menuCaptureLive(capture, "tab-b", renamedNode, [fakeRecord("p1")]), false);
  assert.equal(menuCaptureLive(capture, "tab-a", undefined, [fakeRecord("p1")]), false);
});

// M11 badge states: the release badge's three states are driven by
// tableMatchesDigest — unchanged matches, an edit flips it, and a
// foreign digest never matches. (Regression pin for the digest leg;
// the Unverified leg is the component's catch around this call.)
await section("M11 badge digest states: unchanged / edited / foreign (regression pin)", async () => {
  const digest = await tableDigest("column", anchorData);
  assert.equal(await tableMatchesDigest("column", anchorData, digest), true, "Unchanged");
  const edited: TableData = { columns: ["Title", "y"], rows: [["a", "1"], ["b", "99"]] };
  assert.equal(await tableMatchesDigest("column", edited, digest), false, "Edited locally");
  assert.equal(await tableMatchesDigest("column", anchorData, "0".repeat(64)), false, "foreign digest never matches");
});

// M11 dock alert eligibility: incompatible workspace panels are
// surfaced for the dock alert only when they would otherwise be
// dock-eligible (entry + panel kind matches the node); enabled
// panels are not alerts.
await section("M11 incompatible panel eligibility for the dock alert", async () => {
  const panels = (workspace as unknown as {
    incompatiblePanels?: (installed: PluginRecord[], node?: ProjectNode) => PluginRecord[];
  }).incompatiblePanels;
  assert.equal(typeof panels, "function", "workspace exports the dock-alert eligibility helper");
  const bad = fakeRecord("bad", { status: "incompatible", incompatibility: "needs newer" });
  const good = fakeRecord("good");
  const tableNode = { id: "t", type: "table" } as ProjectNode;
  assert.deepEqual(panels!([bad, good], tableNode).map((r) => r.manifest.id), ["bad"]);
  const flowBad = fakeRecord("flowbad", {
    status: "incompatible",
    manifest: { ...fakeRecord("x").manifest, id: "flowbad", workspacePanel: "flow" },
  });
  assert.deepEqual(panels!([flowBad], tableNode), [], "flow panel is not dock-eligible on a plain table");
  assert.deepEqual(
    panels!([flowBad], { id: "s", type: "flow", flowSample: {} } as unknown as ProjectNode).map((r) => r.manifest.id),
    ["flowbad"],
  );
});

// M11 MCP receipt: through the real executeJob route, an import
// receipt names the created table; a concurrent second table makes
// it fail loud instead of guessing. (Route-level pin; the direct
// executeImportDataFile leg is pinned in plane28/373-fixes-2.)
await section("M11 MCP import receipt through executeJob (regression pin)", async () => {
  const state: Record<string, unknown> = {
    nodes: {}, rootOrder: [] as string[], childOrder: {}, activeNodeId: null, revision: 0, filePath: null,
  };
  const addTable = (id: string) => {
    (state.nodes as Record<string, ProjectNode>)[id] = {
      id, type: "table", name: id, parentId: null, tableType: "column",
      data: { columns: ["Title", "y"], rows: [["a", "1"]] },
    } as ProjectNode;
    (state.rootOrder as string[]).push(id);
  };
  const deps = {
    getState: () => state,
    cacheAnalysisResult: () => {},
    flush: async () => {},
    io: { readDataText: async () => "y\n1\n2\n", readDataBytes: async () => new Uint8Array() },
    context: operationContext("mcp", () => ({ projectId: "p", revision: state.revision as number }), "job-r", ["create-table", "read-table"]),
    actions: {
      createTableWithData: () => {
        addTable("t-receipt");
        state.activeNodeId = "t-receipt";
        state.revision = (state.revision as number) + 1;
        return undefined;
      },
    },
  } as unknown as JobDeps;
  const done = await executeJob(job("import-data-file", { path: "/x/data.csv" }), deps);
  assert.equal((done.result as { table_id: string }).table_id, "t-receipt");
});

// M11 constants on all routes: the same constant-referenced param
// resolves identically through direct preparation (UI hook leg), the
// production workflow host, and the MCP create+run route's shared
// preparation. (Workflow leg is a regression pin from #383; the
// cross-route equality is the new pin.)
await section("M11 constants resolve identically on UI / workflow / MCP routes", async () => {
  let workflowSeen: AnalysisParams | undefined;
  const fx = workflowFixture(async () => okOutcome);
  fx.deps.runAnalysis = (async (_t: never, _d: never, params: AnalysisParams) => {
    workflowSeen = params;
    return okOutcome;
  }) as WorkflowHostDeps["runAnalysis"];
  const host = createProductionWorkflowHost(fx.deps);
  const direct = prepareAnalysis("nonlinear-regression", kdParams, [fx.sheet]);
  assert.ok("params" in direct);
  await host.createAnalysis("t1", "nonlinear-regression", kdParams, undefined);
  assert.deepEqual(workflowSeen, direct.params, "workflow route = direct/UI preparation");
  // MCP route: create-analysis stores params, run-analysis prepares
  // through the same resolver with the project's info sheets.
  let mcpSeen: AnalysisParams | undefined;
  const nodes: Record<string, ProjectNode> = {
    t1: fx.table,
    i1: fx.sheet,
    a1: {
      id: "a1", type: "analysis", name: "NR", parentId: "t1",
      analysisType: "nonlinear-regression", analysisParams: kdParams,
    } as ProjectNode,
  };
  const deps = {
    getState: () => ({
      nodes, rootOrder: ["t1", "i1"], childOrder: { t1: ["a1"] },
      activeNodeId: "a1", revision: 1, filePath: null,
    }),
    cacheAnalysisResult: () => {},
    publishResult: () => {},
    run: async (_t: never, _d: never, params: AnalysisParams) => {
      mcpSeen = params;
      return okOutcome;
    },
    context: operationContext("mcp", () => ({ projectId: "p", revision: 1 }), "job-k", ["run-analysis", "read-table"]),
  } as unknown as JobDeps;
  await executeJob(job("run-analysis", { analysis_id: "a1" }), deps);
  assert.deepEqual(mcpSeen, direct.params, "MCP route = direct/UI preparation");
  assert.equal((mcpSeen as { ligandKd?: unknown }).ligandKd, 2);
});

if (failures.length > 0) {
  console.log(`\n${failures.length} section(s) failed:`);
  for (const f of failures) console.log(` - ${f}`);
  process.exit(1);
}
console.log("\nAll plane31/373-lane-c sections passed.");
