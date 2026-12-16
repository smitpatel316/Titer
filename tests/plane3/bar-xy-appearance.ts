// Lane B (seq 360, 362, 363, 364, 365, 369) bar/XY appearance pins. Standalone:
//   node --import tsx tests/plane3/bar-xy-appearance.ts
// Oracles are hand calculations from the fixtures below, not Titer's own
// output. Every case labelled FIX fails on the base commit (bc400c17) and
// passes here; the DEFAULT cases pin that an ordinary graph (no new option
// set) draws exactly as before.
import { readTable } from "../../src/lib/dataset";
import { parseProjectFile, serializeProjectFile } from "../../src/lib/project-file";
import * as PH from "../../src/views/graphs/plot-helpers";
import { GRAPHS, newGraphOptions } from "../../src/views/graphs";
import { buildGraphFigure } from "../../src/views/graphs/graph-figure";
import type { GraphOptions, ProjectNode, TableData } from "../../src/store/types";
import { paintOf } from "../../src/views/graphs/plot-helpers";

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (ok) {
    pass++;
    console.log(`ok   ${name}`);
  } else {
    fail++;
    console.log(`FAIL ${name} ${detail}`);
  }
};
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const noRun = async (): Promise<never> => {
  throw new Error("no analysis should run for an unlinked graph");
};

type Trace = Record<string, unknown> & {
  type?: string;
  mode?: string;
  x?: unknown[];
  y?: unknown[];
  text?: unknown[];
  textposition?: string;
  base?: number;
  q1?: number[];
  median?: number[];
  q3?: number[];
  width?: number;
};

// XY replicates: two Y sub-columns per row (an XY table's groups/replicates
// metadata, as the table editor's regroup writes it). Replicate 0: 10/20/30
// at X 1/2/3. Replicate 1: 12/22/32. Means per X: 11/21/31.
const xyTable: TableData = {
  columns: ["Title", "X", "Y:Y1", "Y:Y2"],
  groups: 1,
  replicates: 2,
  rows: [
    ["r1", "1", "10", "12"],
    ["r2", "2", "20", "22"],
    ["r3", "3", "30", "32"],
  ],
};
const xyCols = readTable(xyTable).columns;

// ── 360: bar value annotations ─────────────────────────────────────────────
{
  const opts = { ...newGraphOptions("xy-bar"), barLabels: "outside" as const } as GraphOptions;
  const fig = GRAPHS["xy-bar"].build(xyCols, opts, paintOf(opts, 1));
  const bar = (fig.data as Trace[]).find((t) => t.type === "bar");
  check("360 FIX xy-bar labels show each bar's value outside", !!bar && eq(bar.text, ["11", "21", "31"]) && bar.textposition === "outside", JSON.stringify(bar));
  const plain = GRAPHS["xy-bar"].build(xyCols, newGraphOptions("xy-bar"), paintOf(newGraphOptions("xy-bar"), 1));
  const plainBar = (plain.data as Trace[])[0];
  check("360 DEFAULT xy-bar has no label text", !!plainBar && !("text" in plainBar), JSON.stringify(plainBar?.text));
}

// Grouped: A centers 15/30, B centers 35/70 (means of the typed replicates).
{
  const grouped: TableData = {
    columns: ["Title", "A:Y1", "A:Y2", "B:Y1", "B:Y2"],
    rows: [
      ["r1", "10", "20", "30", "40"],
      ["r2", "20", "40", "60", "80"],
    ],
  };
  const ds = readTable(grouped);
  const opts = { ...newGraphOptions("grouped-bars"), barLabels: "inside" as const } as GraphOptions;
  const fig = GRAPHS["grouped-bars"].build(ds.numeric, opts, paintOf(opts, 2), ds.titles);
  const bars = (fig.data as Trace[]).filter((t) => t.type === "bar");
  check("360 FIX grouped-bars labels per group", eq(bars.map((b) => b.text), [["15", "30"], ["35", "70"]]) && bars.every((b) => b.textposition === "inside"), JSON.stringify(bars.map((b) => b.text)));
  const plainOpt = newGraphOptions("grouped-bars");
  const plain = GRAPHS["grouped-bars"].build(ds.numeric, plainOpt, paintOf(plainOpt, 2), ds.titles);
  check("360 DEFAULT grouped-bars has no label text", (plain.data as Trace[]).every((t) => !("text" in t)));
}

// ── 364: bar baseline ──────────────────────────────────────────────────────
{
  const opts = { ...newGraphOptions("xy-bar"), barBaseline: 5 } as GraphOptions;
  const fig = GRAPHS["xy-bar"].build(xyCols, opts, paintOf(opts, 1));
  const bar = (fig.data as Trace[]).find((t) => t.type === "bar");
  check("364 FIX xy-bar baseline 5 sets Plotly base", bar?.base === 5, JSON.stringify(bar?.base));
  const plain = GRAPHS["xy-bar"].build(xyCols, newGraphOptions("xy-bar"), paintOf(newGraphOptions("xy-bar"), 1));
  check("364 DEFAULT xy-bar sets no base", !("base" in ((plain.data as Trace[])[0] ?? {})));
}

// ── 362: spaghetti (line per replicate) ────────────────────────────────────
{
  const opts = { ...newGraphOptions("xy-scatter"), xyStyle: "spaghetti" as never } as GraphOptions;
  const fig = GRAPHS["xy-scatter"].build(xyCols, opts, paintOf(opts, 1));
  const traces = fig.data as Trace[];
  const lines = traces.find((t) => t.mode === "lines");
  const segments: [unknown[], unknown[]][] = [];
  if (lines) {
    let cx: unknown[] = [];
    let cy: unknown[] = [];
    (lines.x ?? []).forEach((xv, i) => {
      if (xv === null) {
        if (cx.length) segments.push([cx, cy]);
        cx = [];
        cy = [];
      } else {
        cx.push(xv);
        cy.push(lines.y?.[i]);
      }
    });
    if (cx.length) segments.push([cx, cy]);
  }
  check(
    "362 FIX spaghetti connects each replicate across X",
    eq(segments, [[[1, 2, 3], [10, 20, 30]], [[1, 2, 3], [12, 22, 32]]]),
    JSON.stringify(segments),
  );
  const markers = traces.find((t) => t.mode === "markers");
  check("362 FIX spaghetti still draws every point", !!markers && (markers.x?.length ?? 0) === 6, JSON.stringify(markers?.x));
  const plainOpt = { ...newGraphOptions("xy-scatter"), xyReplicates: "each" as const };
  const plain = GRAPHS["xy-scatter"].build(xyCols, plainOpt, paintOf(plainOpt, 1));
  check("362 DEFAULT scatter has no null-separated lines", !(plain.data as Trace[]).some((t) => (t.x ?? []).includes(null)));
}

// ── 362: box plots at X values ─────────────────────────────────────────────
{
  const mod = (GRAPHS as Record<string, (typeof GRAPHS)["xy-bar"] | undefined>)["xy-box"];
  check("362 FIX xy-box graph type exists", !!mod, "GRAPHS[xy-box] missing");
  if (mod) {
    const opts = newGraphOptions("xy-box");
    const fig = mod.build(xyCols, opts, paintOf(opts, 1));
    const box = (fig.data as Trace[]).find((t) => t.type === "box");
    // X=1: [10,12] median 11; X=2: [20,22] median 21; X=3: [30,32] median 31.
    check("362 FIX xy-box medians sit at their X values", !!box && eq(box.x, [1, 2, 3]) && eq(box.median, [11, 21, 31]), JSON.stringify(box && { x: box.x, median: box.median }));
    check("362 FIX xy-box width derives from the X spacing", !!box && typeof box.width === "number" && box.width > 0 && box.width <= 1, JSON.stringify(box?.width));
  }
}

// ── 363: plotting order ────────────────────────────────────────────────────
{
  const apply = (PH as unknown as { applyPlotOrder?: (fig: { data: unknown[]; layout: Record<string, unknown> }, o: GraphOptions) => void }).applyPlotOrder;
  check("363 FIX plot-order helper exists", typeof apply === "function");
  if (apply) {
    const opts = { ...newGraphOptions("xy-bar-scatter"), xyStyle: "points" as const, plotOrder: "points-on-top" as never } as GraphOptions;
    const fig = GRAPHS["xy-bar-scatter"].build(xyCols, opts, paintOf(opts, 1));
    const before = (fig.data as Trace[]).map((t) => t.type);
    apply(fig, opts);
    const after = (fig.data as Trace[]).map((t) => t.type);
    check("363 FIX points-on-top moves scatter after bars", after[after.length - 1] === "scatter" && before[0] === "bar", `${before} -> ${after}`);
    const plain = { data: [...fig.data], layout: {} };
    apply(plain, newGraphOptions("xy-bar-scatter"));
    check("363 DEFAULT order leaves traces untouched", eq((plain.data as Trace[]).map((t) => t.type), after));
  }
}

// ── 365: per-point nudge ───────────────────────────────────────────────────
{
  const plainOpt = { ...newGraphOptions("xy-scatter"), xyReplicates: "each" as const };
  const plain = GRAPHS["xy-scatter"].build(xyCols, plainOpt, paintOf(plainOpt, 1));
  const plainTrace = (plain.data as Trace[]).find((t) => t.mode === "markers") as Trace & { customdata?: string[] };
  const key0 = plainTrace?.customdata?.[0] ?? "";
  const opts = {
    ...newGraphOptions("xy-scatter"),
    xyReplicates: "each" as const,
    pointOffsets: { [key0]: { x: 100, y: 5 } },
  } as GraphOptions;
  const fig = GRAPHS["xy-scatter"].build(xyCols, opts, paintOf(opts, 1));
  const trace = (fig.data as Trace[]).find((t) => t.mode === "markers");
  check("365 FIX nudged point moves by dx/dy in data units", !!trace && trace.x?.[0] === 101 && trace.y?.[0] === 15, JSON.stringify({ key0, x: trace?.x?.[0], y: trace?.y?.[0] }));
  check("365 FIX other points stay put", !!trace && trace.x?.[1] === 1 && trace.y?.[1] === 12, JSON.stringify(trace && { x: trace.x?.[1], y: trace.y?.[1] }));
}

// ── 369: grand mean / median reference lines ───────────────────────────────
{
  const table: ProjectNode = {
    id: "t1",
    type: "table",
    name: "T",
    parentId: null,
    tableType: "column",
    data: {
      columns: ["Title", "A", "B"],
      rows: [
        ["r1", "10", "40"],
        ["r2", "20", "50"],
        ["r3", "30", "600"],
      ],
    },
  };
  // Pooled values [10,20,30,40,50,600]: mean 750/6 = 125; median (30+40)/2 = 35.
  const graph: ProjectNode = {
    id: "g1",
    type: "graph",
    name: "G",
    parentId: "t1",
    graphType: "mean-error",
    graphOptions: { ...newGraphOptions("mean-error"), grandMean: true, grandMedian: true } as GraphOptions,
  };
  const nodes = { t1: table, g1: graph };
  const { figure } = await buildGraphFigure(graph, nodes, { run: noRun });
  const shapes = ((figure?.layout.shapes as { y0?: number; y1?: number }[] | undefined) ?? []).filter((s) => s.y0 !== undefined);
  const annotations = (figure?.layout.annotations as { text?: string }[] | undefined) ?? [];
  check("369 FIX grand mean line at 125 with its label", shapes.some((s) => s.y0 === 125 && s.y1 === 125) && annotations.some((a) => (a.text ?? "").includes("125")), JSON.stringify({ shapes, annotations: annotations.map((a) => a.text) }));
  check("369 FIX grand median line at 35 with its label", shapes.some((s) => s.y0 === 35 && s.y1 === 35) && annotations.some((a) => (a.text ?? "").includes("35")), JSON.stringify(shapes));
  const plainGraph: ProjectNode = { ...graph, graphOptions: newGraphOptions("mean-error") };
  const plain = await buildGraphFigure(plainGraph, { t1: table, g1: plainGraph }, { run: noRun });
  const plainShapes = (plain.figure?.layout.shapes as { y0?: number }[] | undefined) ?? [];
  check("369 DEFAULT no grand lines", plainShapes.length === 0, JSON.stringify(plainShapes));
}

// ── sweep 129 M6: grand lines only where the axis is the data values ──
{
  const table: ProjectNode = {
    id: "t1", type: "table", name: "T", parentId: null, tableType: "column",
    data: { columns: ["Title", "A"], rows: [["r1", "10"], ["r2", "20"], ["r3", "30"]] },
  };
  const graph: ProjectNode = {
    id: "g1", type: "graph", name: "G", parentId: "t1", graphType: "density-plot",
    graphOptions: { ...newGraphOptions("density-plot"), grandMean: true, grandMedian: true } as GraphOptions,
  };
  const { figure } = await buildGraphFigure(graph, { t1: table, g1: graph }, { run: noRun });
  const annotations = (figure?.layout.annotations as { text?: string }[] | undefined) ?? [];
  check(
    "sweep129 M6 density draws no grand line on its Density axis",
    !annotations.some((a) => (a.text ?? "").includes("Grand")),
    JSON.stringify(annotations.map((a) => a.text)),
  );
}
{
  const table: ProjectNode = {
    id: "t1", type: "table", name: "T", parentId: null, tableType: "xy",
    data: {
      columns: ["Title", "X", "X error", "A", "B"],
      rows: [["r1", "1", "0.1", "10", "1000"], ["r2", "2", "0.2", "20", "2000"]],
    },
  };
  const graph: ProjectNode = {
    id: "g1", type: "graph", name: "G", parentId: "t1", graphType: "xy-scatter",
    graphOptions: {
      ...newGraphOptions("xy-scatter"), grandMean: true, xError: true, rightYDataset: "B",
    } as GraphOptions,
  };
  const { figure } = await buildGraphFigure(graph, { t1: table, g1: graph }, { run: noRun });
  const shapes = ((figure?.layout.shapes as { y0?: number }[] | undefined) ?? []).filter((s) => s.y0 !== undefined);
  const annotations = (figure?.layout.annotations as { text?: string }[] | undefined) ?? [];
  check(
    "sweep129 M6 grand mean pools left-axis Y only (no X error, no right-Y set)",
    shapes.some((s) => s.y0 === 15) && annotations.some((a) => (a.text ?? "").includes("Grand mean: 15")),
    JSON.stringify({ shapes, annotations: annotations.map((a) => a.text) }),
  );
}

// ── .hlx round-trip: new options survive save/open; bogus ones drop ───────
{
  const table: ProjectNode = {
    id: "t1",
    type: "table",
    name: "T",
    parentId: null,
    tableType: "xy",
    data: xyTable,
  };
  const opts = {
    ...newGraphOptions("xy-scatter"),
    barLabels: "outside",
    barBaseline: 5,
    plotOrder: "bars-on-top",
    grandMean: true,
    grandMedian: true,
    xyStyle: "spaghetti",
    pointOffsets: { "Y#0": { x: 1, y: 2 }, bogus: { x: "no", y: 1 } },
  } as unknown as GraphOptions;
  const graph: ProjectNode = { id: "g1", type: "graph", name: "G", parentId: "t1", graphType: "xy-scatter", graphOptions: opts };
  const text = serializeProjectFile({ nodes: { t1: table, g1: graph }, rootOrder: ["t1"], childOrder: { t1: ["g1"] }, activeNodeId: "g1" });
  const parsed = parseProjectFile(JSON.parse(text));
  const back = "error" in parsed ? undefined : parsed.project.nodes.g1?.graphOptions;
  check(
    "RT FIX lane options round-trip through .hlx",
    !!back &&
      (back as GraphOptions).barLabels === "outside" &&
      (back as GraphOptions).barBaseline === 5 &&
      (back as GraphOptions).plotOrder === "bars-on-top" &&
      (back as GraphOptions).grandMean === true &&
      (back as GraphOptions).grandMedian === true &&
      back.xyStyle === "spaghetti" &&
      eq((back as GraphOptions).pointOffsets, { "Y#0": { x: 1, y: 2 } }),
    JSON.stringify(back && { barLabels: (back as GraphOptions).barLabels, barBaseline: (back as GraphOptions).barBaseline, plotOrder: (back as GraphOptions).plotOrder, grandMean: (back as GraphOptions).grandMean, xyStyle: back.xyStyle, pointOffsets: (back as GraphOptions).pointOffsets }),
  );
  const bogus = {
    ...newGraphOptions("xy-scatter"),
    barLabels: "bogus-choice",
    plotOrder: "bogus-order",
  } as unknown as GraphOptions;
  const g2: ProjectNode = { ...graph, id: "g2", graphOptions: bogus };
  const text2 = serializeProjectFile({ nodes: { t1: table, g2 }, rootOrder: ["t1"], childOrder: { t1: ["g2"] }, activeNodeId: "g2" });
  const parsed2 = parseProjectFile(JSON.parse(text2));
  const back2 = "error" in parsed2 ? undefined : parsed2.project.nodes.g2?.graphOptions;
  check("RT FIX bogus choice values drop to absent", !!back2 && (back2 as GraphOptions).barLabels === undefined && (back2 as GraphOptions).plotOrder === undefined, JSON.stringify(back2 && [(back2 as GraphOptions).barLabels, (back2 as GraphOptions).plotOrder]));
}

console.log(`\nplane3/bar-xy-appearance: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
