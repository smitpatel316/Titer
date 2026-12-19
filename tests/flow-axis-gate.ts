// Flow axis titles / default params / gate drawing pins (Smit hands-on
// QA Dec 18 2026): the Flow Dot Plot showed no axis titles or parameter
// pickers, and a drawn rectangle gated nothing. Pre-fix FAIL, post-fix
// PASS. Run: node --import tsx tests/flow-axis-gate.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  appendGatePopulation,
  defaultFlowParams,
  gateDragMode,
  gateLabel,
  predicateFromDrawnShape,
} from "../src/flow/gate-draw";
import { InMemoryFlowStore, getColumn, listSamples, loadSample, unloadSample } from "../src/flow/store";
import { setFlowEnabled } from "../src/flow/feature-flag";
import { createSampleNode, type FlowSampleRef } from "../src/flow/sample";
import type { FcsImportSummary } from "../src/flow/fcs";
import { executeImportFcs } from "../src/store/mcp-flow";
import type { DocumentState } from "../src/store/mcp-document";
import type { ProjectNode } from "../src/store/types";
import {
  buildFlowContourPlot,
  buildFlowDensityPlot,
  buildFlowDotPlot,
  buildFlowHistogram,
  buildFlowPseudocolorPlot,
} from "../src/flow/viewer";
import { flowDotPlot } from "../src/views/graphs/flow-plots";
import { DEFAULT_GRAPH_OPTIONS } from "../src/store/types";
import { paintOf } from "../src/views/graphs/plot-helpers";

let n = 0;
const ok = (cond: unknown, msg: string) => { assert.ok(cond, msg); n++; };
const eq = (a: unknown, b: unknown, msg: string) => { assert.deepEqual(a, b, msg); n++; };

// ── Default parameters: FSC-A × SSC-A when present, never Time ──
eq(defaultFlowParams(["FSC-A", "SSC-A", "FITC-A"]), { x: "FSC-A", y: "SSC-A" }, "fixture order");
eq(
  defaultFlowParams(["Time", "FSC-A", "SSC-A", "FITC-A"]),
  { x: "FSC-A", y: "SSC-A" },
  "Time first still opens FSC-A x SSC-A",
);
eq(defaultFlowParams(["Time", "FSC-H", "SSC-H"]), { x: "FSC-H", y: "SSC-H" }, "FSC/SSC prefix fallback");
eq(defaultFlowParams(["Time", "CD4", "CD8"]), { x: "CD4", y: "CD8" }, "no scatter params: first non-Time pair");
eq(defaultFlowParams(["CD4"]), { x: "CD4", y: undefined }, "single param: no Y");
eq(defaultFlowParams([]), { x: undefined, y: undefined }, "no params");

// ── Drawn shape → predicate ──
eq(gateDragMode("rect"), "drawrect", "rect drag mode");
eq(gateDragMode("polygon"), "drawclosedpath", "polygon drag mode");
eq(gateDragMode("ellipse"), "drawcircle", "ellipse drag mode");
eq(
  predicateFromDrawnShape("rect", { x0: 10, y0: 20, x1: 5, y1: 40 }, "FSC-A", "SSC-A"),
  { kind: "rect", xParam: "FSC-A", yParam: "SSC-A", xMin: 5, xMax: 10, yMin: 20, yMax: 40 },
  "rect normalizes corners",
);
eq(
  predicateFromDrawnShape("ellipse", { x0: 0, y0: 0, x1: 10, y1: 20 }, "FSC-A", "SSC-A"),
  { kind: "ellipse", xParam: "FSC-A", yParam: "SSC-A", cx: 5, cy: 10, rx: 5, ry: 10 },
  "ellipse centre/radii",
);
eq(
  predicateFromDrawnShape("polygon", { path: "M1,2 L3,4 L5,2 L1,2 Z" }, "FSC-A", "SSC-A"),
  { kind: "polygon", xParam: "FSC-A", yParam: "SSC-A", vertices: [[1, 2], [3, 4], [5, 2]] },
  "polygon vertices, closing repeat dropped",
);
ok(predicateFromDrawnShape("rect", { x0: 5, y0: 5, x1: 5, y1: 9 }, "FSC-A", "SSC-A") === undefined, "zero-width drag gates nothing");
ok(predicateFromDrawnShape("polygon", { path: "M1,2 L3,4 Z" }, "FSC-A", "SSC-A") === undefined, "two-vertex polygon gates nothing");
ok(predicateFromDrawnShape("rect", {}, "FSC-A", "SSC-A") === undefined, "empty shape gates nothing");

// ── Appending a gate creates root + population, names never collide ──
const rect = { kind: "rect", xParam: "FSC-A", yParam: "SSC-A", xMin: 0, xMax: 1, yMin: 0, yMax: 1 } as const;
const first = appendGatePopulation([], rect);
eq(first.populations.map((p) => p.name), ["All events", "Gate 1"], "root created, Gate 1 under it");
eq(first.population.parentId, "all-events", "gate parent is root");
const second = appendGatePopulation(first.populations, rect);
eq(second.population.name, "Gate 2", "second gate numbered");
const nested = appendGatePopulation(second.populations, rect, first.population.id);
eq(nested.population.parentId, first.population.id, "gate under plotted population");
eq(gateLabel("Gate 1", 12.34), "Gate 1 · 12.3%", "label % one decimal");
eq(gateLabel("Gate 1", NaN), "Gate 1 · 0.0%", "label never NaN");

// ── Axis titles on every flow graph type (object form + automargin) ──
const N = 200;
const col = (seed: number) => Float32Array.from({ length: N }, (_, i) => ((i * seed) % 1000) + 1);
loadSample("axis-gate-sample", [col(7), col(13), col(29)], ["FSC-A", "SSC-A", "FITC-A"]);
const base = { sampleId: "axis-gate-sample", xParam: "FSC-A", yParam: "SSC-A" };
type Layout = { title?: { text?: string }; xaxis?: { title?: { text?: string }; automargin?: boolean }; yaxis?: { title?: { text?: string }; automargin?: boolean }; annotations?: { text?: string }[]; shapes?: unknown[] };
for (const [name, build] of [
  ["dot", buildFlowDotPlot],
  ["density", buildFlowDensityPlot],
  ["contour", buildFlowContourPlot],
  ["pseudocolor", buildFlowPseudocolorPlot],
] as const) {
  const layout = build(base).layout as Layout;
  eq(layout.xaxis?.title?.text, "FSC-A", `${name} x title names X param`);
  eq(layout.yaxis?.title?.text, "SSC-A", `${name} y title names Y param`);
  ok(layout.xaxis?.automargin && layout.yaxis?.automargin, `${name} automargin reserves title room`);
  ok((layout.title?.text ?? "").includes("SSC-A vs FSC-A"), `${name} figure title names pair`);
}
const hist = buildFlowHistogram({ sampleId: "axis-gate-sample", param: "FITC-A" }).layout as Layout;
eq(hist.xaxis?.title?.text, "FITC-A", "histogram x title names param");
eq(hist.yaxis?.title?.text, "Count", "histogram y title is Count");

// ── Gate overlay: shape + % label on the plot ──
const gated = buildFlowDotPlot({
  ...base,
  gateOverlay: [{ predicate: { ...rect, xMax: 500, yMax: 500 }, label: "Gate 1 · 25.0%" }],
}).layout as Layout;
ok((gated.shapes?.length ?? 0) === 1, "gate shape drawn");
ok(gated.annotations?.some((a) => a.text === "Gate 1 · 25.0%"), "gate % label drawn");

// ── Graph module: defaults + gate % computed from the tree ──
const populations = [
  { id: "all-events", name: "All events", parentId: null },
  {
    id: "gate-1",
    name: "Gate 1",
    parentId: "all-events",
    predicate: { kind: "rect" as const, xParam: "FSC-A", yParam: "SSC-A", xMin: 0, xMax: 500, yMin: 0, yMax: 10000 },
  },
];
const fig = flowDotPlot.build([], {
  ...DEFAULT_GRAPH_OPTIONS,
  flowSampleId: "axis-gate-sample",
  // No parameter picks: defaults must plot FSC-A x SSC-A, labelled.
  flowPopulations: populations,
}, paintOf(DEFAULT_GRAPH_OPTIONS, 0));
const figLayout = fig.layout as Layout;
eq(figLayout.xaxis?.title?.text, "FSC-A", "module default X title FSC-A");
eq(figLayout.yaxis?.title?.text, "SSC-A", "module default Y title SSC-A");
ok(
  figLayout.annotations?.some((a) => /^Gate 1 · [\d.]+%$/.test(a.text ?? "")),
  "module gate label carries computed %",
);
ok((figLayout.shapes?.length ?? 0) >= 1, "module gate shape drawn");

// ── Wiring pins: on-graph selectors + gate tools, distinct from shapes ──
const bar = readFileSync("src/views/graphs/flow-graph-bar.tsx", "utf8");
ok(bar.includes('aria-label="Graph X parameter"'), "X selector on graph");
ok(bar.includes('aria-label="Graph Y parameter"'), "Y selector on graph");
ok(bar.includes("FLOW_GATE_TOOLS"), "gate tools from shared meta");
const gateDraw = readFileSync("src/flow/gate-draw.ts", "utf8");
for (const label of ["Rectangle gate", "Polygon gate", "Ellipse gate"]) {
  ok(gateDraw.includes(label), `${label} labelled`);
}
const view = readFileSync("src/views/graphs/graph-view.tsx", "utf8");
ok(view.includes("appendGatePopulation"), "drawn gate appends population");
ok(view.includes("updateFlowSampleGating"), "gate writes gating tree");
ok(view.includes("FlowGraphBar"), "flow bar rendered on graph");

// ── UI import read-back race (Dec 18 gate): the drag-drop/Open import
// path supplies only a zero-timer flush, and React can defer the
// sample-create commit past it. The executor must wait for the commit
// (revision/node) before reading back and mirroring to the viewer
// store — pre-fix it threw "sample node could not be read back", the
// mirror never ran, and the dot plot drew empty axes with no capped
// note. Simulated here: createFlowSample lands the node 25 ms later,
// like a deferred commit, with only the zero-timer flush supplied.
{
  const sampleId = "axis-gate-deferred";
  const asyncStore = new InMemoryFlowStore({ budgetBytes: 1024 * 1024 });
  await asyncStore.loadSample(sampleId, [col(3), col(5)], ["FSC-A", "SSC-A"]);
  const summary: FcsImportSummary = {
    sampleId,
    name: "Deferred",
    sourcePath: "deferred.fcs",
    version: "3.1",
    dataset: 0,
    eventCount: N,
    parameters: [
      { name: "FSC-A", bits: 32, range: 262144 },
      { name: "SSC-A", bits: 32, range: 262144 },
    ],
    datasets: [{ index: 0, parameters: 2, events: N }],
    normalisations: [],
    warnings: [],
    store: { sampleId, name: "Deferred", eventCount: N, parameterCount: 2, bytes: N * 2 * 4 },
  };
  const nodes: Record<string, ProjectNode> = {};
  let revision = 1;
  setFlowEnabled(true);
  try {
    const out = await executeImportFcs(
      {
        getState: () =>
          ({ nodes, rootOrder: [], childOrder: {}, activeNodeId: null, revision, projectName: "axis-gate pin" }) as unknown as DocumentState,
        flowStore: asyncStore,
        importFcs: async () => summary,
        createFlowSample: (ref: FlowSampleRef) => {
          setTimeout(() => {
            nodes[ref.sampleId] = createSampleNode(ref.sampleId, ref.name, ref);
            revision++;
          }, 25);
          return ref.sampleId;
        },
        // The UI path's flush: one zero timer, no revision wait.
        flush: () => new Promise<void>((resolve) => setTimeout(resolve, 0)),
      },
      { path: "deferred.fcs", sample_id: sampleId },
      "project-1",
    );
    eq(out.created?.sample_id, sampleId, "deferred-commit import still creates the sample");
    ok(listSamples().includes(sampleId), "deferred-commit import mirrors into the viewer store");
    eq(getColumn(sampleId, "FSC-A").length, N, "mirrored columns hold the events");
  } finally {
    setFlowEnabled(false);
    unloadSample(sampleId);
  }
}

console.log(`flow-axis-gate: ${n} pins passed`);
