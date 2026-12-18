/// <reference types="node" />
// Lane F (plane28/373-fixes-2), stacked on codex/extension-companion
// (PR #373 head 454af58436): M7 managed-mode gaps, M8 shared-operation
// parity, M9 dock lifecycle, M11 behavioural equivalence for the new
// shared paths. Each section fails on the stacked base and passes on
// this branch; sections that already hold on the base are regression
// pins and say so in their names/comments.
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import JSZip from "jszip";
import { managedChannel, type ManagedBundle } from "../../src/marketplace/managed";
import { MarketplaceStore } from "../../src/marketplace/store";
import { createMemoryStorage } from "../../src/marketplace/storage";
import * as loader from "../../src/plugins/loader";
import { getPluginWebview, teardownAllPluginWebviews } from "../../src/plugins/isolation";
import { operationContext, requireOperation, workflowContext } from "../../src/services/context";
import { prepareAnalysis } from "../../src/services/analyses";
import { createProductionWorkflowHost, type WorkflowHostDeps } from "../../src/store/workflow-host";
import { executeCreatePluginAnalysis } from "../../src/store/mcp-dispatch-analyses";
import { executeImportDataFile } from "../../src/store/mcp-dispatch-tables";
import type { JobDeps } from "../../src/store/mcp-dispatch-types";
import type { McpJob } from "../../src/native";
import type { AnalysisOutcome, AnalysisParams } from "../../src/stats/types";
import type { ProjectNode, TableData } from "../../src/store/types";
import * as workspace from "../../src/plugins/workspace";
import * as releaseSource from "../../src/lib/release-source";

const { dockSelection, menuCapture, menuCaptureLive } = workspace as unknown as {
  dockSelection?: (opened: { pluginId: string; tab: string } | undefined, records: PluginRecord[], activeTabId: string) => PluginRecord | undefined;
  menuCapture?: (tab: string, nodeId: string, record: PluginRecord) => { tab: string; nodeId: string; pluginId: string };
  menuCaptureLive?: (capture: { tab: string; nodeId: string; pluginId: string }, activeTabId: string, node: ProjectNode | undefined, records?: readonly PluginRecord[]) => boolean;
};
const { releaseForPluginChecked, tableDigest } = releaseSource as unknown as {
  releaseForPluginChecked?: (node: ProjectNode, plugin: { id: string; networkHosts?: readonly string[] }, isCurrent: () => boolean) => Promise<{ releaseSource?: { modified: boolean } }>;
  tableDigest: typeof releaseSource.tableDigest;
};
import * as mcpDispatch from "../../src/store/mcp-dispatch";
import type { PluginRecord } from "../../src/marketplace/loader-port";
import type { ExportRequest } from "../../src/workflows/types";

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

// ── Managed-mode fixtures (M7) ──────────────────────────────────────────
const VERSION = "2.6.4";
const FLOW_ID = "example.flow-qc";

async function flowBundle(mutate?: (zip: JSZip) => void, grants: string[] = ["read-flow-summary"]): Promise<ManagedBundle> {
  const zip = new JSZip();
  for (const f of ["plugin.json", "index.js"]) zip.file(f, readFileSync(`src/plugins/examples/flow-qc/${f}`));
  mutate?.(zip);
  const bytes = await zip.generateAsync({ type: "nodebuffer" });
  return {
    appVersion: VERSION,
    bytes: bytes.toString("base64"),
    grants,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
}

async function openManaged(
  bundle: ManagedBundle,
  saved: ReturnType<typeof createMemoryStorage>,
  openProjectId?: () => string | undefined,
) {
  const managed = await managedChannel(bundle, VERSION, loader, saved);
  const store = new MarketplaceStore({
    loader,
    storage: managed.storage,
    appVersion: VERSION,
    managed,
    ...(openProjectId ? { openProjectId } : {}),
  });
  return { managed, store };
}

function enableFlow(store: MarketplaceStore): void {
  store.requestEnable(FLOW_ID);
  store.confirmEnable(FLOW_ID, ["read-flow-summary"] as never);
}

// M7: a managed ZIP inside the documented 8 MiB promise whose entry
// source exceeds the 512 KiB localStorage persistence cap must still
// launch its panel — the managed record is rebuilt from verified
// bytes on every launch, so the cap that protects the normal
// installed list must not kill the managed channel.
await section("M7 managed-big-entry launches (entry >512KiB within 8MiB ZIP)", async () => {
  const big = "// padded panel entry\n" + "x".repeat(600 * 1024) + "\n";
  const bundle = await flowBundle((zip) => zip.file("index.js", big));
  const { store } = await openManaged(bundle, createMemoryStorage());
  enableFlow(store);
  const session = getPluginWebview(FLOW_ID);
  assert.ok(session, "managed panel session should launch from the >512KiB entry");
  assert.ok(session.source.length > 512 * 1024, `session source should carry the full entry, got ${session.source.length}`);
  teardownAllPluginWebviews();
});

// M7: grant-ceiling typos must fail loud at channel creation, not be
// silently filtered away (an administrator who misspells a permission
// must not get a silently narrower plugin than they approved).
await section("M7 managed-grants-validation rejects unknown grants, tolerates empty ceiling", async () => {
  const bad = await flowBundle(undefined, ["read-flow-summary", "bogus-permission"]);
  await assert.rejects(managedChannel(bad, VERSION, loader, createMemoryStorage()), /unknown permission.*bogus-permission/);
  // An empty ceiling (the Rust split of "") stays valid: no grants allowed.
  const empty = await flowBundle(undefined, [""]);
  const zero = await managedChannel(empty, VERSION, loader, createMemoryStorage());
  assert.deepEqual(zero.allowed, [], "empty ceiling allows nothing but still opens the channel");
  // Surrounding whitespace on a real grant is trimmed, not rejected.
  const padded = await flowBundle(undefined, [" read-flow-summary "]);
  const trimmed = await managedChannel(padded, VERSION, loader, createMemoryStorage());
  assert.deepEqual(trimmed.allowed, ["read-flow-summary"]);
});

// M7: consent must not resurrect after a rollback. Moving to a
// different approved bundle (version/sha/ceiling change) tombstones
// the previous consent; rolling back to the exact earlier bundle
// starts disabled and asks the user again.
await section("M7 consent tombstone on rollback", async () => {
  const saved = createMemoryStorage();
  const bundleA = await flowBundle();
  const bundleB = await flowBundle((zip) => zip.file("README.md", "release 2\n"));
  assert.notEqual(bundleA.sha256, bundleB.sha256);
  const first = await openManaged(bundleA, saved);
  enableFlow(first.store);
  teardownAllPluginWebviews();
  // Same bundle relaunch: consent still stands.
  const again = await openManaged(bundleA, saved);
  assert.equal(again.store.getInstalled(FLOW_ID)?.status, "enabled", "same-bundle relaunch keeps consent");
  teardownAllPluginWebviews();
  // Move to bundle B, then roll back to A: consent was tombstoned.
  await openManaged(bundleB, saved);
  teardownAllPluginWebviews();
  const rolledBack = await openManaged(bundleA, saved);
  assert.equal(
    rolledBack.store.getInstalled(FLOW_ID)?.status,
    "disabled",
    "rollback to an earlier bundle must not resurrect the tombstoned consent",
  );
  teardownAllPluginWebviews();
});

// M7 regression pin (already bound by the production wiring on the
// base): a managed store built with the host open-project provider
// launches its session bound to that project, and relaunching after
// the open project changes rebinds instead of reusing the old frame.
await section("M7 managed-openProjectId-binding (regression pin)", async () => {
  let project: string | undefined = "proj-A";
  const bundle = await flowBundle();
  const { store } = await openManaged(bundle, createMemoryStorage(), () => project);
  enableFlow(store);
  const first = getPluginWebview(FLOW_ID);
  assert.equal(first?.boundProjectId, "proj-A", "managed session binds to the open project at enable");
  project = "proj-B";
  const relaunched = await store.relaunchPanelFrame(FLOW_ID);
  assert.ok("session" in relaunched, "relaunch after project change returns a session");
  assert.equal(relaunched.session.boundProjectId, "proj-B", "relaunched session binds to the new project");
  assert.notEqual(relaunched.session, first, "a foreign-project session must not be reused");
  teardownAllPluginWebviews();
});

// ── Production workflow host drift + equivalence (M8/M11) ──────────────
const anchorData: TableData = { columns: ["Title", "y"], rows: [["a", "1"], ["b", "2"]] };
const editedData: TableData = { columns: ["Title", "y"], rows: [["a", "1"], ["b", "99"]] };

function workflowFixture(runImpl: (params: AnalysisParams) => Promise<AnalysisOutcome>) {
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
      nodes.set("a1", {
        id: "a1", type: "analysis", name: analysisType, parentId,
        analysisType, analysisParams: params,
      } as ProjectNode);
      return "a1";
    },
    renameNode: (id, name) => { const n = nodes.get(id); if (n) nodes.set(id, { ...n, name }); },
    createGraph: () => "g1",
    createFigure: () => "f1",
    updateFigure: () => {},
    runAnalysis: (async (_type: never, _data: never, params: AnalysisParams) => runImpl(params)) as WorkflowHostDeps["runAnalysis"],
  };
  return { nodes, table, sheet, deps, host: createProductionWorkflowHost(deps) };
}

const kdParams = { ligandKdConstant: "Kd" } as unknown as AnalysisParams;
const okOutcome = {} as unknown as AnalysisOutcome;

// M11: the production workflow host resolves a constant-referenced
// parameter through the same shared resolver as a direct call — the
// runner receives exactly the directly-prepared params.
await section("M11 workflow-host constant param equivalence (regression pin)", async () => {
  let seen: AnalysisParams | undefined;
  const fx = workflowFixture(async (params) => { seen = params; return okOutcome; });
  const direct = prepareAnalysis("nonlinear-regression", kdParams, [fx.sheet]);
  assert.ok("params" in direct, "direct preparation resolves the constant hook");
  const result = await fx.host.createAnalysis("t1", "nonlinear-regression", kdParams, undefined);
  assert.ok(!("error" in (result.outcome ?? {})), `clean run should succeed, got ${JSON.stringify(result.outcome)}`);
  assert.deepEqual(seen, direct.params, "workflow host must run on exactly the shared-resolution params");
  assert.equal((seen as { ligandKd?: unknown }).ligandKd, 2, "Kd constant resolves to its numeric value");
});

// M11: a constant edited while the analysis runs makes the prepared
// key drift; the workflow host must discard the stale outcome.
await section("M11 workflow-host constant drift discards outcome (regression pin)", async () => {
  const fx = workflowFixture(async () => {
    fx.nodes.set("i1", {
      ...fx.sheet,
      info: { constants: [{ id: "c1", name: "Kd", value: "3" }], notes: "", linkedTableId: null },
    } as ProjectNode);
    return okOutcome;
  });
  const result = await fx.host.createAnalysis("t1", "nonlinear-regression", kdParams, undefined);
  assert.match(String((result.outcome as { error?: unknown }).error ?? ""), /inputs changed during execution/);
});

// M8: table data replaced while the analysis runs must discard the
// outcome exactly like a params/constant drift — the host previously
// re-checked only params and type, so an edited table's stale result
// was reported as fresh.
await section("M8 workflow-host data drift discards outcome", async () => {
  const fx = workflowFixture(async () => {
    fx.nodes.set("t1", { ...fx.table, data: editedData });
    return okOutcome;
  });
  const result = await fx.host.createAnalysis("t1", "nonlinear-regression", kdParams, undefined);
  assert.match(String((result.outcome as { error?: unknown }).error ?? ""), /inputs changed during execution/);
});

// M8: plugin-analysis creation must honour the operation context
// (write-analysis grant, project binding) exactly like first-party
// create-analysis — a context granted only run-analysis creates
// nothing.
await section("M8 plugin-analysis requireOperation write-analysis", async () => {
  const { registerHelloPlugin, clearPluginRegistry } = await import("../../src/plugins/index");
  clearPluginRegistry();
  registerHelloPlugin();
  try {
    const table: ProjectNode = {
      id: "t", type: "table", name: "T", parentId: null, tableType: "column",
      data: { columns: ["Title", "y"], rows: [["a", "1"]] },
    } as ProjectNode;
    const baseState = { nodes: { t: table }, rootOrder: ["t"], childOrder: {}, activeNodeId: "t", revision: 1, filePath: null };
    let creates = 0;
    const makeDeps = (grants: never[]): JobDeps => ({
      getState: () => baseState,
      cacheAnalysisResult: () => {},
      createPluginAnalysis: () => { creates += 1; return "a1"; },
      context: operationContext("plugin", () => ({ projectId: "p", revision: 1 }), "job-p", grants),
    } as unknown as JobDeps);
    const job = {
      job_id: "job-p", project_id: "p", action: "create-plugin-analysis",
      args: { table_id: "t", analysis_id: "plugin:example.hello-analysis:hello-mean" }, status: "queued",
    } as McpJob;
    // Positive control: a write-analysis grant creates the node.
    const allowed = await executeCreatePluginAnalysis(job, makeDeps(["write-analysis"] as never[]));
    assert.equal((allowed.result as { analysis_id: string }).analysis_id, "a1");
    assert.equal(creates, 1);
    // A run-only context must be refused before anything is created.
    await assert.rejects(executeCreatePluginAnalysis(job, makeDeps(["run-analysis"] as never[])), /not granted: write-analysis/);
    assert.equal(creates, 1, "refused context must not create a plugin analysis node");
  } finally {
    clearPluginRegistry();
  }
});

// M8: the import-data-file receipt must go through createdTableId —
// when a concurrent edit creates a second new table during the
// settle, the receipt is ambiguous and must fail loud instead of
// guessing the active/first new sheet.
await section("M8 import-data-file createdTableId receipt ambiguity", async () => {
  const makeHarness = (ambiguous: boolean) => {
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
      context: operationContext("mcp", () => ({ projectId: "p", revision: state.revision as number }), "job-i", ["create-table", "read-table"]),
      actions: {
        createTableWithData: () => {
          addTable("t-new-1");
          if (ambiguous) addTable("t-new-2");
          state.activeNodeId = ambiguous ? "t-new-2" : "t-new-1";
          state.revision = (state.revision as number) + 1;
          return undefined;
        },
      },
    } as unknown as JobDeps;
    const job = { job_id: "job-i", project_id: "p", action: "import-data-file", args: { path: "/x/data.csv" }, status: "queued" } as McpJob;
    return { job, deps };
  };
  const single = makeHarness(false);
  const singleDone = await executeImportDataFile(single.job, single.deps);
  assert.equal((singleDone.result as { table_id: string }).table_id, "t-new-1", "single new table receipt resolves");
  const amb = makeHarness(true);
  await assert.rejects(executeImportDataFile(amb.job, amb.deps), /could not be read back/);
});

// M8: the MCP principal's job context must carry the export grant so
// a workflow export step reaches the host's writer check (and any
// injected writer) instead of dying on a missing grant the UI
// workflow context already carries.
await section("M8 MCP workflow export grant", async () => {
  const factory = (mcpDispatch as { mcpJobContext?: unknown }).mcpJobContext;
  assert.equal(typeof factory, "function", "mcpDispatch must export the MCP job-context factory");
  const ctx = (factory as (jobId: string, current: () => { projectId: string; revision: number }) => ReturnType<typeof operationContext>)(
    "job-e", () => ({ projectId: "p", revision: 1 }),
  );
  const wf = workflowContext(ctx);
  requireOperation(wf, "export"); // must not throw
  const host = createProductionWorkflowHost({
    context: wf,
    createTableWithData: () => "t",
    getNode: () => undefined,
    updateTable: () => {},
    createAnalysis: () => "a",
    renameNode: () => {},
    createGraph: () => "g",
    createFigure: () => "f",
    updateFigure: () => {},
    exportFile: async (req: ExportRequest) => ({ path: `/tmp/${req.fileName}` }),
  });
  const req = { nodeId: "n", nodeName: "N", format: "csv", dpi: 72, fileName: "out.csv" } as unknown as ExportRequest;
  assert.deepEqual(await host.exportFile(req), { path: "/tmp/out.csv" });
});

// M8: readColumns' release provenance is computed across an async
// digest; if the table (or the caller's permission) changed in the
// meantime the receipt must be refused, not served stale.
await section("M8 readColumns provenance recheck", async () => {
  assert.equal(typeof releaseForPluginChecked, "function", "release-source must export the checked receipt");
  const data = anchorData;
  const node = {
    id: "t", type: "table", name: "T", parentId: null, tableType: "column", data,
    releaseSource: {
      pluginId: "titer.labforge", origin: "https://labforge.smitpatel.net",
      labId: "l1", runId: "r1", packageId: "p1", version: 1,
      csvSha256: "a".repeat(64), tableSha256: await tableDigest("column", data),
    },
  } as unknown as ProjectNode;
  const plugin = { id: "titer.labforge", networkHosts: ["https://labforge.smitpatel.net"] };
  const fresh = await releaseForPluginChecked!(node, plugin, () => true);
  assert.equal(fresh.releaseSource?.modified, false, "unchanged linked table reports unmodified");
  await assert.rejects(releaseForPluginChecked!(node, plugin, () => false), /changed/);
});

// ── Dock lifecycle (M9) ─────────────────────────────────────────────────
function fakeRecord(id: string, extra: Record<string, unknown> = {}): PluginRecord {
  return {
    manifest: { id, name: id, version: "1.0.0", apiVersion: "3.0", author: "T", license: "MIT", permissions: [], entry: "index.js" },
    analyses: [], status: "enabled", installedAt: "2026-01-01", grantedPermissions: [],
    source: { kind: "zip", name: "x.zip" }, ...extra,
  } as unknown as PluginRecord;
}

// M9: the dock selection is keyed by plugin id + tab, so a replaced
// live record (same plugin, new object) keeps the dock bound to the
// live record instead of closing on a stale reference or rendering
// stale grants.
await section("M9 dock selection keyed by plugin+tab", async () => {
  const original = fakeRecord("p1");
  const replaced = fakeRecord("p1", { grantedPermissions: ["read-table"] });
  assert.equal(dockSelection!({ pluginId: "p1", tab: "tab-a" }, [original], "tab-a"), original);
  assert.equal(
    dockSelection!({ pluginId: "p1", tab: "tab-a" }, [replaced], "tab-a"),
    replaced,
    "selection must resolve the live record by plugin id, not a captured object",
  );
  assert.equal(dockSelection!({ pluginId: "p1", tab: "tab-a" }, [replaced], "tab-b"), undefined, "tab switch closes the dock");
  assert.equal(dockSelection!({ pluginId: "missing", tab: "tab-a" }, [replaced], "tab-a"), undefined);
  assert.equal(dockSelection!(undefined, [replaced], "tab-a"), undefined);
});

// M9: a context-menu open captures tab + node + plugin id (never the
// record object) and revalidates all three live before opening.
await section("M9 menu capture tab/node/plugin revalidation", async () => {
  const record = fakeRecord("p1");
  const node = { id: "n1" } as ProjectNode;
  const capture = menuCapture!("tab-a", "n1", record);
  assert.deepEqual(capture, { tab: "tab-a", nodeId: "n1", pluginId: "p1" });
  assert.ok(!("record" in (capture as Record<string, unknown>)), "capture must not hold the record object");
  assert.equal(menuCaptureLive!(capture, "tab-a", node, [record]), true);
  assert.equal(menuCaptureLive!(capture, "tab-b", node, [record]), false, "tab changed since the menu was built");
  assert.equal(menuCaptureLive!(capture, "tab-a", undefined, [record]), false, "node deleted since the menu was built");
  assert.equal(menuCaptureLive!(capture, "tab-a", node, []), false, "plugin no longer eligible live");
  assert.equal(menuCaptureLive!(capture, "tab-a", node), true, "record check is skippable before the store loads");
});

if (failures.length > 0) {
  console.log(`\n${failures.length} section(s) failed:`);
  for (const f of failures) console.log(` - ${f}`);
  process.exit(1);
}
console.log("\nAll plane28/373-fixes-2 sections passed.");
