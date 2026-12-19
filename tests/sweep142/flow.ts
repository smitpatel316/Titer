/// <reference types="node" />
// Sweep 142 pins (flow): window 23729c29..87ad73cb.
// Run: node --import tsx tests/sweep142/flow.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { appendGatePopulation, defaultFlowParams, predicateFromDrawnShape } from "../../src/flow/gate-draw";
import { resolveWspSamplePath } from "../../src/flow/wsp-reader";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");
let passed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  await fn(); passed++; console.log(`ok   ${name}`);
}

await test("Time is never the default scatter axis", () => {
  assert.deepEqual(defaultFlowParams(["Time", "FSC-A"]), { x: "FSC-A", y: undefined });
  assert.deepEqual(defaultFlowParams(["Time", "FSC-A", "SSC-A"]), { x: "FSC-A", y: "SSC-A" });
});

await test("collinear / repeated-vertex polygons make no gate", () => {
  assert.equal(predicateFromDrawnShape("polygon", { path: "M0,0 L1,1 L2,2 L0,0" }, "FSC-A", "SSC-A"), undefined);
  assert.equal(predicateFromDrawnShape("polygon", { path: "M0,0 L1,1 L1,1 L0,0" }, "FSC-A", "SSC-A"), undefined);
  assert.ok(predicateFromDrawnShape("polygon", { path: "M0,0 L2,0 L1,2 L0,0" }, "FSC-A", "SSC-A"));
});

await test("appendGatePopulation never duplicates a root id", () => {
  const tree = [
    { id: "all-events", name: "A", parentId: "x" },
    { id: "all-events-root", name: "B", parentId: "x" },
  ];
  const { populations } = appendGatePopulation(tree, { kind: "rect", xParam: "FSC-A", yParam: "SSC-A", xMin: 0, xMax: 1, yMin: 0, yMax: 1 });
  const ids = populations.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
});

await test("WSP relative paths follow the workspace separator style", () => {
  assert.equal(resolveWspSamplePath("/data/ws.wsp", "sub\\file.fcs"), "/data/sub/file.fcs");
  assert.equal(resolveWspSamplePath("C:\\data\\ws.wsp", "C:file.fcs"), "C:\\data\\file.fcs");
});

await test("reload passes the node id and stats track the store tick", () => {
  const view = read("src/views/flow/sample-view.tsx");
  assert.ok(view.includes("{ sample_id: nodeId }"));
  assert.ok(view.includes("ref.sampleId, flowTick]"));
});

await test("reserved sample id is bound to file AND dataset", () => {
  const store = read("src-tauri/src/flow_store.rs");
  assert.ok(store.includes("holder_dataset == dataset"));
  assert.ok(read("src-tauri/src/flow.rs").includes("sample.dataset,"));
});

await test("viewer polygon bounds loop instead of spreading", () => {
  assert.ok(!read("src/flow/viewer.ts").includes("Math.min(...xs)"));
});

await test("one WSP sample create failure warns and carries on", () => {
  const mcp = read("src/store/mcp-flow.ts");
  assert.ok(mcp.includes("its sample sheet could not be created"));
});

await test("swapping the flow backend notifies subscribers", () => {
  const store = read("src/flow/store.ts");
  const at = store.indexOf("export function setFlowStoreBackend");
  assert.ok(store.slice(at, at + 300).includes("notifyViewer()"));
});

await test("bow-tie polygon gate keeps its lobes and repeated junctions (CodeRabbit #425)", () => {
  const bowtie = predicateFromDrawnShape("polygon", { path: "M0,0 L2,2 L0,2 L2,0 Z" }, "FSC-A", "SSC-A");
  assert.ok(bowtie && bowtie.kind === "polygon" && bowtie.vertices.length === 4);
  const joined = predicateFromDrawnShape(
    "polygon",
    { path: "M0,0 L2,0 L2,2 L0,2 L0,0 L-2,0 L-2,-2 L0,-2 Z" },
    "FSC-A",
    "SSC-A",
  );
  assert.ok(joined && joined.kind === "polygon");
  assert.deepEqual(joined.vertices, [[0,0],[2,0],[2,2],[0,2],[0,0],[-2,0],[-2,-2],[0,-2]]);
});

await test("WSP drive-relative path on another drive is not resolved beside the workspace (CodeRabbit #425)", () => {
  assert.equal(resolveWspSamplePath("C:\\data\\ws.wsp", "D:file.fcs"), "D:file.fcs");
  assert.equal(resolveWspSamplePath("C:\\data\\ws.wsp", "c:file.fcs"), "C:\\data\\file.fcs");
  assert.equal(resolveWspSamplePath("/data/ws.wsp", "D:file.fcs"), "D:file.fcs");
});

await test("histogram X ignores the unused Y pick; stats memo references flowTick (CodeRabbit #425)", () => {
  assert.ok(read("src/views/graphs/flow-plots.ts").includes("flowYParam: undefined"));
  assert.ok(read("src/views/flow/sample-view.tsx").includes("void flowTick;"));
});

console.log(`sweep142 flow: ${passed} passed`);
