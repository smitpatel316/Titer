/// <reference types="node" />
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import JSZip from "jszip";
import { managedChannel } from "../src/marketplace/managed";
import { MarketplaceStore } from "../src/marketplace/store";
import { createMemoryStorage } from "../src/marketplace/storage";
import * as loader from "../src/plugins/loader";
import { flowSummary, reviewTarget, snapshotHost } from "../src/plugins/workspace";
import { validatePluginManifest } from "../src/plugins/manifest";
import { checkCapability } from "../src/plugins/capabilities";
import { operationContext, requireOperation, workflowContext } from "../src/services/context";
import { createdTableId } from "../src/services/tables";
import { sameInputs, prepareAnalysis, runPreparedAnalysis } from "../src/services/analyses";
import type { ProjectNode } from "../src/store/types";
import { getPluginWebview, teardownAllPluginWebviews } from "../src/plugins/isolation";

const host = "https://labforge.smitpatel.net";
const link = host + "/#review/r-1";
assert.deepEqual(reviewTarget("titer.labforge", [host], link), { origin: host, reviewId: "r-1" });
for (const bad of [link + "?token=x", link + "/..", link + "#x", link + "%3f", host + ".example/#review/r"]) {
  assert.equal(reviewTarget("titer.labforge", [host], bad), null);
}
assert.equal(reviewTarget("other.panel", [host], link), null);
assert.equal(reviewTarget("titer.labforge", [], link), null);
assert.equal(checkCapability(["read-table"], "titer.flowSummary").allowed, false);
assert.equal(checkCapability(["read-flow-summary"], "titer.captureTable").allowed, false);
assert.deepEqual(
  flowSummary({
    flowSample: { sourcePath: "/private", eventCount: 8, parameters: [{ name: "FSC-A" }] },
  } as ProjectNode),
  { eventCount: 8, channels: ["FSC-A"] },
);

const data = { columns: ["Title", "value"], rowTitleHeader: "well", rows: [["A1", "0.1"]] };
const table: ProjectNode = { id: "t", type: "table", name: "Table", parentId: null, tableType: "column", data };
let projectId = "untitled-a";
let state = { revision: 3, activeNodeId: "t", nodes: { t: table } };
const current = () => ({ projectId, revision: state.revision });
const abort = new AbortController();
const ctx = workflowContext(operationContext("plugin", current, "test", ["run-analysis"], abort.signal));
assert.throws(() => requireOperation(ctx, "export"), /not granted/);
const initial = prepareAnalysis("nonlinear-regression", undefined, []);
assert.ok(sameInputs(data, data, initial.key, initial.key));
assert.ok(!sameInputs(data, { ...data }));
assert.ok(!sameInputs(data, data, "constant=1", "constant=2"));
await assert.rejects(
  runPreparedAnalysis(
    "nonlinear-regression",
    data,
    undefined,
    async () => {
      projectId = "untitled-b";
      return { error: "discard me" };
    },
    ctx,
  ),
  /project changed/,
);
abort.abort();
assert.throws(() => requireOperation(ctx, "run-analysis"), /cancelled/);
assert.equal(
  createdTableId("t", new Set(), {
    ...state,
    activeNodeId: "other",
    rootOrder: ["t", "other"],
    nodes: { t: table, other: { ...table, id: "other" } },
  }),
  "t",
);
assert.equal(
  createdTableId(undefined, new Set(), {
    ...state,
    rootOrder: ["t", "other"],
    nodes: { t: table, other: { ...table, id: "other" } },
  }),
  undefined,
);

let allowed = true;
let accept = async () => true;
const capture = snapshotHost(
  () => state,
  () => projectId,
  () => allowed,
  () => accept(),
);
const snapshot = await capture({ action: "capture" });
assert.ok("snapshotId" in snapshot);
assert.deepEqual(snapshot.columns, ["well", "value"]);
const check = () => capture({ action: "check", snapshotId: snapshot.snapshotId });
assert.deepEqual(await check(), { current: true });
state = { ...state };
assert.deepEqual(await check(), { current: false });
accept = async () => false;
await assert.rejects(capture({ action: "capture" }), /cancelled/);
accept = async () => {
  projectId = "untitled-c";
  return true;
};
await assert.rejects(capture({ action: "capture" }), /project changed/);
accept = async () => {
  allowed = false;
  return true;
};
await assert.rejects(capture({ action: "capture" }), /permissions changed/);

const zip = new JSZip();
for (const f of ["plugin.json", "index.js"]) zip.file(f, readFileSync("src/plugins/examples/flow-qc/" + f));
const bytes = await zip.generateAsync({ type: "nodebuffer" });
const bundle = {
  appVersion: "2.6.4",
  bytes: bytes.toString("base64"),
  grants: ["read-flow-summary"],
  sha256: createHash("sha256").update(bytes).digest("hex"),
};
const saved = createMemoryStorage();
const channel = (b = bundle) => managedChannel(b, "2.6.4", loader, saved);
await assert.rejects(channel({ ...bundle, sha256: "a".repeat(64) }), /digest/);
await assert.rejects(channel({ ...bundle, appVersion: "2.6.3" }), /profile/);
const open = async (b = bundle) => {
  const managed = await channel(b);
  return new MarketplaceStore({ loader, storage: managed.storage, appVersion: b.appVersion, managed });
};
const store = await open();
const id = "example.flow-qc";
assert.equal(store.getInstalled(id)?.status, "disabled");
const flowManifest = store.getInstalled(id)?.manifest;
assert.equal(flowManifest?.workspacePanel, "flow");
assert.ok("errors" in validatePluginManifest({ ...flowManifest, workspacePanel: "arbitrary" }));
assert.ok("errors" in validatePluginManifest({ ...flowManifest, entry: undefined }));
assert.ok("errors" in (await store.fetchIndex()));
assert.ok("errors" in (await store.updatePlugin(id)));
assert.ok("errors" in store.uninstall(id));
assert.throws(() => store.clearPin(id), /administrator/);
assert.throws(() => store.setPin(id, "2.0.0"), /administrator/);
store.requestEnable(id);
assert.throws(() => store.confirmEnable(id, ["network"]), /administrator/);
store.confirmEnable(id, ["read-flow-summary"]);
assert.ok(getPluginWebview(id));
teardownAllPluginWebviews();
assert.equal((await open()).getInstalled(id)?.status, "enabled");
teardownAllPluginWebviews();
assert.equal((await open({ ...bundle, grants: [] })).getInstalled(id)?.status, "disabled");
console.log("Extension services, handoffs, managed policy and Flow QC passed.");
