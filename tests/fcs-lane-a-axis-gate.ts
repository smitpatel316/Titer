// FCS lane A pins (Smit QA Dec 18): flow dot plot showed NO axis
// titles and NO X/Y parameter pickers, and drawing a rectangle made
// an annotation, not a gate/population. These pins fail on that
// build and pass once titles are Plotly {text} objects, the plot
// carries visible pickers + real gate tools, gate overlays reach
// every 2-D builder, and the sample sheet shows compensation +
// population stats (% parent / % total).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadFixtureSample, FLOW_FIXTURE_SAMPLE_ID } from "../src/flow/fixture";
import {
  buildFlowContourPlot,
  buildFlowDensityPlot,
  buildFlowDotPlot,
  buildFlowHistogram,
  buildFlowPseudocolorPlot,
} from "../src/flow/viewer";
import { flowDotPlot, flowHistogramPlot } from "../src/views/graphs/flow-plots";
import { paintOf } from "../src/views/graphs/plot-helpers";
import { computePopulationStats, resolvePopulationIndices } from "../src/flow/stats";
import { flowStoreVersion, getColumn, loadSample, subscribeFlowStore } from "../src/flow/store";
import type { GraphOptions } from "../src/store/types";
import { parseProjectText, serializeProjectFile } from "../src/lib/project-file";

let passed = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  await fn();
  passed++;
  console.log(`ok - ${name}`);
};

loadFixtureSample(4000, 42);
const axes = { sampleId: FLOW_FIXTURE_SAMPLE_ID, xParam: "CD4", yParam: "CD8" };
const titleText = (layout: Record<string, unknown>, key: string) =>
  (layout[key] as { title?: { text?: string } } | undefined)?.title?.text;

await check("every flow builder titles both axes with the parameter names ({text} form)", () => {
  for (const [label, fig] of [
    ["dot", buildFlowDotPlot(axes)],
    ["density", buildFlowDensityPlot(axes)],
    ["contour", buildFlowContourPlot(axes)],
    ["pseudocolor", buildFlowPseudocolorPlot(axes)],
  ] as const) {
    assert.equal(titleText(fig.layout, "xaxis"), "CD4", `${label} x title`);
    assert.equal(titleText(fig.layout, "yaxis"), "CD8", `${label} y title`);
    assert.equal(
      (fig.layout.title as { text?: string } | undefined)?.text?.includes("CD8 vs CD4"),
      true,
      `${label} figure title`,
    );
  }
  const hist = buildFlowHistogram({ sampleId: FLOW_FIXTURE_SAMPLE_ID, param: "CD4" });
  assert.equal(titleText(hist.layout, "xaxis"), "CD4", "histogram x title");
  assert.equal(titleText(hist.layout, "yaxis"), "Count", "histogram y title");
});

await check("axes-only flow graph (no sample yet) still titles axes from the picks", () => {
  const fig = flowDotPlot.build([], { flowXParam: "FITC-A", flowYParam: "PE-A" } as GraphOptions, paintOf({} as GraphOptions, 0));
  assert.equal(titleText(fig.layout as Record<string, unknown>, "xaxis"), "FITC-A");
  assert.equal(titleText(fig.layout as Record<string, unknown>, "yaxis"), "PE-A");
  const hist = flowHistogramPlot.build([], { flowXParam: "FITC-A" } as GraphOptions, paintOf({} as GraphOptions, 0));
  assert.equal(titleText(hist.layout as Record<string, unknown>, "xaxis"), "FITC-A");
  assert.equal(titleText(hist.layout as Record<string, unknown>, "yaxis"), "Count");
});

await check("gate overlay shapes reach the dot plot through the graph module", () => {
  const populations = [
    { id: "all", name: "All events", parentId: null },
    {
      id: "gate1",
      name: "Gate 1",
      parentId: "all",
      predicate: { kind: "rect" as const, xParam: "CD4", yParam: "CD8", xMin: 1000, xMax: 20000, yMin: 0, yMax: 500 },
    },
  ];
  const fig = flowDotPlot.build([], {
    flowSampleId: FLOW_FIXTURE_SAMPLE_ID,
    flowXParam: "CD4",
    flowYParam: "CD8",
    flowPopulations: populations,
  } as unknown as GraphOptions, paintOf({} as GraphOptions, 0));
  const shapes = (fig.layout as { shapes?: { type?: string; x0?: number }[] }).shapes ?? [];
  assert.equal(shapes.length, 1, "one gate shape drawn on the plot");
  assert.equal(shapes[0].type, "rect");
  assert.equal(shapes[0].x0, 1000);
});

await check("population stats carry exact count, % parent and % total", () => {
  const params = ["FSC-A", "SSC-A", "CD4", "CD8"];
  const cols = params.map((p) => getColumn(FLOW_FIXTURE_SAMPLE_ID, p));
  const populations = [
    { id: "all", name: "All events", parentId: null },
    { id: "cd4", name: "CD4+", parentId: "all", predicate: { kind: "range" as const, param: "CD4", min: 1000 } },
    {
      id: "cd4hi",
      name: "CD4 hi",
      parentId: "cd4",
      predicate: { kind: "range" as const, param: "CD4", min: 8000 },
    },
  ];
  const indices = resolvePopulationIndices(cols, params, populations);
  const stats = computePopulationStats(cols, params, populations, indices);
  const byId = Object.fromEntries(stats.map((s) => [s.id, s]));
  assert.equal(byId.all.count, 4000);
  assert.ok(byId.cd4.count > 1000 && byId.cd4.count < 1400, `CD4+ ~30% of 4000, got ${byId.cd4.count}`);
  assert.equal(byId.cd4.pctParent, (100 * byId.cd4.count) / 4000);
  assert.equal(byId.cd4hi.pctParent, (100 * byId.cd4hi.count) / byId.cd4.count);
  assert.equal(byId.cd4hi.pctTotal, (100 * byId.cd4hi.count) / 4000);
});

await check("drawn shape converts to a gate predicate, never an annotation", async () => {
  const gateDraw = await import("../src/flow/gate-draw");
  const rect = gateDraw.gatePredicateFromShape(
    { type: "rect", x0: 20000, y0: 500, x1: 1000, y1: 0 },
    "CD4",
    "CD8",
  );
  assert.deepEqual(rect, {
    kind: "rect",
    xParam: "CD4",
    yParam: "CD8",
    xMin: 1000,
    xMax: 20000,
    yMin: 0,
    yMax: 500,
  });
  const poly = gateDraw.gatePredicateFromShape(
    { type: "path", path: "M0,0 L10,0 L10,10 L0,10 Z" },
    "CD4",
    "CD8",
  );
  assert.equal(poly?.kind, "polygon");
  assert.equal(poly?.kind === "polygon" ? poly.vertices.length : 0, 4);
  // A degenerate drag (a click) makes no gate.
  assert.equal(gateDraw.gatePredicateFromShape({ type: "rect", x0: 5, y0: 5, x1: 5, y1: 9 }, "CD4", "CD8"), null);
  assert.equal(gateDraw.nextGateName([{ name: "Gate 1" }, { name: "Gate 2" }]), "Gate 3");
  assert.equal(gateDraw.nextGateName([]), "Gate 1");
});

await check("graph view carries visible X/Y pickers and real gate tools", () => {
  const bar = readFileSync("src/views/graphs/flow-plot-bar.tsx", "utf8");
  for (const needle of ["X parameter", "Y parameter", "FLOW_GATE_TOOLS", "of parent"]) {
    assert.ok(bar.includes(needle), `flow plot bar must offer ${needle}`);
  }
  // Gate labels come from the shared gate-tool meta the bar renders.
  const gateDrawSrc = readFileSync("src/flow/gate-draw.ts", "utf8");
  for (const label of ["Rectangle gate", "Polygon gate", "Ellipse gate"]) {
    assert.ok(gateDrawSrc.includes(label), `gate tools must offer ${label}`);
  }
  const view = readFileSync("src/views/graphs/graph-view.tsx", "utf8");
  assert.ok(view.includes("FlowPlotBar"), "graph view renders the flow plot bar");
  assert.ok(view.includes("gatePredicateFromShape"), "drawn gate shape becomes a population predicate");
  assert.ok(view.includes("updateFlowSampleGating"), "drawn gate is recorded on the sample gating tree");
});

await check("sample sheet shows compensation and population counts/% parent", () => {
  const sheet = readFileSync("src/views/flow/sample-view.tsx", "utf8");
  assert.ok(sheet.includes("Compensation"), "compensation section on the sample sheet");
  assert.ok(sheet.includes("spillover"), "spillover matrix displayed");
  assert.ok(sheet.includes("stats={"), "population stats passed to the gating panel");
  const panel = readFileSync("src/flow/gating-panel.tsx", "utf8");
  assert.ok(panel.includes("of parent"), "gating panel shows % of parent");
});

await check("mocked bridge implements flow_export_fcs for the export/reimport leg", () => {
  const mock = readFileSync("tests/ui/tauri-internals-mock.ts", "utf8");
  assert.ok(mock.includes('"flow_export_fcs"'), "mock handles flow_export_fcs");
});

await check("viewer store notifies when an import mirror lands", () => {
  const before = flowStoreVersion();
  let heard = 0;
  const off = subscribeFlowStore(() => heard++);
  loadSample("lane-a-notify", [new Float32Array([1, 2])], ["CD4"]);
  off();
  assert.equal(heard, 1);
  assert.ok(flowStoreVersion() > before);
});

await check("save/reopen keeps a flow graph parented to its sample, picks intact", () => {
  const text = serializeProjectFile({
    nodes: {
      sample1: {
        id: "sample1", type: "sample", name: "fortessa.fcs", parentId: null,
        flowSample: {
          sampleId: "sample1", sourcePath: "/mock/fortessa.fcs", sourceKind: "fcs",
          name: "fortessa.fcs", eventCount: 10000,
          parameters: [{ name: "FITC-A" }, { name: "PE-A" }],
        },
      },
      graph1: {
        id: "graph1", type: "graph", name: "Flow dot plot", parentId: "sample1",
        graphType: "flow-dot",
        graphOptions: { flowSampleId: "sample1", flowXParam: "FITC-A", flowYParam: "PE-A" },
      },
    },
    rootOrder: ["sample1"],
    childOrder: { sample1: ["graph1"] },
    activeNodeId: "graph1",
  } as never);
  const parsed = parseProjectText(text);
  assert.ok(!("error" in parsed), "project parses");
  const graph = (parsed as { project: { nodes: Record<string, { graphOptions?: GraphOptions }> } })
    .project.nodes.graph1;
  assert.ok(graph, "flow graph survives reopen (not dropped as table-less)");
  assert.equal(graph.graphOptions?.flowXParam, "FITC-A");
  assert.equal(graph.graphOptions?.flowYParam, "PE-A");
});

console.log(`${passed} passed`);
