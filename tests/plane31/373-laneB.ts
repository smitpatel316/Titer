/// <reference types="node" />
// Plane 31 lane B (#373 M5/M6/M9/M10 residuals on main 23729c29 +
// #373 454af584 + #380/#383/#401): consent dialog identity/purpose,
// openLink through the consent gate, distinct-intent cap, stronger
// coalescing keys, dock surviving child navigation, menu failures
// surfaced. Rendered-dialog + dock + readColumns round-trip pins are
// Playwright (tests/ui/extension-consent-dock.spec.ts).
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { createPanelConsentGate, MAX_PENDING_CONSENTS } from "../../src/plugins/consent-gate";
import { workspaceRecords } from "../../src/plugins/workspace";
import type { PluginRecord } from "../../src/marketplace/loader-port";
import type { ProjectNode } from "../../src/store/types";

let passed = 0, failed = 0;
async function section(name: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log(`ok - ${name}`); }
  catch (err) { failed++; console.log(`FAIL - ${name}: ${err instanceof Error ? err.message : String(err)}`); }
}
const view = readFileSync(new URL("../../src/plugins/plugin-host-view.tsx", import.meta.url), "utf8");
const panels = readFileSync(new URL("../../src/plugins/workspace-panels.tsx", import.meta.url), "utf8");
const docs = readFileSync(new URL("../../docs/workspace-extensions.md", import.meta.url), "utf8");

await section("M5 import dialog retitled, capture names purpose (M5)", () => {
  assert.ok(!view.includes("Import approved CSV"), "no approval overclaim in title");
  assert.ok(view.includes("Import CSV from ${pluginName}"), "import title names the extension");
  assert.ok(view.includes("Share table with ${pluginName}"), "capture title names the extension");
  assert.ok(view.includes("so it can work on that copy in its panel"), "capture purpose named");
});

await section("M6 openLink routes through consent gate; keys bind content (M6)", () => {
  const openLink = view.slice(view.indexOf("const openLink"));
  assert.ok(openLink.includes("consent.run("), "openLink uses consent gate");
  assert.ok(!openLink.includes("dialogGate.runDialog"), "openLink not on raw dialog gate");
  assert.ok(view.includes(":${digestShort}`"), "capture key binds table fingerprint");
  assert.ok(view.includes(":${source.csvSha256}`"), "import key binds CSV digest");
  assert.ok(openLink.includes("${target.origin}:${target.reviewId}"), "openLink key binds review");
});

await section("M6 distinct-intent queue is capped and documented (M6)", async () => {
  assert.equal(MAX_PENDING_CONSENTS, 4);
  assert.ok(docs.includes("at most four distinct intents"), "cap documented");
  let shown = 0;
  const gate = createPanelConsentGate(async (_label, show) => { shown++; return show(); });
  const hold = () => new Promise<string>(() => {});
  const pending = Array.from({ length: MAX_PENDING_CONSENTS }, (_, i) =>
    gate.run(`intent-${i}`, "x", () => true, "denied", hold));
  void pending;
  // A fifth distinct intent is declined without presenting.
  const fifth = await gate.run("intent-5", "x", () => true, "denied", async () => "shown");
  assert.equal(fifth, "denied");
  assert.equal(shown, MAX_PENDING_CONSENTS, "no fifth dialog presented");
  // A duplicate of an in-flight intent still coalesces (no new dialog).
  const dup = gate.run("intent-0", "x", () => true, "denied", async () => "shown");
  assert.equal(shown, MAX_PENDING_CONSENTS);
  void dup;
});

await section("M9 table/flow panels resolve through child ancestry (M9)", () => {
  const rec = (panel: string): PluginRecord => ({
    manifest: { id: `x.${panel}`, name: panel, version: "1.0.0", apiVersion: "3.0",
      author: "T", license: "MIT", workspacePanel: panel, permissions: [], entry: "index.js" },
    status: "enabled", grantedPermissions: [], analyses: [],
    installedAt: "", source: { kind: "zip", name: "x.zip" },
  } as PluginRecord);
  const table = { id: "t1", type: "table", parentId: null } as ProjectNode;
  const analysis = { id: "a1", type: "analysis", parentId: "t1" } as ProjectNode;
  const graph = { id: "g1", type: "graph", parentId: "a1" } as ProjectNode;
  const sample = { id: "s1", type: "sample", parentId: null, flowSample: {} } as ProjectNode;
  const flowGraph = { id: "fg1", type: "graph", parentId: "s1" } as ProjectNode;
  const nodes = { t1: table, a1: analysis, g1: graph, s1: sample, fg1: flowGraph };
  const installed = [rec("table"), rec("flow"), rec("project")];
  const ids = (n: ProjectNode) => workspaceRecords(installed, n, nodes).map((r) => r.manifest.id);
  assert.deepEqual(ids(analysis), ["x.table", "x.project"], "child analysis keeps table dock");
  assert.deepEqual(ids(graph), ["x.table", "x.project"], "grandchild graph keeps table dock");
  assert.deepEqual(ids(flowGraph), ["x.flow", "x.project"], "flow child keeps flow dock");
  assert.deepEqual(ids(table), ["x.table", "x.project"]);
});

await section("M9 menu failures surface; dock open survives selectors (M9)", () => {
  assert.ok(panels.includes("setMenuError"), "menu failure state exists");
  assert.ok(panels.includes('role="alert"'), "menu failure rendered as alert");
  assert.ok(!/if \(!menuCaptureLive\(capture[^)]*\)\) return;/.test(panels), "no silent menu return");
  assert.ok(panels.includes("if (opened && !live) set(undefined)"), "selector does not clear dock");
  assert.ok(panels.includes("[pluginId, pluginVersion]"), "frame keyed by id+version, not record identity");
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
