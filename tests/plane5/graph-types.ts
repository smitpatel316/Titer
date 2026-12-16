/// <reference types="node" />
// Plane 5 lane B pins, standalone: `node --import tsx tests/plane5/graph-types.ts`.
// New on main (base bc400c17, where these fail — the types do not exist):
// raincloud-plot and slopegraph, and density/ridgeline over XY tables (per Y
// data set) and Multiple Variables tables (per chosen variable) — the scope
// PR #122 pinned as remaining ("needs plotColumns family handling"). KDE
// reference values are the parity2 lane's Python-computed ones (Silverman
// bw.nrd0 rule, 128-point cut=3 grid), reused here, not recomputed.
import { ok, strictEqual } from "node:assert/strict";
import { gaussianKde, silvermanBandwidth } from "../../src/lib/kde";
import { parseProjectFile, serializeProjectFile } from "../../src/lib/project-file";
import type { ProjectNode } from "../../src/store/types";
import { GRAPH_OPTIONS_BY_TABLE, GRAPHS, graphOptions, graphSeries, newGraphOptions, plotColumns } from "../../src/views/graphs";
import { buildBaseFigure } from "../../src/views/graphs/graph-figure";
import { readTable } from "../../src/lib/dataset";

let n = 0;
const check = (name: string, fn: () => void) => {
  fn();
  n++;
  console.log(`ok ${n} - ${name}`);
};
const near = (got: number, want: number, what: string) =>
  ok(Math.abs(got - want) <= 1e-9 * Math.abs(want), `${what}: got ${got}, want ${want}`);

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
  mode?: string;
  fill?: string;
  x?: unknown[];
  y?: unknown[];
  text?: string[];
};
const tracesOf = (fig: ReturnType<typeof buildBaseFigure>): Trace[] => (fig!.data ?? []) as Trace[];
const nums = (v: unknown[] | undefined) => v as number[];
const annotationsOf = (fig: ReturnType<typeof buildBaseFigure>) =>
  (fig!.layout.annotations ?? []) as { text?: string; x?: number; xanchor?: string }[];
const notesOf = (fig: ReturnType<typeof buildBaseFigure>) =>
  annotationsOf(fig)
    .map((a) => a.text ?? "")
    .join(" ");

const A = [1, 2, 2, 3, 4, 5, 9];
const B = [0.5, 1.5, 2.5, 3.5];
const twoCol = () =>
  columnTable(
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

// --- raincloud-plot on a Column table: half-violin + box + every point ---
check("raincloud-plot: composed half-violin, box and all points per column", () => {
  const graph = graphNode("raincloud-plot");
  const fig = buildBaseFigure(graph, { t1: twoCol(), g1: graph });
  ok(fig, "raincloud builds");
  const traces = tracesOf(fig);
  const violins = traces.filter((t) => t.type === "scatter" && t.fill === "toself");
  const boxes = traces.filter((t) => t.type === "box");
  const points = traces.filter((t) => t.type === "scatter" && t.mode === "markers");
  strictEqual(violins.length, 2, "one half-violin per column");
  strictEqual(boxes.length, 2, "one box per column");
  strictEqual(points.length, 2, "one points trace per column");
  // Half-violin of ColA (category 0): closed polygon on the 128-point KDE
  // grid, strictly on the +x side, reaching 0.42 at the peak, back leg on x=0.
  const v0 = violins[0];
  strictEqual(nums(v0.x).length, 256, "closed half-violin polygon (128 out, 128 back)");
  near(Math.max(...nums(v0.x)), 0.42, "peak reaches the violin reach");
  ok(nums(v0.x).every((x) => x >= 0 && x <= 0.42 + 1e-12), "violin stays on its own side of the category line");
  const ref = gaussianKde(A, silvermanBandwidth(A), 128);
  for (let i = 0; i < 128; i++) near(nums(v0.y)[i], ref.x[i], `violin grid y[${i}]`);
  ok(nums(v0.x).slice(128).every((x) => x === 0), "return leg runs along the category line");
  // Box of ColA sits on the other side, at the category offset.
  strictEqual(nums(boxes[0].x).join(","), "-0.28", "box centred left of the category");
  const boxTrace0 = boxes[0] as unknown as Record<string, unknown>;
  // The box is the box-and-violin plot's box (same helper), pinned against it.
  const bv = graphNode("box-violin");
  const bvBox = tracesOf(buildBaseFigure(bv, { t1: twoCol(), g1: bv })).find((t) => t.type === "box") as unknown as Record<string, unknown>;
  for (const k of ["q1", "median", "q3", "lowerfence", "upperfence"])
    strictEqual(JSON.stringify(boxTrace0[k]), JSON.stringify(bvBox[k]), `raincloud box ${k} matches box-violin's`);
  // Every value drawn as a point (no thinning), jittered around the box.
  strictEqual(nums(points[0].y).join(","), A.join(","), "all 7 values drawn, in order");
  strictEqual(nums(points[1].y).join(","), B.join(","), "all 4 values of ColB drawn");
  ok(nums(points[0].x).every((x) => x > -0.5 && x < 0), "points jitter around the box side");
});

// --- raincloud-plot options: bandwidth widens the KDE; whisker is the box's ---
check("raincloud-plot: densityBandwidth scales the half-violin KDE", () => {
  const g1 = graphNode("raincloud-plot");
  const f1 = tracesOf(buildBaseFigure(g1, { t1: twoCol(), g1 })).find((t) => t.fill === "toself")!;
  const g2 = graphNode("raincloud-plot", { densityBandwidth: 2 });
  const f2 = tracesOf(buildBaseFigure(g2, { t1: twoCol(), g1: g2 })).find((t) => t.fill === "toself")!;
  const ref2 = gaussianKde(A, silvermanBandwidth(A) * 2, 128);
  for (let i = 0; i < 128; i++) {
    near(nums(f2.y)[i], ref2.x[i], `bw2 grid y[${i}]`);
    ok(Math.abs(nums(f2.y)[i] - nums(f1.y)[i]) > 1e-12 || i % 32 === 0, "wider bandwidth, wider grid");
  }
});

// --- raincloud-plot on a Grouped table pools replicates per group ---
check("raincloud-plot on grouped: one composed series per group, pooled", () => {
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
  const graph = graphNode("raincloud-plot");
  const fig = buildBaseFigure(graph, { t1: table, g1: graph });
  const points = tracesOf(fig).filter((t) => t.type === "scatter" && t.mode === "markers");
  strictEqual(points.length, 2, "one points trace per group");
  // Group A pooled = [1,3,2,4,2,5,9] — same values as the KDE reference set A.
  strictEqual([...nums(points[0].y)].sort((a, b) => a - b).join(","), [...A].sort((a, b) => a - b).join(","), "group A pooled values all drawn");
  strictEqual(tracesOf(fig).filter((t) => t.type === "box").length, 2, "one box per group");
});

// --- raincloud-plot: a one-value series is named, its point still drawn ---
check("raincloud-plot: fewer than 2 values named on the figure, point drawn", () => {
  const table = columnTable(["One", "Many"], [
    ["r1", "7", "1"],
    ["r2", null, "2"],
    ["r3", null, "3"],
  ]);
  const graph = graphNode("raincloud-plot");
  const fig = buildBaseFigure(graph, { t1: table, g1: graph });
  const traces = tracesOf(fig);
  strictEqual(traces.filter((t) => t.type === "box").length, 1, "box only for the series that can hold one");
  const pts = traces.filter((t) => t.type === "scatter" && t.mode === "markers");
  strictEqual(nums(pts[0].y).join(","), "7", "the lone value still draws");
  ok(notesOf(fig).includes("“One” has fewer than 2 values"), `note names the series: ${notesOf(fig)}`);
});

// --- density / ridgeline on an XY table: per Y data set, X never a series ---
const xyTable = (): ProjectNode => ({
  id: "t1",
  type: "table",
  name: "XY",
  parentId: null,
  tableType: "xy",
  data: {
    columns: ["Title", "X", "A", "B"],
    rows: [
      ["", "10", "1", "0.5"],
      ["", "20", "2", "1.5"],
      ["", "30", "2", "2.5"],
      ["", "40", "3", "3.5"],
      ["", "50", "4", null],
      ["", "60", "5", null],
      ["", "70", "9", null],
    ],
  },
});
check("density-plot on XY: one curve per Y set, X excluded, values pooled from Y", () => {
  const graph = graphNode("density-plot");
  const fig = buildBaseFigure(graph, { t1: xyTable(), g1: graph });
  const traces = tracesOf(fig);
  strictEqual(traces.length, 2, "two Y sets, two curves");
  strictEqual(traces.map((t) => t.name).join("|"), "A|B", "series are the Y sets, never X");
  near(nums(traces[0].y)[64], 0.095187003216680013, "A f(mid) is the KDE of A's Y values [1,2,2,3,4,5,9]");
  near(nums(traces[1].y)[64], 0.24875131998962124, "B f(mid)");
  ok(!notesOf(fig).includes("fewer than 2"), "no series wrongly skipped");
});
check("density-plot on XY with replicate sub-columns: replicates pooled per Y set", () => {
  // Probe-found contract: pooling follows Titer's own set reading — a plain
  // A/A_2 naming reads as two sets everywhere (xy-scatter included); only
  // grouped-metadata sub-columns (A:Y1/A:Y2 under groups×replicates) form
  // one set, and then the density pools them, peak at the pooled KDE.
  const table: ProjectNode = {
    id: "t1",
    type: "table",
    name: "XY",
    parentId: null,
    tableType: "xy",
    data: {
      columns: ["Title", "X", "A:Y1", "A:Y2", "B:Y1", "B:Y2"],
      groups: 2,
      replicates: 2,
      rows: [
        ["", "10", "1", "2", "0.5", "9"],
        ["", "20", "2", "3", "1.5", "9"],
        ["", "30", "2", "4", "2.5", "9"],
        ["", "40", "3", null, "3.5", "9"],
        ["", "50", "4", null, null, "9"],
        ["", "60", "5", null, null, "9"],
        ["", "70", "9", null, null, "9"],
      ],
    },
  };
  const graph = graphNode("density-plot");
  const fig = buildBaseFigure(graph, { t1: table, g1: graph });
  const traces = tracesOf(fig);
  strictEqual(traces.map((t) => t.name).join("|"), "A|B", "one curve per Y set");
  const pooledA = [1, 2, 2, 3, 4, 5, 9, 2, 3, 4];
  near(Math.max(...nums(traces[0].y)), Math.max(...gaussianKde(pooledA, silvermanBandwidth(pooledA), 128).y), "A peak is the pooled peak");
});
check("ridgeline-plot on XY: one ridge per Y set, slots named by set", () => {
  const graph = graphNode("ridgeline-plot");
  const fig = buildBaseFigure(graph, { t1: xyTable(), g1: graph });
  const traces = tracesOf(fig);
  strictEqual(traces.length, 2, "two ridges");
  const yaxis = fig!.layout.yaxis as { ticktext?: string[] };
  strictEqual(yaxis.ticktext?.join("|"), "A|B", "slots named by Y set, first on top");
});

// --- density / ridgeline on a Multiple Variables table: the chosen variable ---
const mvTable = (): ProjectNode => ({
  id: "t1",
  type: "table",
  name: "MV",
  parentId: null,
  tableType: "multiple",
  data: {
    columns: ["Title", "Dose", "Resp", "Note"],
    rows: [
      ["s1", "1", "0.5", "x"],
      ["s2", "2", "1.5", "y"],
      ["s3", "2", "2.5", "x"],
      ["s4", "3", "3.5", "y"],
    ],
  },
});
check("density-plot on MV: the chosen variable only (xVariable), default its first numeric", () => {
  const def = graphNode("density-plot");
  const fdef = buildBaseFigure(def, { t1: mvTable(), g1: def });
  strictEqual(tracesOf(fdef).map((t) => t.name).join("|"), "Dose", "default: first numeric variable");
  const chosen = graphNode("density-plot", { xVariable: "Resp" });
  const fch = buildBaseFigure(chosen, { t1: mvTable(), g1: chosen });
  const traces = tracesOf(fch);
  strictEqual(traces.map((t) => t.name).join("|"), "Resp", "chosen variable only");
  near(nums(traces[0].y)[64], 0.24875131998962124, "Resp f(mid) = KDE of [0.5,1.5,2.5,3.5]");
  // plotColumns + graphSeries agree with the builder (the MCP/panel surface).
  const opts = chosen.graphOptions!;
  strictEqual(plotColumns(readTable(mvTable().data!), "density-plot", opts, "multiple").map((c) => c.name).join(","), "Resp");
  strictEqual(graphSeries("density-plot", mvTable().data!, "multiple", opts).join(","), "Resp");
});
check("ridgeline-plot on MV: the chosen variable, one ridge", () => {
  const graph = graphNode("ridgeline-plot", { xVariable: "Resp" });
  const fig = buildBaseFigure(graph, { t1: mvTable(), g1: graph });
  strictEqual(tracesOf(fig).length, 1, "one ridge for the chosen variable");
  strictEqual(tracesOf(fig)[0].name, "Resp");
});

// --- slopegraph: labelled two-condition lines, rows are items ---
check("slopegraph: one labelled line per item across the first two data sets", () => {
  const table = columnTable(["Before", "After"], [
    ["alpha", "10", "14"],
    ["beta", "3", "2"],
    ["gamma", "7", null], // single-sided: lone point + one label
  ]);
  const graph = graphNode("slopegraph");
  const fig = buildBaseFigure(graph, { t1: table, g1: graph });
  const traces = tracesOf(fig);
  const lines = traces.filter((t) => t.type === "scatter" && t.mode === "lines+markers");
  strictEqual(lines.length, 2, "paired items each get a line");
  strictEqual(`${nums(lines[0].x).join(",")}@${nums(lines[0].y).join(",")}`, "0,1@10,14", "alpha joins Before to After");
  strictEqual(nums(lines[1].y).join(","), "3,2", "beta joins its two values");
  const singles = traces.filter((t) => t.mode === "markers" && nums(t.x).length === 1);
  strictEqual(singles.length, 1, "gamma's lone point draws");
  strictEqual(nums(singles[0].y).join(","), "7");
  const anns = annotationsOf(fig).filter((a) => a.x === 0 || a.x === 1);
  strictEqual(anns.length, 5, "a label at every drawn endpoint (2+2+1)");
  strictEqual(anns.filter((a) => a.x === 0 && a.xanchor === "right").length, 3, "left labels sit left of x=0");
  strictEqual(anns.filter((a) => a.x === 1 && a.xanchor === "left").length, 2, "right labels sit right of x=1");
  ok(anns.some((a) => a.text === "alpha"), "items labelled by row title");
  // Untitled rows fall back to Item n (before-after's Subject n rule).
  ok(anns.some((a) => a.text === "gamma"), "single-sided item labelled");
});
check("slopegraph: a third data set is named on the figure, never silently dropped", () => {
  const table = columnTable(["Before", "After", "Extra"], [
    ["alpha", "10", "14", "99"],
    ["beta", "3", "2", "88"],
  ]);
  const graph = graphNode("slopegraph");
  const fig = buildBaseFigure(graph, { t1: table, g1: graph });
  ok(notesOf(fig).includes("“Extra” not drawn"), `note names the undrawn set: ${notesOf(fig)}`);
  const lines = tracesOf(fig).filter((t) => t.mode === "lines+markers");
  ok(lines.every((t) => nums(t.y).join(",") !== "99,88"), "no line draws the third set");
});
check("slopegraph: fewer than two data sets draws nothing and says so", () => {
  const table = columnTable(["Only"], [["a", "1"], ["b", "2"]]);
  const graph = graphNode("slopegraph");
  const fig = buildBaseFigure(graph, { t1: table, g1: graph });
  strictEqual(tracesOf(fig).length, 0, "no traces");
  ok(notesOf(fig).includes("needs two conditions"), `note: ${notesOf(fig)}`);
});
check("slopegraph: past 500 items the labels are omitted by name, lines all draw", () => {
  const rows: (string | null)[][] = Array.from({ length: 501 }, (_, i) => [`item${i + 1}`, `${i}`, `${i + 1}`]);
  const table = columnTable(["Before", "After"], rows);
  const graph = graphNode("slopegraph");
  const fig = buildBaseFigure(graph, { t1: table, g1: graph });
  const lines = tracesOf(fig).filter((t) => t.mode === "lines+markers");
  strictEqual(lines.length, 501, "every item's line draws");
  strictEqual(annotationsOf(fig).filter((a) => typeof a.text === "string" && a.text.startsWith("item")).length, 0, "no endpoint labels");
  ok(notesOf(fig).includes("Endpoint labels are omitted"), `note: ${notesOf(fig)}`);
});

// --- registration: offerings per table type ---
check("registration: raincloud/slopegraph and density-on-XY/MV offered where they belong", () => {
  const offered = (t: Parameters<typeof graphOptions>[0]) => GRAPH_OPTIONS_BY_TABLE[t].map((o) => o.value);
  ok(offered("column").includes("raincloud-plot") && offered("column").includes("slopegraph"), "column offers both new types");
  ok(offered("grouped").includes("raincloud-plot") && !offered("grouped").includes("slopegraph"), "grouped offers raincloud only");
  ok(offered("xy").includes("density-plot") && offered("xy").includes("ridgeline-plot"), "xy offers density family");
  ok(offered("multiple").includes("density-plot") && offered("multiple").includes("ridgeline-plot"), "MV offers density family");
  ok(!graphOptions("column", "sd").some((o) => o.value === "raincloud-plot"), "no raincloud on a summary table");
  ok(!graphOptions("xy", "sd").some((o) => o.value === "density-plot"), "no density on an XY summary table");
  ok(GRAPHS["raincloud-plot"] && GRAPHS["slopegraph"], "modules registered");
  strictEqual(newGraphOptions("raincloud-plot").densityBandwidth, 1, "raincloud default bandwidth");
});

// --- .hlx round-trip ---
check(".hlx round-trip: new types and densityBandwidth survive save/open", () => {
  const table = columnTable(["ColA"], [["r1", "1"], ["r2", "2"], ["r3", "3"]]);
  const gRain = graphNode("raincloud-plot", { densityBandwidth: 2.5, whisker: "tukey" });
  const gSlope = { ...graphNode("slopegraph"), id: "g2" };
  const nodes = { t1: table, g1: gRain, g2: gSlope };
  const text = serializeProjectFile({ nodes, rootOrder: ["t1"], childOrder: { t1: ["g1", "g2"] }, activeNodeId: "g1" });
  const readOk = (raw: unknown) => {
    const r = parseProjectFile(raw);
    if ("error" in r) throw new Error(r.error);
    return r;
  };
  const read = readOk(JSON.parse(text));
  strictEqual(read.project.nodes.g1.graphType, "raincloud-plot");
  strictEqual(read.project.nodes.g1.graphOptions?.densityBandwidth, 2.5, "bandwidth kept");
  strictEqual(read.project.nodes.g1.graphOptions?.whisker, "tukey", "whisker kept");
  strictEqual(read.project.nodes.g2.graphType, "slopegraph");
});

console.log(`\n${n} plane5 graph-types pins passed`);
