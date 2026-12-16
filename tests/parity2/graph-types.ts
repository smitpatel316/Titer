/// <reference types="node" />
// Parity2 lane L5 (graph types) pins, standalone: `node --import tsx tests/parity2/graph-types.ts`.
// New types: density-plot, ridgeline-plot, waterfall. Regression pins: box-violin (violin kind),
// histogram and estimation-plot already on main, so those must pass on the base too.
// KDE reference values computed independently in Python (Silverman rule of thumb as R's
// bw.nrd0: h = 0.9 * min(SD, IQRtype7/1.34) * n^-0.2; Gaussian kernel; grid min-3h..max+3h,
// 128 points) — hardcoded below, relative tolerance 1e-9.
import { ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gaussianKde, kdeOnGrid, silvermanBandwidth } from "../../src/lib/kde";
import { parseProjectFile, serializeProjectFile } from "../../src/lib/project-file";
import type { ProjectNode } from "../../src/store/types";
import { GRAPH_OPTIONS_BY_TABLE, GRAPHS, grandStatValues, graphHasGrandStat, graphOptions, graphSeries, newGraphOptions } from "../../src/views/graphs";
import { readTable } from "../../src/lib/dataset";
import { competingRisksCif, competingRisksColumns } from "../../src/views/graphs/competing-risks-cif";
import { addCovarianceHeatmap } from "../../src/views/graphs/covariance-heatmap";
import { heatmapTraceOptions } from "../../src/views/graphs/heatmap";
import { paintOf } from "../../src/views/graphs/plot-helpers";
import { XY_STYLE_SHORT } from "../../src/views/graphs/style-menus";
import { resultsPanelFigure } from "../../src/views/figures/results-panel";
import { buildBaseFigure } from "../../src/views/graphs/graph-figure";

let n = 0;
const check = (name: string, fn: () => void) => {
  fn();
  n++;
  console.log(`ok ${n} - ${name}`);
};
const near = (got: number, want: number, what: string) =>
  ok(Math.abs(got - want) <= 1e-9 * Math.abs(want), `${what}: got ${got}, want ${want}`);

// --- KDE core (src/lib/kde.ts) ---
const A = [1, 2, 2, 3, 4, 5, 9];
const B = [0.5, 1.5, 2.5, 3.5];
check("Silverman bandwidth matches R bw.nrd0 rule (Python reference)", () => {
  near(silvermanBandwidth(A), 1.1377795187694641, "bw A");
  near(silvermanBandwidth(B), 0.76351394208546164, "bw B");
});
check("bandwidth fallbacks: constant columns still get R nrd0's fallback bandwidth", () => {
  near(silvermanBandwidth([0, 0, 0, 0]), 0.68207245492967916, "bw const 0");
  near(silvermanBandwidth([5, 5, 5, 5]), 3.4103622746483957, "bw const 5");
  near(silvermanBandwidth([1, 1, 1, 2]), 0.12725232368091027, "bw near-const");
  strictEqual(silvermanBandwidth([3]), 0, "bw single value");
  strictEqual(silvermanBandwidth([]), 0, "bw empty");
});
check("Gaussian KDE on the 128-point cut=3 grid matches the Python reference", () => {
  const { x, y } = gaussianKde(A, silvermanBandwidth(A), 128);
  strictEqual(x.length, 128);
  near(x[0], -2.4133385563083927, "grid lo");
  near(x[64], 5.058372744537861, "grid mid");
  near(x[127], 12.413338556308393, "grid hi");
  near(y[0], 0.00061121928489305682, "f(lo)");
  near(y[64], 0.095187003216680013, "f(mid)");
  near(y[127], 0.00055645336006487835, "f(hi)");
  const kb = gaussianKde(B, silvermanBandwidth(B), 128);
  near(kb.y[64], 0.24875131998962124, "f B(mid)");
});

// --- sweep 128: KDE at extreme magnitudes stays finite ---
check("sweep128: KDE grid and curve are finite at 1e308 magnitudes", () => {
  for (const values of [
    [1e308, 1e308],
    [-1e308, 1e308],
  ]) {
    const h = silvermanBandwidth(values);
    ok(Number.isFinite(h) && h > 0, `finite bandwidth, got ${h}`);
    const { x, y } = gaussianKde(values, h, 128);
    ok(x.every(Number.isFinite), "grid finite (clamped past the finite range)");
    ok(y.every(Number.isFinite), "curve finite");
    ok(Math.max(...y) > 0, "curve has a peak");
  }
});

// --- sweep 128: large-n KDE is binned/truncated, within tolerance of exact ---
check("sweep128: large-n KDE matches the exact sum within 0.2% of peak", () => {
  const exact = (values: number[], h: number, grid: number[]) => {
    const norm = 1 / (values.length * h * Math.SQRT2 * Math.sqrt(Math.PI));
    return grid.map((at) => norm * values.reduce((s, v) => s + Math.exp(-0.5 * ((at - v) / h) ** 2), 0));
  };
  // Binned path: A repeated (n=7000) on its cut=3 grid.
  const many = Array.from({ length: 1000 }, () => A).flat();
  const h = silvermanBandwidth(many);
  const lo = Math.min(...A) - 3 * h;
  const hi = Math.max(...A) + 3 * h;
  const grid = Array.from({ length: 128 }, (_, i) => lo + (i * (hi - lo)) / 127);
  const got = kdeOnGrid(many, h, grid);
  const want = exact(many, h, grid);
  const peak = Math.max(...want);
  ok(got.every((y, i) => Math.abs(y - want[i]) <= 0.002 * peak), `binned within tolerance (peak ${peak})`);
  strictEqual(got.indexOf(Math.max(...got)), want.indexOf(peak), "peak grid point unchanged");
  // Truncated path: grid sparse against h (span/h > 1024), clusters on grid points.
  const sparse = Array.from({ length: 16 }, (_, i) => -200 + i * (400 / 15));
  const clustered = sparse.flatMap((at) => Array.from({ length: 500 }, () => at));
  const gotSparse = kdeOnGrid(clustered, 0.5, sparse);
  const wantSparse = exact(clustered, 0.5, sparse);
  const sparsePeak = Math.max(...wantSparse);
  ok(gotSparse.every((y, i) => Math.abs(y - wantSparse[i]) <= 0.002 * sparsePeak), "truncated within tolerance");
});

// --- helpers to build figures the way the app does ---
// TableData's column 0 is the row-title column: data columns follow it.
const columnTable = (columns: string[], rows: (string | null)[][]): ProjectNode => ({
  id: "t1",
  type: "table",
  name: "Data",
  parentId: null,
  tableType: "column",
  data: { columns: ["Title", ...columns], rows },
});
const graphNode = (graphType: ProjectNode["graphType"], extra: Record<string, unknown> = {}): ProjectNode => ({
  id: "g1",
  type: "graph",
  name: "G",
  parentId: "t1",
  graphType,
  graphOptions: { ...newGraphOptions(graphType!), ...extra },
});
type Trace = {
  type?: string;
  name?: string;
  x?: unknown[];
  y?: unknown[];
  base?: unknown[];
  text?: string[];
  fillpattern?: { shape: string };
  showlegend?: boolean;
};
const tracesOf = (fig: ReturnType<typeof buildBaseFigure>): Trace[] => (fig!.data ?? []) as Trace[];
const nums = (v: unknown[] | undefined) => v as number[];

// --- density-plot on a Column table ---
check("density-plot: one KDE curve per column on the reference grid", () => {
  const table = columnTable(
    ["ColA", "ColB"],
    [
      ["r1", "1", "0.5"],
      ["r2", "2", "1.5"],
      ["r3", "2", "2.5"],
      ["r4", "3", "3.5"],
      ["r5", "4", null],
      ["r6", "5", null],
      ["r7", "9", null],
    ],
  );
  const graph = graphNode("density-plot");
  const fig = buildBaseFigure(graph, { t1: table, g1: graph });
  ok(fig, "density figure builds");
  const traces = tracesOf(fig);
  strictEqual(traces.length, 2, "one curve per column");
  strictEqual(traces[0].name, "ColA");
  strictEqual(nums(traces[0].x).length, 128);
  near(nums(traces[0].y)[64], 0.095187003216680013, "ColA f(mid)");
  strictEqual(traces[1].name, "ColB");
  near(nums(traces[1].y)[64], 0.24875131998962124, "ColB f(mid)");
  strictEqual(
    ((fig!.layout.yaxis as { title?: { text?: string } }).title?.text ?? ""),
    "Density",
    "y axis titled Density",
  );
});

// --- density-plot on a Grouped table pools each group's replicates ---
check("density-plot on grouped: one curve per group, pooled replicates", () => {
  const table: ProjectNode = {
    id: "t1",
    type: "table",
    name: "Grouped",
    parentId: null,
    tableType: "grouped",
    data: {
      columns: ["Title", "A:Y1", "A:Y2", "B:Y1", "B:Y2"],
      rows: [
        ["r1", "1", "3", "0.5", "2.5"],
        ["r2", "2", "4", "1.5", "3.5"],
        ["r3", "2", "5", null, null],
        ["r4", "9", null, null, null],
      ],
    },
  };
  const graph = graphNode("density-plot");
  const fig = buildBaseFigure(graph, { t1: table, g1: graph });
  ok(fig, "grouped density builds");
  const traces = tracesOf(fig);
  strictEqual(traces.length, 2, "one curve per group");
  strictEqual(traces[0].name, "A");
  strictEqual(traces[1].name, "B");
  // Group A pooled = [1,3,2,4,2,5,9] = A sorted — same distribution as the KDE reference.
  near(Math.max(...nums(traces[0].y)), Math.max(...gaussianKde(A, silvermanBandwidth(A), 128).y), "group A peak");
});

// --- ridgeline-plot: closed filled ridges, first series on top ---
check("ridgeline-plot: stacked closed ridges on a common grid, first column on top", () => {
  const table = columnTable(
    ["ColA", "ColB"],
    [
      ["r1", "1", "0.5"],
      ["r2", "2", "1.5"],
      ["r3", "2", "2.5"],
      ["r4", "3", "3.5"],
      ["r5", "4", null],
      ["r6", "5", null],
      ["r7", "9", null],
    ],
  );
  const graph = graphNode("ridgeline-plot");
  const fig = buildBaseFigure(graph, { t1: table, g1: graph });
  ok(fig, "ridgeline builds");
  const traces = tracesOf(fig);
  strictEqual(traces.length, 2, "one ridge per column");
  // Closed polygon: 256 grid points forward + 256 back along the baseline.
  strictEqual(nums(traces[0].x).length, 512, "closed ridge polygon on the 256-point common grid");
  strictEqual(nums(traces[0].x)[511], nums(traces[0].x)[0], "polygon closes back at the first grid point");
  strictEqual(nums(traces[0].y)[256], 0, "the return leg runs along the bottom slot's baseline");
  // First column sits at the top slot (y=1), drawn last so it overlaps the ridge below.
  strictEqual(traces[1].name, "ColA");
  ok(Math.max(...nums(traces[1].y)) > 1, "top ridge rises above its slot");
  const yaxis = fig!.layout.yaxis as { ticktext?: string[]; tickvals?: number[]; range?: number[] };
  strictEqual(yaxis.ticktext?.join("|"), "ColA|ColB", "tick labels pair with tickvals [1, 0]");
  strictEqual(yaxis.tickvals?.join(","), "1,0", "first column at the top slot");
  // Range top clears the top ridge's peak (slot 1 + default overlap 1.4):
  // sweep 129 tightened the pad to +0.05 over the peak (2.45), where
  // #180 padded +0.5 (2.9); the old fixed top (1.5) clipped that peak
  // flat — see the plane4 lane D visual proof. Disclosed pin update.
  strictEqual(yaxis.range?.[0], -0.5);
  ok(Math.abs((yaxis.range?.[1] ?? 0) - 2.45) < 1e-9, `range top 2.45, got ${yaxis.range?.[1]}`);
});

// --- waterfall on XY and Column tables ---
check("waterfall (XY): floating bars from running totals, dashed connectors, cumulative hover", () => {
  const table: ProjectNode = {
    id: "t1",
    type: "table",
    name: "XY",
    parentId: null,
    tableType: "xy",
    data: {
      columns: ["Title", "X", "Delta"],
      rows: [
        ["", "1", "10"],
        ["", "2", "-3"],
        ["", "3", "5"],
        ["", "4", "-2"],
      ],
    },
  };
  const graph = graphNode("waterfall");
  const fig = buildBaseFigure(graph, { t1: table, g1: graph });
  ok(fig, "waterfall builds");
  const traces = tracesOf(fig);
  const bars = traces.find((t) => t.type === "bar")!;
  strictEqual(nums(bars.y).join(","), "10,-3,5,-2", "increments");
  strictEqual(nums(bars.base).join(","), "0,10,7,12", "floating bases are running totals before each step");
  const conn = traces.find((t) => t.type === "scatter")!;
  // Segments at cumulative-after levels 10, 7, 12 between neighbouring bars.
  strictEqual(nums(conn.y).filter((v) => v != null).join(","), "10,10,7,7,12,12", "connector levels");
  ok(bars.text?.[1]?.includes("-3") && bars.text?.[1]?.includes("7"), `hover names step and cumulative: ${bars.text?.[1]}`);
});
check("waterfall (Column): first column's values in row order, row titles label the steps", () => {
  const table = columnTable(
    ["Delta"],
    [
      ["Start", "5"],
      ["Dip", "-2"],
      ["Rise", "8"],
    ],
  );
  const graph = graphNode("waterfall");
  const fig = buildBaseFigure(graph, { t1: table, g1: graph });
  ok(fig, "column waterfall builds");
  const bars = tracesOf(fig).find((t) => t.type === "bar")!;
  strictEqual(nums(bars.y).join(","), "5,-2,8");
  strictEqual(nums(bars.base).join(","), "0,5,3");
  const xaxis = fig!.layout.xaxis as { ticktext?: string[] };
  strictEqual(xaxis.ticktext?.join("|"), "Start|Dip|Rise", "row titles label the steps");
});

// --- waterfall drawn-set agreement + missing steps (sweep 128 #2/#12) ---
const notesOf = (fig: ReturnType<typeof buildBaseFigure>) =>
  ((fig!.layout.annotations as { text?: string }[] | undefined) ?? []).map((a) => a.text ?? "");
check("waterfall (Column): a text first column does not blank the graph; the numeric column steps", () => {
  const table = columnTable(
    ["Label", "Delta"],
    [
      ["Start", "a", "5"],
      ["Dip", "b", "-2"],
      ["Rise", "c", "8"],
    ],
  );
  const graph = graphNode("waterfall");
  const fig = buildBaseFigure(graph, { t1: table, g1: graph });
  const bars = tracesOf(fig).find((t) => t.type === "bar")!;
  strictEqual(bars.name, "Delta", "the first column holding numbers is drawn");
  strictEqual(nums(bars.y).join(","), "5,-2,8");
  ok(!notesOf(fig).some((t) => t.includes("only")), "a text column is not an extra data set");
  strictEqual(graphSeries("waterfall", table.data!, "column", graph.graphOptions!).join(","), "Delta");
});
check("waterfall (Column): extra shown columns are named in a note, not dropped silently", () => {
  const table = columnTable(
    ["Delta", "Other"],
    [
      ["Start", "5", "100"],
      ["Rise", "8", "200"],
    ],
  );
  const graph = graphNode("waterfall");
  const fig = buildBaseFigure(graph, { t1: table, g1: graph });
  const bars = tracesOf(fig).find((t) => t.type === "bar")!;
  strictEqual(nums(bars.y).join(","), "5,8", "the first data set steps");
  ok(
    notesOf(fig).some((t) => t.includes("Waterfall plots \u201cDelta\u201d only")),
    `the extra column is named, got ${notesOf(fig).join(" | ")}`,
  );
});
check("waterfall: sets picks the drawn set, and the series list agrees (Column and XY)", () => {
  const table = columnTable(
    ["A", "B"],
    [
      ["Start", "1", "10"],
      ["Rise", "2", "20"],
    ],
  );
  const graph = graphNode("waterfall", { sets: ["B"] });
  const fig = buildBaseFigure(graph, { t1: table, g1: graph });
  const bars = tracesOf(fig).find((t) => t.type === "bar")!;
  strictEqual(bars.name, "B");
  strictEqual(nums(bars.y).join(","), "10,20", "B steps, not A");
  strictEqual(graphSeries("waterfall", table.data!, "column", graph.graphOptions!).join(","), "B", "series == [B]");
  ok(!notesOf(fig).some((t) => t.includes("only")), "an unshown set needs no extra-set note");

  const xy: ProjectNode = {
    id: "t1",
    type: "table",
    name: "XY",
    parentId: null,
    tableType: "xy",
    data: {
      columns: ["Title", "X", "A", "B"],
      rows: [
        ["", "1", "1", "10"],
        ["", "2", "2", "20"],
      ],
    },
  };
  const xyGraph = graphNode("waterfall", { sets: ["B"] });
  const xyFig = buildBaseFigure(xyGraph, { t1: xy, g1: xyGraph });
  const xyBars = tracesOf(xyFig).find((t) => t.type === "bar")!;
  strictEqual(xyBars.name, "B");
  strictEqual(nums(xyBars.y).join(","), "10,20");
  strictEqual(graphSeries("waterfall", xy.data!, "xy", xyGraph.graphOptions!).join(","), "B", "XY series == [B]");

  const none = graphNode("waterfall", { sets: [] });
  strictEqual(buildBaseFigure(none, { t1: table, g1: none }), null, "no sets shown draws nothing");
  strictEqual(graphSeries("waterfall", table.data!, "column", none.graphOptions!).length, 0);
});
check("waterfall: missing steps are noted; cumulative bases exclude them (Column and XY)", () => {
  const table = columnTable(
    ["Delta"],
    [
      ["Start", "5"],
      ["Gap", null],
      ["Rise", "8"],
      ["", null],
    ],
  );
  const graph = graphNode("waterfall");
  const fig = buildBaseFigure(graph, { t1: table, g1: graph });
  const bars = tracesOf(fig).find((t) => t.type === "bar")!;
  strictEqual(nums(bars.y).join(","), "5,8");
  strictEqual(nums(bars.base).join(","), "0,5", "bases unchanged by the skipped step");
  ok(
    notesOf(fig).some((t) => t.includes("1 step with no value was skipped; cumulative totals exclude it")),
    `the missing step is named (trailing blank row is padding, not a step), got ${notesOf(fig).join(" | ")}`,
  );

  const xy: ProjectNode = {
    id: "t1",
    type: "table",
    name: "XY",
    parentId: null,
    tableType: "xy",
    data: {
      columns: ["Title", "X", "Delta"],
      rows: [
        ["", "1", "10"],
        ["", "2", null],
        ["", "3", "5"],
      ],
    },
  };
  const xyGraph = graphNode("waterfall");
  const xyFig = buildBaseFigure(xyGraph, { t1: xy, g1: xyGraph });
  const xyBars = tracesOf(xyFig).find((t) => t.type === "bar")!;
  strictEqual(nums(xyBars.y).join(","), "10,5");
  strictEqual(nums(xyBars.base).join(","), "0,10");
  ok(notesOf(xyFig).some((t) => t.includes("1 step with no value was skipped")), "XY missing step noted");
});
// --- sweep 128: density/ridgeline fill patterns draw; ridgeline has no phantom legend ---
check("sweep128: series pattern reaches density and ridgeline traces as fillpattern", () => {
  const table = columnTable(
    ["ColA", "ColB"],
    [
      ["r1", "1", "0.5"],
      ["r2", "2", "1.5"],
      ["r3", "2", "2.5"],
      ["r4", "3", "3.5"],
    ],
  );
  const series = { ColA: { pattern: "diagonal" } };
  const density = graphNode("density-plot", { series });
  const dTraces = tracesOf(buildBaseFigure(density, { t1: table, g1: density }));
  strictEqual(dTraces[0].fillpattern?.shape, "/", "density fillpattern drawn");
  strictEqual(dTraces[1].fillpattern, undefined, "unpatterned series stays plain");
  const ridge = graphNode("ridgeline-plot", { series });
  const rTraces = tracesOf(buildBaseFigure(ridge, { t1: table, g1: ridge }));
  strictEqual(rTraces.find((t) => t.name === "ColA")?.fillpattern?.shape, "/", "ridgeline fillpattern drawn");
});

check("sweep128: multi-series ridgeline reserves no legend margin", () => {
  const rows: (string | null)[][] = [
    ["r1", "1", "0.5", "10"],
    ["r2", "2", "1.5", "11"],
    ["r3", "2", "2.5", "12"],
    ["r4", "3", "3.5", "13"],
  ];
  const layoutOf = (cols: string[]) => {
    const table = columnTable(cols, rows.map((r) => r.slice(0, cols.length + 1)));
    const graph = graphNode("ridgeline-plot");
    return buildBaseFigure(graph, { t1: table, g1: graph })!.layout as {
      showlegend?: boolean;
      margin?: { r?: number };
    };
  };
  const one = layoutOf(["ColA"]);
  const three = layoutOf(["ColA", "ColB", "ColC"]);
  strictEqual(three.showlegend, false, "no legend shown");
  strictEqual(three.margin?.r, one.margin?.r, "right margin matches single-series (no phantom legend)");
});

// --- sweep 128: density panel fields clamp to GRAPH_LIMITS like the file reader ---
check("sweep128: bandwidth/ridge-height panel handlers clamp (source pin)", () => {
  const src = readFileSync("src/views/graphs/format-sections-data.tsx", "utf8");
  ok(src.includes("clamp(v, GRAPH_LIMITS.densityBandwidth)"), "bandwidth clamped on set");
  ok(src.includes("clamp(v, GRAPH_LIMITS.ridgelineOverlap)"), "ridge height clamped on set");
});

// --- sweep 129 (graphs data lane): M4/M6/M7 + L1/L2/L3/L4/L5/L8/L12 ---
check("sweep129 M4: row-title X labels stay aligned past a blank X", () => {
  const table: ProjectNode = {
    id: "t1", type: "table", name: "XY", parentId: null, tableType: "xy",
    data: { columns: ["Title", "X", "Y"], rows: [["a", "1", "10"], ["b", null, "20"], ["c", "3", "30"]] },
  };
  const graph = graphNode("xy-scatter", { xRowTitleLabels: true });
  const fig = buildBaseFigure(graph, { t1: table, g1: graph });
  const xaxis = fig!.layout.xaxis as { tickvals?: number[]; ticktext?: string[] };
  strictEqual(xaxis.tickvals?.join(","), "1,3", "ticks at the present X values");
  strictEqual(xaxis.ticktext?.join("|"), "a|c", "each title on its own row's tick, not shifted by the blank");
});

check("sweep129 M6: grand lines pool only data values on the left value axis", () => {
  // Types whose axis is not the data values offer/draw no grand line.
  for (const type of ["density-plot", "ridgeline-plot", "histogram", "survival", "competing-risks-cif", "grouped-stacked"] as const) {
    strictEqual(graphHasGrandStat(type), false, `${type} has no grand line`);
    strictEqual(grandStatValues(type, readTable({ columns: ["Title", "A"], rows: [["r", "1"]] }).columns, newGraphOptions(type)).length, 0, `${type} pools nothing`);
  }
  // Waterfall (Lane C): the panel still offers no grand line, but pooling
  // follows the input structure so a file-stored grandMean draws over the
  // plotted values instead of nothing.
  strictEqual(graphHasGrandStat("waterfall"), false, "waterfall panel offers no grand line");
  strictEqual(grandStatValues("waterfall", readTable({ columns: ["Title", "A"], rows: [["r", "1"]] }).columns, newGraphOptions("waterfall")).join(","), "1", "waterfall pools its plotted values for a stored grandMean");
  // XY: X, the X-error column and the right-Y set are not pooled.
  const xy = readTable({
    columns: ["Title", "X", "X error", "A", "B"],
    rows: [["r1", "1", "0.1", "10", "1000"], ["r2", "2", "0.2", "20", "2000"]],
  }).columns;
  const xyOpts = { ...newGraphOptions("xy-scatter"), xError: true, rightYDataset: "B" };
  strictEqual(grandStatValues("xy-scatter", xy, xyOpts).join(","), "10,20", "left-axis Y values only");
  // Summary: Means alone, never SD/N.
  const summaryCols = readTable({
    columns: ["Title", "A:Mean", "A:SD", "A:N", "B:Mean", "B:SD", "B:N"],
    rows: [["r1", "10", "1", "5", "20", "2", "5"]],
  }).columns;
  strictEqual(
    grandStatValues("grouped-bars", summaryCols, newGraphOptions("grouped-bars"), "mean-sd-n").join(","),
    "10,20",
    "summary Means only",
  );
  // Bubble: the Y column only, not size/color. Slopegraph: first two sets only.
  const bubbleCols = readTable({
    columns: ["Title", "X", "Y", "Size", "Color"],
    rows: [["r1", "1", "10", "99", "7"], ["r2", "2", "20", "98", "8"]],
  }).columns;
  strictEqual(grandStatValues("bubble-plot", bubbleCols, newGraphOptions("bubble-plot")).join(","), "10,20");
  const slopeCols = readTable({
    columns: ["Title", "A", "B", "C"],
    rows: [["r1", "1", "2", "999"]],
  }).columns;
  strictEqual(grandStatValues("slopegraph", slopeCols, newGraphOptions("slopegraph")).join(","), "1,2");
});

check("sweep129 M7: waterfall XY steps the first set that can step (blank or X-unpaired first set)", () => {
  const mk = (rows: (string | null)[][]): ProjectNode => ({
    id: "t1", type: "table", name: "XY", parentId: null, tableType: "xy",
    data: { columns: ["Title", "X", "A", "B"], rows },
  });
  for (const rows of [
    [["", "1", null, "10"], ["", "2", null, "20"]], // A all blank
    [["", "1", null, "10"], ["", "2", null, "20"], ["", null, "5", null]], // A only where X is blank
  ]) {
    const table = mk(rows);
    const graph = graphNode("waterfall");
    const fig = buildBaseFigure(graph, { t1: table, g1: graph });
    const bars = tracesOf(fig).find((tr) => tr.type === "bar")!;
    strictEqual(bars.name, "B", "the drawable set steps");
    strictEqual(nums(bars.y).join(","), "10,20");
    ok(!notesOf(fig).some((s) => s.includes("only")), `no extra-set note for the undrawable set, got ${notesOf(fig).join(" | ")}`);
    strictEqual(graphSeries("waterfall", table.data!, "xy", graph.graphOptions!).join(","), "B", "series agrees");
  }
});

check("sweep129 M8 (refuted): replicated waterfall steps carry no false missing-step note", () => {
  // Replicate columns at each X: one step per row at the replicates' center.
  const reps: ProjectNode = {
    id: "t1", type: "table", name: "XY", parentId: null, tableType: "xy",
    data: {
      columns: ["Title", "X", "Delta:Y1", "Delta:Y2"],
      rows: [["", "1", "10", "12"], ["", "2", "-3", "-1"], ["", "3", "5", "7"]],
      // Replicate sets are declared, not inferred from ":Y#" names
      // (tests/checks.ts xyReplicates convention); without this each
      // replicate column is its own set and only Y1 steps.
      groups: 1,
      replicates: 2,
    },
  };
  const graph = graphNode("waterfall");
  const fig = buildBaseFigure(graph, { t1: reps, g1: graph });
  const bars = tracesOf(fig).find((tr) => tr.type === "bar")!;
  strictEqual(nums(bars.y).join(","), "11,-2,6", "replicate centers step");
  ok(!notesOf(fig).some((s) => s.includes("skipped")), `no missing note, got ${notesOf(fig).join(" | ")}`);
  // Duplicate-X rows are separate steps in row order, likewise complete.
  const dup: ProjectNode = {
    id: "t1", type: "table", name: "XY", parentId: null, tableType: "xy",
    data: {
      columns: ["Title", "X", "Delta"],
      rows: [["", "1", "10"], ["", "1", "2"], ["", "2", "-3"], ["", "2", "1"], ["", "3", "5"], ["", "3", "1"]],
    },
  };
  const dupFig = buildBaseFigure(graph, { t1: dup, g1: graph });
  strictEqual(nums(tracesOf(dupFig).find((tr) => tr.type === "bar")!.y).length, 6, "each row steps");
  ok(!notesOf(dupFig).some((s) => s.includes("skipped")), "no missing note for duplicate X rows");
});

check("sweep129 L1/L2: raincloud bandwidth clamps; spaghetti is labelled but not a per-series mode", () => {
  const dataSrc = readFileSync("src/views/graphs/format-sections-data.tsx", "utf8");
  strictEqual(
    dataSrc.split("clamp(v, GRAPH_LIMITS.densityBandwidth)").length - 1,
    2,
    "density/ridgeline and raincloud handlers both clamp",
  );
  strictEqual(XY_STYLE_SHORT.spaghetti, "Spaghetti", "a spaghetti graph's Default label reads");
  const menuSrc = readFileSync("src/views/graphs/style-menus.ts", "utf8");
  ok(menuSrc.includes('filter((xyStyle) => xyStyle !== "spaghetti")'), "per-series menu excludes spaghetti");
});

check("sweep129 L3: slopegraph and xy-box refuse a summary table with a note", () => {
  const slopeTable: ProjectNode = {
    id: "t1", type: "table", name: "S", parentId: null, tableType: "column",
    data: {
      columns: ["Title", "A:Mean", "A:SD", "A:N", "B:Mean", "B:SD", "B:N"],
      rows: [["r1", "10", "1", "5", "20", "2", "5"]],
      summaryFormat: "mean-sd-n",
    },
  };
  const slope = graphNode("slopegraph");
  const slopeFig = buildBaseFigure(slope, { t1: slopeTable, g1: slope });
  strictEqual(tracesOf(slopeFig).length, 0, "no Mean-vs-SD slopes");
  ok(notesOf(slopeFig).some((s) => s.includes("summaries")), `summary note, got ${notesOf(slopeFig).join(" | ")}`);
  const boxTable: ProjectNode = {
    id: "t1", type: "table", name: "S", parentId: null, tableType: "xy",
    data: {
      columns: ["Title", "X", "A:Mean", "A:SD", "A:N"],
      rows: [["r1", "1", "10", "1", "5"], ["r2", "2", "20", "2", "5"]],
      summaryFormat: "mean-sd-n",
    },
  };
  const box = graphNode("xy-box");
  const boxFig = buildBaseFigure(box, { t1: boxTable, g1: box });
  strictEqual(tracesOf(boxFig).length, 0, "no Mean+SD+N boxes");
  ok(notesOf(boxFig).some((s) => s.includes("summaries")), `summary note, got ${notesOf(boxFig).join(" | ")}`);
});

check("sweep129 L4: CIF respects Y limits/scale, starts at the origin, paints by union cause", () => {
  const dataset = readTable({
    columns: ["Title", "Time", "Outcome", "Arm"],
    rows: [
      ["s1", "1", "1", "A"], ["s2", "2", "1", "A"], ["s3", "3", "0", "A"],
      ["s4", "1", "2", "B"], ["s5", "2", "1", "B"], ["s6", "3", "0", "B"],
    ],
  });
  const cols = competingRisksColumns(dataset, { time: "Time", status: "Outcome" })!;
  const opts = { ...newGraphOptions("competing-risks-cif"), yMax: 0.5 };
  const fig = competingRisksCif.build(cols, opts, paintOf(opts, 2));
  strictEqual(((fig.layout.yaxis as { range?: number[] }).range ?? []).join(","), "0,0.5", "explicit yMax replaces the 1");
  const trace = (fig.data as { x: number[]; y: number[] }[])[0];
  strictEqual(trace.x[0], 0, "band starts at time 0");
  strictEqual(trace.y[0], 0, "incidence 0 before the first event");
  const logOpts = { ...newGraphOptions("competing-risks-cif"), yScale: "log10" as const };
  const logFig = competingRisksCif.build(cols, logOpts, paintOf(logOpts, 2));
  const logRange = (logFig.layout.yaxis as { range?: number[] }).range;
  ok(!logRange || logRange.join(",") !== "0,1", `log Y range is not forced [0,1], got ${logRange}`);
  // Group A has cause 1 only, group B causes 1+2: B's cause-1 band
  // paints at its union position (index 2), not compressed to index 1.
  const groupedCols = competingRisksColumns(dataset, { time: "Time", status: "Outcome", groupBy: "Arm" })!;
  const paint = {
    color: (_n: string, i: number) => ["#111", "#222", "#333", "#444"][i % 4],
    line: (_n: string, i: number) => ({ color: ["#111", "#222", "#333", "#444"][i % 4], width: 2 }),
  } as never;
  const groupedFig = competingRisksCif.build(groupedCols, newGraphOptions("competing-risks-cif"), paint);
  const bCause1 = (groupedFig.data as { name: string; line: { color: string } }[]).find((tr) => tr.name.endsWith("Cause 1") && tr.name.includes("B"))!;
  strictEqual(bCause1.line.color, "#333", "union-position colour, unshifted by A's missing cause");
});

check("sweep129 L5: bar labels and slopegraph endpoint labels take the graph font face", () => {
  const table: ProjectNode = {
    id: "t1", type: "table", name: "XY", parentId: null, tableType: "xy",
    data: { columns: ["Title", "X", "Y"], rows: [["", "1", "10"], ["", "2", "20"]] },
  };
  const bar = graphNode("xy-bar", { barLabels: "outside", fontFamily: "Georgia, serif" });
  const barFig = buildBaseFigure(bar, { t1: table, g1: bar });
  const barTrace = tracesOf(barFig).find((tr) => tr.type === "bar") as { textfont?: { family: string } };
  strictEqual(barTrace.textfont?.family, "Georgia, serif", "bar label font face");
  const slopeTable = columnTable(["A", "B"], [["r1", "1", "2"], ["r2", "3", "4"]]);
  const slope = graphNode("slopegraph", { fontFamily: "Georgia, serif" });
  const slopeFig = buildBaseFigure(slope, { t1: slopeTable, g1: slope });
  const ann = (slopeFig!.layout.annotations as { font?: { family?: string } }[]).filter((a) => a.font?.family);
  ok(ann.length > 0 && ann.every((a) => a.font!.family === "Georgia, serif"), "endpoint label font face");
});

check("sweep129 L8: results-panel export shrinks to fit every row instead of clipping", () => {
  const many = { stats: Array.from({ length: 30 }, (_, i) => ({ label: `Stat ${i}`, value: i })) };
  const fig = resultsPanelFigure(many, { width: 400, height: 300 });
  const trace = (fig.data as { header: { height?: number; font: { size: number } }; cells: { height?: number } }[])[0];
  ok(trace.header.height !== undefined && trace.cells.height !== undefined, "row heights set when shrinking");
  ok((30 + 1) * trace.cells.height! <= 300 - 8, "every row fits the panel height");
  ok(trace.header.font.size < 13, "font shrinks with the rows");
  const few = resultsPanelFigure({ stats: [{ label: "P value", value: 0.03 }] }, { width: 400, height: 300 });
  const fewTrace = (few.data as { header: { height?: number; font: { size: number } } }[])[0];
  strictEqual(fewTrace.header.height, undefined, "a table that fits is unchanged");
  strictEqual(fewTrace.header.font.size, 13);
});

check("sweep129 L12: a lone heatmap z limit past the data drops; an explicit pair stands", () => {
  const base = newGraphOptions("heatmap");
  const range = { min: 0, max: 10 };
  strictEqual(heatmapTraceOptions({ ...base, heatmapZMin: 20 }, range).zmin, undefined, "zmin above data max dropped");
  strictEqual(heatmapTraceOptions({ ...base, heatmapZMax: -5 }, range).zmax, undefined, "zmax below data min dropped");
  strictEqual(heatmapTraceOptions({ ...base, heatmapZMin: 2 }, range).zmin, 2, "zmin within data kept");
  const pair = heatmapTraceOptions({ ...base, heatmapZMin: 20, heatmapZMax: 30 }, range);
  strictEqual(pair.zmin, 20, "explicit pair stands as a fixed scale");
  strictEqual(pair.zmax, 30);
  // Covariance: a lone user limit past the symmetric auto end falls back.
  const fig: { data: unknown[]; layout: Record<string, unknown> } = { data: [], layout: {} };
  addCovarianceHeatmap(
    fig as never,
    { covariance: { variables: ["a", "b"], values: [[1, 0.2], [0.2, 1]] } } as never,
    { ...newGraphOptions("covariance-heatmap"), heatmapZMin: 5 },
  );
  const trace = (fig.data as { zmin: number; zmax: number }[])[0];
  strictEqual(trace.zmin, -1, "symmetric fallback zmin");
  strictEqual(trace.zmax, 1, "symmetric fallback zmax");
});

// --- registration: pickers and the MCP build-graph surface read these lists ---
check("registration: density/ridgeline/waterfall offered where they belong (and not on summary tables)", () => {
  const offered = (t: Parameters<typeof graphOptions>[0]) => GRAPH_OPTIONS_BY_TABLE[t].map((o) => o.value);
  ok(offered("column").includes("density-plot") && offered("column").includes("ridgeline-plot") && offered("column").includes("waterfall"));
  ok(offered("grouped").includes("density-plot") && offered("grouped").includes("ridgeline-plot"));
  ok(offered("xy").includes("waterfall"));
  ok(!graphOptions("column", "sd").some((o) => o.value === "density-plot"), "no density on a summary table");
  strictEqual(newGraphOptions("density-plot").densityBandwidth, 1, "default bandwidth multiplier");
  strictEqual(newGraphOptions("ridgeline-plot").ridgelineOverlap, 1.4, "default ridge overlap");
});

// --- round-trip through the .hlx project file ---
check(".hlx round-trip: new graph types and their options survive save/open", () => {
  const table = columnTable(["ColA"], [["r1", "1"], ["r2", "2"], ["r3", "3"]]);
  const tableXY: ProjectNode = {
    id: "t2",
    type: "table",
    name: "XY",
    parentId: null,
    tableType: "xy",
    data: { columns: ["Title", "X", "Delta"], rows: [["", "1", "4"], ["", "2", "-1"]] },
  };
  const gDensity = graphNode("density-plot", { densityBandwidth: 1.5 });
  const gRidge = { ...graphNode("ridgeline-plot", { ridgelineOverlap: 2 }), id: "g2" };
  const gWater = { ...graphNode("waterfall"), id: "g3", parentId: "t2" };
  const nodes = { t1: table, t2: tableXY, g1: gDensity, g2: gRidge, g3: gWater };
  const text = serializeProjectFile({ nodes, rootOrder: ["t1", "t2"], childOrder: { t1: ["g1", "g2"], t2: ["g3"] }, activeNodeId: "g1" });
  const readOk = (raw: unknown) => {
    const r = parseProjectFile(raw);
    if ("error" in r) throw new Error(r.error);
    return r;
  };
  const read = readOk(JSON.parse(text));
  strictEqual(read.project.nodes.g1.graphType, "density-plot");
  strictEqual(read.project.nodes.g1.graphOptions?.densityBandwidth, 1.5, "bandwidth multiplier kept");
  strictEqual(read.project.nodes.g2.graphType, "ridgeline-plot");
  strictEqual(read.project.nodes.g2.graphOptions?.ridgelineOverlap, 2, "ridge overlap kept");
  strictEqual(read.project.nodes.g3.graphType, "waterfall");
  // A bogus bandwidth in a hand-edited file reads back clamped, never NaN.
  const raw = JSON.parse(text);
  raw.project.nodes.g1.graphOptions.densityBandwidth = 50;
  const clamped = readOk(raw).project.nodes.g1.graphOptions?.densityBandwidth;
  ok(clamped != null && clamped <= 10 && Number.isFinite(clamped), `bandwidth clamped into limits, got ${clamped}`);
});

// --- regression pins: already on main (must pass on the base too) ---
check("regression: box-violin violin kind, histogram and estimation plot exist on column tables", () => {
  const table = columnTable(
    ["ColA"],
    [["r1", "1"], ["r2", "2"], ["r3", "3"], ["r4", "4"], ["r5", "5"]],
  );
  const violin = graphNode("box-violin", { kind: "violin" });
  const vfig = buildBaseFigure(violin, { t1: table, g1: violin });
  ok(tracesOf(vfig).some((t) => t.type === "violin"), "violin trace builds");
  const hist = graphNode("histogram");
  const hfig = buildBaseFigure(hist, { t1: table, g1: hist });
  ok(tracesOf(hfig).some((t) => t.type === "bar"), "histogram bars build");
  ok(GRAPH_OPTIONS_BY_TABLE.column.some((o) => o.value === "estimation-plot"), "estimation plot offered");
  ok(GRAPHS["box-violin"] && GRAPHS["histogram"], "modules registered");
});

console.log(`\n${n} graph-types pins passed`);
