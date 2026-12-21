// Flow axis titles / default params / gate drawing pins (Smit hands-on
// QA Dec 18 2026): the Flow Dot Plot showed no axis titles or parameter
// pickers, and a drawn rectangle gated nothing. Pre-fix FAIL, post-fix
// PASS. Run: node --import tsx tests/flow-axis-gate.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  appendGatePopulation,
  gateBounds,
  gateContains,
  gateHandlePoints,
  gateDisplayValue,
  gateLabelPoint,
  gateOverlayPoints,
  gatePredicateWithVertex,
  movedGatePredicate,
  movedGatePredicateBy,
  populationPickerState,
  resizedGatePredicate,
  defaultFlowParams,
  gateDragMode,
  gateLabel,
  predicateFromDrawnShape,
} from "../src/flow/gate-draw";
import { InMemoryFlowStore, getColumn, listSamples, loadSample, unloadSample, type FlowEventStore } from "../src/flow/store";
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
const bar = readFileSync("src/views/graphs/flow-plot-bar.tsx", "utf8");
ok(bar.includes('ariaLabel="Graph X parameter"'), "X selector on graph");
ok(bar.includes('ariaLabel="Graph Y parameter"'), "Y selector on graph");
ok(bar.includes("FLOW_GATE_TOOLS"), "gate tools from shared meta");
const gateDraw = readFileSync("src/flow/gate-draw.ts", "utf8");
for (const label of ["Rectangle gate", "Polygon gate", "Ellipse gate"]) {
  ok(gateDraw.includes(label), `${label} labelled`);
}
const view = readFileSync("src/views/graphs/graph-view.tsx", "utf8");
ok(view.includes("appendGatePopulation"), "drawn gate appends population");
ok(view.includes("updateFlowSampleGating"), "gate writes gating tree");
ok(view.includes("FlowPlotBar"), "flow bar rendered on graph");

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

// ── Import read-back survives a deferred React commit (2.13.0 gate) ──
// The UI import path flushes one macrotask; the sample node lands
// several macrotasks later. Pre-fix executeImportFcs threw "could not
// be read back" before mirroring, so the sample's graphs drew empty.
await (async () => {
  setFlowEnabled(true);
  const nodes: Record<string, unknown> = {};
  let revision = 0;
  const columns: Record<string, Float32Array> = {
    "FSC-A": Float32Array.from([1, 2, 3]),
    "SSC-A": Float32Array.from([4, 5, 6]),
  };
  const out = await executeImportFcs(
    {
      getState: () => ({ nodes, rootOrder: [], childOrder: {}, activeNodeId: null, revision }) as never,
      createFlowSample: (ref) => {
        // Deferred commit: visible only after five macrotasks.
        let hops = 5;
        const land = () => {
          if (--hops > 0) return void setTimeout(land, 0);
          nodes[ref.sampleId] = { id: ref.sampleId, type: "sample", name: ref.name };
          revision++;
        };
        setTimeout(land, 0);
        return ref.sampleId;
      },
      // Exactly what document-import passes today.
      flush: () => new Promise((resolve) => setTimeout(resolve, 0)),
      importFcs: async (_path, sampleId) => ({
        sampleId: sampleId!,
        name: "deferred.fcs",
        sourcePath: "/mock/deferred.fcs",
        version: "FCS3.1",
        dataset: 0,
        eventCount: 3,
        parameters: [
          { name: "FSC-A", bits: 32, range: 262144 },
          { name: "SSC-A", bits: 32, range: 262144 },
        ],
        datasets: [{ index: 0, parameters: 2, events: 3 }],
        spillover: null,
        instrument: null,
        timeStep: null,
        normalisations: [],
        warnings: [],
        store: { sampleId: sampleId!, eventCount: 3 } as never,
      }),
      flowStore: {
        getColumn: async (_id: string, param: string) => columns[param] ?? null,
      } as unknown as FlowEventStore,
    },
    { path: "/mock/deferred.fcs" },
    "project-1",
  );
  const sampleId = (out.created as { sample_id: string }).sample_id;
  ok(sampleId in nodes, "deferred-commit import read back its sample node");
  ok(listSamples().includes(sampleId), "mirror loaded the viewer store after deferred commit");
  eq(Array.from(getColumn(sampleId, "FSC-A")), [1, 2, 3], "mirrored column readable by the plot builders");
  setFlowEnabled(false);
})();


// ── Drag-to-edit existing gates (Dec 20 QA) ──
{
  const r = { kind: "rect", xParam: "FSC-A", yParam: "SSC-A", xMin: 10, xMax: 50, yMin: 20, yMax: 80 } as const;
  eq(gateBounds(r, "FSC-A", "SSC-A"), { xMin: 10, xMax: 50, yMin: 20, yMax: 80 }, "rect bounds");
  eq(gateBounds(r, "FITC-A", "SSC-A"), undefined, "gate on other pair has no bounds here");
  eq(gateHandlePoints(gateBounds(r, "FSC-A", "SSC-A")!).length, 8, "8 handles");
  eq(movedGatePredicate(r, 5, -10), { ...r, xMin: 15, xMax: 55, yMin: 10, yMax: 70 }, "rect move");
  eq(resizedGatePredicate(r, "FSC-A", "SSC-A", "e", 70, 0), { ...r, xMax: 70 }, "east edge resize keeps west put");
  eq(resizedGatePredicate(r, "FSC-A", "SSC-A", "nw", 0, 100), { ...r, xMin: 0, yMax: 100 }, "corner resize");
  eq(resizedGatePredicate(r, "FSC-A", "SSC-A", "e", 10, 0), undefined, "resize to zero width refused");
  eq(resizedGatePredicate(r, "FSC-A", "SSC-A", "n", 0, 5), undefined, "resize crossing opposite edge refused");
  ok(gateContains(r, 30, 50) && !gateContains(r, 60, 50), "rect contains");
  const e = { kind: "ellipse", xParam: "FSC-A", yParam: "SSC-A", cx: 50, cy: 50, rx: 20, ry: 10 } as const;
  eq(gateBounds(e, "FSC-A", "SSC-A"), { xMin: 30, xMax: 70, yMin: 40, yMax: 60 }, "ellipse bounds");
  eq(movedGatePredicate(e, -10, 5), { ...e, cx: 40, cy: 55 }, "ellipse move");
  eq(resizedGatePredicate(e, "FSC-A", "SSC-A", "e", 90, 0),
    { ...e, cx: 60, rx: 30 }, "ellipse east resize scales rx, centre follows");
  ok(gateContains(e, 50, 50) && !gateContains(e, 69, 59), "ellipse contains by equation");
  const poly = { kind: "polygon", xParam: "FSC-A", yParam: "SSC-A", vertices: [[0, 0], [10, 0], [10, 10], [0, 10]] as [number, number][] } as const;
  eq(movedGatePredicate(poly, 1, 2), { ...poly, vertices: [[1, 2], [11, 2], [11, 12], [1, 12]] }, "polygon move");
  eq(resizedGatePredicate(poly, "FSC-A", "SSC-A", "se", 20, -10),
    { ...poly, vertices: [[0, -10], [20, -10], [20, 10], [0, 10]] }, "polygon resize scales vertices affinely");
  eq(gatePredicateWithVertex(poly, 1, 14, -2),
    { ...poly, vertices: [[0, 0], [14, -2], [10, 10], [0, 10]] }, "polygon vertex drag");
  eq(gatePredicateWithVertex({ ...poly, vertices: [[0, 0], [10, 0], [5, 10]] as [number, number][] }, 1, 0, 0), undefined, "vertex collapse below 3 distinct refused");
  eq(gatePredicateWithVertex({ ...poly, vertices: [[0, 0], [10, 0], [5, 10]] as [number, number][] }, 2, 5, 0), undefined, "vertex drag to collinear refused");
  ok(gateContains(poly, 5, 5) && !gateContains(poly, 15, 5), "polygon contains");
  eq(movedGatePredicate({ kind: "range", param: "FSC-A", min: 1 }, 1, 1), undefined, "range gate not drag-editable");
  // Wiring: hook commits via setPopulationPredicate; bar dedupes All events.
  const viewSrc = readFileSync("src/views/graphs/graph-view.tsx", "utf8");
  ok(viewSrc.includes("useFlowGateEdit") && viewSrc.includes("setPopulationPredicate"), "gate drag commits via setPopulationPredicate");
  ok(bar.includes("populationPickerState"), "population picker skips root (one All events)");
  ok(bar.includes("Drag a gate to move it"), "drag hint on the bar");
}

// ── Sweep 157 lane B: flow-gate drag fixes ──
{
  const close = (a: number, b: number, msg: string) => ok(Math.abs(a - b) < 1e-9, msg);
  // B1: rotated ellipse resize solves radii from target extents.
  const rot45 = { kind: "ellipse", xParam: "FSC-A", yParam: "SSC-A", cx: 0, cy: 0, rx: 20, ry: 10, rotation: 45 } as const;
  const b45 = gateBounds(rot45, "FSC-A", "SSC-A")!;
  close(b45.xMax - b45.xMin, b45.yMax - b45.yMin, "B1 rot45 bbox is square");
  eq(
    resizedGatePredicate(rot45, "FSC-A", "SSC-A", "e", b45.xMin + (b45.xMax - b45.xMin) * 1.5, 0),
    undefined,
    "B1 rot45 east-only drag refused (no radii give hx != hy at 45deg); bounds/hy unchanged",
  );
  const rot30 = { ...rot45, rotation: 30 } as const;
  const b30 = gateBounds(rot30, "FSC-A", "SSC-A")!;
  const east = resizedGatePredicate(rot30, "FSC-A", "SSC-A", "e", b30.xMax + (b30.xMax - b30.xMin) * 0.05, 0)!;
  const eb = gateBounds(east, "FSC-A", "SSC-A")!;
  close(eb.xMax, b30.xMax + (b30.xMax - b30.xMin) * 0.05, "B1 rotated east edge reaches the pointer");
  close(eb.xMin, b30.xMin, "B1 rotated east resize keeps west put");
  close(eb.yMax - eb.yMin, b30.yMax - b30.yMin, "B1 rotated east resize leaves hy unchanged");
  eq(gateLabelPoint(rot45, "FSC-A", "SSC-A"), { x: 0, y: 10 }, "B1 preview label at cy + ry, not bbox top");
  // B8: zero-extent gates resize when the target has extent.
  const flat = { kind: "rect", xParam: "FSC-A", yParam: "SSC-A", xMin: 10, xMax: 10, yMin: 0, yMax: 5 } as const;
  eq(resizedGatePredicate(flat, "FSC-A", "SSC-A", "e", 30, 0), { ...flat, xMax: 30 }, "B8 zero-width rect east drag");
  const flatPoly = { kind: "polygon", xParam: "FSC-A", yParam: "SSC-A", vertices: [[10, 0], [10, 5], [10, 2]] as [number, number][] } as const;
  eq(
    resizedGatePredicate(flatPoly, "FSC-A", "SSC-A", "e", 30, 0),
    { ...flatPoly, vertices: [[20, 0], [20, 5], [20, 2]] },
    "B8 zero-width polygon maps to target centre (affine fallback)",
  );
  // B7: boundary agrees with stats.
  const sq = { kind: "polygon", xParam: "FSC-A", yParam: "SSC-A", vertices: [[0, 0], [10, 0], [10, 10], [0, 10]] as [number, number][] } as const;
  ok(gateContains(sq, 10, 5) && gateContains(sq, 5, 10) && gateContains(sq, 10, 10), "B7 polygon right/top edges + vertex inside");
  ok(!gateContains(sq, 11, 5) && gateContains(sq, 0, 5), "B7 polygon outside/left edge");
  const excl = { kind: "rect", xParam: "FSC-A", yParam: "SSC-A", xMin: 0, xMax: 10, yMin: 0, yMax: 10, upperExclusive: true } as const;
  ok(gateContains(excl, 0, 0) && !gateContains(excl, 10, 5) && !gateContains(excl, 5, 10), "B7 rect upperExclusive honoured");
  ok(gateContains({ ...excl, upperExclusive: undefined }, 10, 10), "B7 plain rect maxima inclusive");
  // B5: pixel-shift move preserves log ratio width.
  const logRect = { kind: "rect", xParam: "FSC-A", yParam: "SSC-A", xMin: 100, xMax: 1000, yMin: 0, yMax: 10 } as const;
  const factor = 1000 / 316;
  const shifted = movedGatePredicateBy(logRect, (x, y) => ({ x: x * factor, y })) as typeof logRect;
  close(shifted.xMax / shifted.xMin, 10, "B5 log move keeps ratio width (no collapse)");
  close(shifted.xMin, 100 * factor, "B5 log move anchors shifted by the pixel factor");
  // B4: preview coords go through the break display map.
  const display = { map: (v: number) => (v <= 100 ? v / 200 : v >= 1000 ? 0.5 + (v - 1000) / 2000 : null), clamp: () => 0.5 };
  eq(gateDisplayValue(50, display), 0.25, "B4 in-segment value maps to display");
  eq(gateDisplayValue(500, display), 0.5, "B4 omitted-range value clamps to nearest edge");
  eq(gateDisplayValue(500, undefined), 500, "B4 no break is identity");
  // B3: overlay points are the press targets per kind.
  eq(gateOverlayPoints(sq, gateBounds(sq, "FSC-A", "SSC-A")!).length, 12, "B3 polygon overlay = 4 vertices + 8 bbox handles");
  eq(gateOverlayPoints(logRect, gateBounds(logRect, "FSC-A", "SSC-A")!).length, 8, "B3 rect overlay = 8 handles");
  // B6: saved root id normalizes; extra roots stay listed.
  const pops = [
    { id: "all-events", name: "All events", parentId: null },
    { id: "root-2", name: "Second root", parentId: null },
    { id: "gate-1", name: "Gate 1", parentId: "all-events" },
  ];
  eq(populationPickerState(pops, "all-events").value, "", "B6 saved root id shows All events, not blank");
  eq(populationPickerState(pops, "all-events").listed.map((p) => p.id), ["root-2", "gate-1"], "B6 extra root stays listed");
  eq(populationPickerState(pops, "root-2").value, "root-2", "B6 extra root selectable by id");
  // B2/B4/B5/B9 wiring (source pins).
  const viewSrc = readFileSync("src/views/graphs/graph-view.tsx", "utf8");
  ok(viewSrc.includes("flowContext?.loaded && flowStats"), "B2 editable gates need loaded + evaluated stats (drawn overlay)");
  ok(viewSrc.includes("drawnGateIds.has(p.id)"), "B2 editable gates limited to drawn overlay ids");
  ok(viewSrc.includes("gateEdit.clearPicked()"), "B9 Escape clears picked gate");
  ok(viewSrc.includes("canDragGate={editableGates.length > 0"), "B9 hint based on draggable drawn gates");
  const editSrc = readFileSync("src/views/graphs/flow-gate-edit.tsx", "utf8");
  ok(editSrc.includes("gatePreviewUpdate(el.layout, gate.id, now, xParam, yParam, breaks?.current)"), "B4 preview relayout maps through breaks");
  ok(editSrc.includes("movedGatePredicateBy(from,"), "B5 move drag pixel-shifts anchors");
  ok(editSrc.includes("if (enabled && el && shown"), "B9 overlay suppressed when not enabled");
  ok(editSrc.includes("setPicked(null);\n      return false;"), "B9 empty press clears picked");
  ok(bar.includes("canDragGate && ("), "B9 hint gated on canDragGate, not any non-root population");
}

// ── Sweep 158: polygon move collapse + flat 45deg ellipse resize ──
{
  const close = (a: number, b: number, msg: string) => ok(Math.abs(a - b) < 1e-9, msg);
  const square = { kind: "polygon", xParam: "FSC-A", yParam: "SSC-A", vertices: [[0, 0], [10, 0], [10, 10], [0, 10]] as [number, number][] } as const;
  // A broken-axis pixel-shift clamps omitted-range vertices onto the
  // same edge pixel: the square collapses to a segment, refused.
  eq(movedGatePredicateBy(square, (_x, y) => ({ x: 0, y })), undefined, "sweep158 polygon move clamped to a segment refused");
  // Distinct but collinear after the map (log underflow onto a line).
  eq(movedGatePredicateBy(square, (x, y) => ({ x: x + y, y: x + y })), undefined, "sweep158 polygon move to collinear ring refused");
  eq(
    movedGatePredicateBy(square, (x, y) => ({ x: x + 5, y: y - 2 })),
    { ...square, vertices: [[5, -2], [15, -2], [15, 8], [5, 8]] },
    "sweep158 polygon move that keeps its area still moves",
  );
  // B8 flat ellipse at 45deg: rx = 0 has no ratio to preserve, so it
  // solves a circle from the target — east and corner drags resize.
  const flat45 = { kind: "ellipse", xParam: "FSC-A", yParam: "SSC-A", cx: 0, cy: 0, rx: 0, ry: 10, rotation: 45 } as const;
  const fb = gateBounds(flat45, "FSC-A", "SSC-A")!;
  close(fb.xMax - fb.xMin, fb.yMax - fb.yMin, "sweep158 flat rot45 bbox is square");
  const eastFlat = resizedGatePredicate(flat45, "FSC-A", "SSC-A", "e", fb.xMax + 10, 0) as unknown as { cx: number; cy: number; rx: number; ry: number };
  ok(eastFlat !== undefined, "sweep158 B8 flat rot45 east drag resizes");
  close(eastFlat.rx, (fb.xMax + 10 - fb.xMin) / 2, "sweep158 flat rot45 east solves circle radius from target width");
  close(eastFlat.ry, eastFlat.rx, "sweep158 flat rot45 east solves a circle");
  close(eastFlat.cx, 5, "sweep158 flat rot45 east centre follows the target");
  const cornerFlat = resizedGatePredicate(flat45, "FSC-A", "SSC-A", "se", fb.xMax + 10, fb.yMin - 10) as unknown as { cx: number; cy: number; rx: number; ry: number };
  ok(cornerFlat !== undefined, "sweep158 B8 flat rot45 corner drag resizes");
  close(cornerFlat.rx, (fb.xMax + 10 - fb.xMin) / 2, "sweep158 flat rot45 corner solves circle radius from target");
  close(cornerFlat.ry, cornerFlat.rx, "sweep158 flat rot45 corner solves a circle");
  close(cornerFlat.cx, 5, "sweep158 flat rot45 corner centre x follows");
  close(cornerFlat.cy, -5, "sweep158 flat rot45 corner centre y follows");
  // The other flat orientation, and a zero-extent start.
  const flat45y = { ...flat45, rx: 10, ry: 0 } as const;
  const northFlat = resizedGatePredicate(flat45y, "FSC-A", "SSC-A", "n", 0, fb.yMax + 10) as unknown as { cx: number; cy: number; rx: number; ry: number };
  ok(northFlat !== undefined && northFlat.rx === northFlat.ry && northFlat.rx > 0, "sweep158 B8 flat rot45 (ry=0) north drag resizes to a circle");
  const point45 = { ...flat45, rx: 0, ry: 0 } as const;
  const cornerPoint = resizedGatePredicate(point45, "FSC-A", "SSC-A", "se", 20, -10) as unknown as { cx: number; cy: number; rx: number; ry: number };
  ok(cornerPoint !== undefined && cornerPoint.rx > 0 && cornerPoint.rx === cornerPoint.ry, "sweep158 B8 zero-extent rot45 corner drag resizes to a circle");
}

console.log(`flow-axis-gate: ${n} pins passed`);
