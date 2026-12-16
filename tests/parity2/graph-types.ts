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
import { GRAPH_OPTIONS_BY_TABLE, GRAPHS, graphOptions, graphSeries, newGraphOptions } from "../../src/views/graphs";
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
  // Range top clears the top ridge's peak (slot 1 + default overlap 1.4,
  // +0.5 padding): the old fixed top (1.5) clipped that peak flat — see
  // the plane4 lane D visual proof. Disclosed pin update.
  strictEqual(yaxis.range?.join(","), "-0.5,2.9");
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
