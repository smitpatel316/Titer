/// <reference types="node" />
// Sweep 129 graphs-A pins (export/axis/title): H1, M1, M2, M3, M5, M9,
// M10, M11 (the last two also in tests/plane5/ytitle-paper.ts) and the
// axis/export/frame Lows taken by this lane: L6 (bubble colour mode),
// L7 (screen-cap note counts), L9 (label rich-text), L10 (inspector
// spine clamp). Standalone: `node --import tsx tests/sweep129-graphs-export.ts`.
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { DEFAULT_GRAPH_OPTIONS, type GraphOptions } from "../src/store/types";
import { readTable } from "../src/lib/dataset";
import { formatLabelForPlotly, formatLabelNodes, richTitleSegments } from "../src/lib/label-format";
import { GRAPHS, newGraphOptions, plotColumns, type GraphFigure } from "../src/views/graphs/index";
import { applyAxisFrame } from "../src/views/graphs/axis-frame";
import { competingRisksColumns } from "../src/views/graphs/competing-risks-cif";
import { densify } from "../src/views/graphs/dense-points";
import { graphInspectorGroups } from "../src/views/graphs/graph-inspector";
import { applyAdditionalTicks, applyScaleBars, paintOf, rasterTraces } from "../src/views/graphs/plot-helpers";

let n = 0;
const check = (name: string, fn: () => void) => {
  fn();
  n++;
  console.log(`ok ${n} - ${name}`);
};
const opts = (patch: Partial<GraphOptions> = {}): GraphOptions => ({ ...DEFAULT_GRAPH_OPTIONS, ...patch });
const fig = (layout: Record<string, unknown>): GraphFigure => ({ data: [], layout }) as unknown as GraphFigure;
type Trace = Record<string, any>;

// ── H1: over-cap raster export restores capped points whole ─────────────

check("H1: decimated parts restore once as WebGL markers + SVG line, every point once", () => {
  const full = {
    type: "scatter",
    mode: "lines+markers",
    name: "A",
    x: [0, 1, 2, 3],
    y: [1, 2, 3, 4],
    line: { color: "#111111", width: 2 },
    marker: { color: "#2563eb" },
    error_y: { type: "data", array: [0.1, 0.2, 0.3, 0.4] },
    customdata: ["A:0", "A:1", "A:2", "A:3"],
  };
  const screen: unknown[] = [
    // The line sibling comes first and carries no legend toggle; the
    // markers part carries it. Restoring must not resurrect the series.
    {
      type: "scatter", mode: "lines", x: full.x, y: full.y, cliponaxis: false,
      meta: { denseAux: "line", denseFullPoints: full },
    },
    {
      type: "scatter", mode: "markers", x: [0], y: [1], marker: { opacity: 0 },
      meta: { denseAux: "errors", denseFullPoints: full },
    },
    {
      type: "scattergl", mode: "markers", x: [0, 2], y: [1, 3], visible: "legendonly",
      meta: { denseFullPoints: full },
    },
  ];
  const raster = rasterTraces(screen) as Trace[];
  strictEqual(raster.length, 2, "one restored trace, split line/markers; siblings dropped");
  const [line, markers] = raster;
  strictEqual(line.type, "scatter");
  strictEqual(line.mode, "lines");
  deepStrictEqual(line.x, [0, 1, 2, 3], "the line holds every value");
  strictEqual(markers.type, "scattergl", "the points draw as WebGL, not SVG shapes");
  strictEqual(markers.mode, "markers");
  deepStrictEqual(markers.x, [0, 1, 2, 3], "every point exactly once, not the thinned subset");
  deepStrictEqual(markers.error_y.array, [0.1, 0.2, 0.3, 0.4], "every error bar");
  strictEqual(markers.visible, "legendonly", "a legend-hidden series stays hidden");
  strictEqual(markers.cliponaxis, false, "cliponaxis rides from the screen parts");
  strictEqual(markers.meta, undefined, "screen bookkeeping does not ride into the file");
});

check("H1+L6: bubble cap restores whole, colour mode read off the full list", () => {
  // 6001 points cap at stride 2; the one missing colour value sits on an
  // odd index the screen never draws. Read per list, the screen subset
  // is all-numeric (gradient) while the full list is not — the export
  // coloured differently from the screen.
  const rows = Array.from({ length: 6001 }, (_, i) => [
    `S${i}`,
    String(i),
    String(i % 97),
    "10",
    i === 5999 ? "" : String(i % 10),
  ]);
  const table = readTable({ columns: ["Title", "H", "W", "N", "C"], rows } as never);
  const options = {
    ...newGraphOptions("bubble-plot"),
    xVariable: "H",
    yVariable: "W",
    bubbleSizeVariable: "N",
    bubbleColorVariable: "C",
  };
  const cols = plotColumns(table, "bubble-plot", options, "multiple");
  const built = GRAPHS["bubble-plot"].build(cols, options, paintOf(options, 1), table.titles);
  const screen = (built.data as Trace[])[0];
  ok(screen.x.length <= 5000, `screen thinned to ${screen.x.length}`);
  strictEqual(screen.marker.colorscale, undefined, "screen uses the full list's colour mode, not a gradient");
  ok(Array.isArray(screen.marker.color), "screen colours are per-point, as the export's are");
  const raster = rasterTraces(built.data) as Trace[];
  strictEqual(raster.length, 1);
  strictEqual(raster[0].type, "scattergl");
  strictEqual(raster[0].x.length, 6001, "every bubble drawn in the over-cap raster export");
  strictEqual(raster[0].marker.color.length, 6001);
  strictEqual(raster[0].marker.colorscale, undefined, "export colour mode matches the screen");
  // The drawn subset's colours are the export's colours at those points.
  deepStrictEqual(
    screen.marker.color,
    (raster[0].marker.color as string[]).filter((_, i) => i % 2 === 0),
  );
});

// ── M1/M2/M9: scale bars and minor ticks ────────────────────────────────

check("M1: the right-Y scale bar measures in right-axis units", () => {
  const f = fig({
    xaxis: { type: "linear", range: [0, 10] },
    yaxis: { type: "linear", range: [0, 10] },
    yaxis2: { type: "linear", range: [100, 300] },
  });
  applyScaleBars(f, opts({ y2ScaleBar: { length: 50 } }));
  const shapes = f.layout.shapes as Trace[];
  const anns = f.layout.annotations as Trace[];
  strictEqual(shapes.length, 3);
  ok(shapes.every((s) => s.yref === "y2"), `shapes anchored to y2, got ${shapes.map((s) => s.yref)}`);
  strictEqual(anns[0].yref, "y2");
  const bar = shapes.find((s) => s.y0 !== s.y1)!;
  strictEqual(bar.y0, 104, "anchored 2% into the right axis's span");
  strictEqual(bar.y1 - bar.y0, 50);
});

check("M2: a scale bar on a log axis is placed in data units", () => {
  const f = fig({ xaxis: { type: "log", range: [-1, 3] }, yaxis: { type: "linear", range: [0, 1] } });
  applyScaleBars(f, opts({ xScaleBar: { length: 100 } }));
  const shapes = f.layout.shapes as Trace[];
  const anns = f.layout.annotations as Trace[];
  strictEqual(shapes.length, 3, "the bar draws (range [-1,3] is data 0.1–1000)");
  const bar = shapes.find((s) => s.x0 !== s.x1)!;
  ok(bar.x0 > 0.1 && bar.x0 < 1, `starts near the low end in data units, got ${bar.x0}`);
  strictEqual(bar.x1 - bar.x0, 100, "length in data units from its start");
  ok(bar.x1 <= 1000, "inside the axis span");
  // Annotations on a log axis take log10 of the value.
  ok(Math.abs(anns[0].x - Math.log10(bar.x0 + 50)) < 1e-12, `label at log10(mid), got ${anns[0].x}`);
  // A bar longer than the data span still does not draw.
  const long = fig({ xaxis: { type: "log", range: [-1, 3] } });
  applyScaleBars(long, opts({ xScaleBar: { length: 5000 } }));
  strictEqual(long.layout.shapes, undefined);
});

check("M9: user minor ticks add to a log axis's subdivisions", () => {
  const f = fig({
    xaxis: { type: "log", tickmode: "array", tickvals: [1, 10], minor: { tickvals: [2, 3, 5], ticklen: 3 } },
    yaxis: { type: "linear" },
  });
  applyAdditionalTicks(f, opts({ xMinorTicks: [4, 3] }));
  const minor = (f.layout.xaxis as Trace).minor as Trace;
  deepStrictEqual(minor.tickvals, [2, 3, 4, 5], "subdivisions survive, the user's tick joins, no duplicate");
  strictEqual(minor.ticklen, 3, "the axis's minor styling survives");
});

// ── M3/M10/M11: origins and the relocated Y title ───────────────────────

const frameFig = (): GraphFigure =>
  fig({
    margin: { l: 60, r: 16, t: 16, b: 40 },
    xaxis: { type: "linear", title: { text: "X" } },
    yaxis: { type: "linear", title: { text: "Y units", font: { size: 13 } } },
  });

check("M3: horizontal origin lines transpose to valid refs", () => {
  const f = frameFig();
  applyAxisFrame(f, opts({ xOrigin: 2, yOrigin: 5, xSpineColor: "#0044cc", ySpineColor: "#cc0000" }), {
    horizontal: true,
  });
  const shapes = f.layout.shapes as Trace[];
  strictEqual(shapes.length, 2);
  // Logical X runs down the physical Y axis: its origin is a horizontal
  // line at y=2; logical Y values run along physical X: a vertical line
  // at x=5. No xref "y" / yref "x" anywhere.
  const atX = shapes.find((s) => s.y0 === 2 && s.y1 === 2)!;
  deepStrictEqual([atX.xref, atX.yref, atX.x0, atX.x1], ["paper", "y", 0, 1]);
  strictEqual(atX.line.color, "#cc0000", "the Y spine's look, as on a vertical graph");
  const atY = shapes.find((s) => s.x0 === 5 && s.x1 === 5)!;
  deepStrictEqual([atY.xref, atY.yref, atY.y0, atY.y1], ["x", "paper", 0, 1]);
  strictEqual(atY.line.color, "#0044cc", "the X spine's look");
});

check("M10: Y-title rotation negates into Plotly's textangle", () => {
  const f = frameFig();
  applyAxisFrame(f, opts({ yTitleLocation: 0.9, yTitleRotation: -90 }));
  strictEqual((f.layout.annotations as Trace[])[0].textangle, 90, "−90 bottom-to-top reads up, not down");
  const g = frameFig();
  applyAxisFrame(g, opts({ yTitleLocation: 0.9, yTitleRotation: 45 }));
  strictEqual((g.layout.annotations as Trace[])[0].textangle, -45);
});

// ── M5: grouped CIF anchors ─────────────────────────────────────────────

check("M5: grouped CIF time axis anchors to the bottom row", () => {
  const dataset = readTable({
    columns: ["Title", "Time", "Outcome", "Arm"],
    rows: [
      ["s1", "1", "1", "A"],
      ["s2", "2", "2", "A"],
      ["s3", "3", "1", "A"],
      ["s4", "1", "2", "B"],
      ["s5", "2", "1", "B"],
      ["s6", "5", "1", "B"],
    ],
  } as never);
  const cols = competingRisksColumns(dataset, { time: "Time", status: "Outcome", groupBy: "Arm" })!;
  const options = newGraphOptions("competing-risks-cif");
  const built = GRAPHS["competing-risks-cif"].build(cols, options, paintOf(options, 4));
  const layout = built.layout as Record<string, Trace>;
  strictEqual(layout.xaxis.anchor, "y2", "the time axis sits under the bottom group, not the top");
  strictEqual(layout.yaxis.anchor, "x");
  strictEqual(layout.yaxis2.anchor, "x");
});

// ── L7/L9/L10 ───────────────────────────────────────────────────────────

check("L7: the screen-cap note counts only the decimated points", () => {
  const n = 10_000;
  const lineError = {
    type: "scatter",
    mode: "lines",
    name: "fit",
    x: Array.from({ length: n }, (_, i) => i),
    y: Array.from({ length: n }, () => 1),
    line: { color: "#111111" },
    error_y: { type: "data", array: Array.from({ length: n }, () => 0.5) },
  };
  const points = {
    type: "scatter",
    mode: "markers",
    name: "pts",
    x: Array.from({ length: 200 }, (_, i) => i),
    y: Array.from({ length: 200 }, () => 2),
    marker: { color: "#2563eb" },
  };
  const built = densify({ data: [lineError, points], layout: {} } as GraphFigure, opts({ screenPointCap: 100 }));
  const notes = (built.layout.annotations as Trace[]).map((a) => String(a.text));
  ok(
    notes.some((t) => t.includes("showing 100 of 200 points")),
    `note scopes to the 200 decimated points, got: ${notes.join(" | ")}`,
  );
});

check("L9: multiplication is not italics; escaped stars stay inside a pair; keys are unique", () => {
  deepStrictEqual(richTitleSegments("A*B*C"), [{ text: "A*B*C" }]);
  deepStrictEqual(richTitleSegments("2 * 3 * 4"), [{ text: "2 * 3 * 4" }]);
  deepStrictEqual(richTitleSegments("*log* conc"), [{ text: "log", italic: true }, { text: " conc" }]);
  deepStrictEqual(richTitleSegments("*a\\*b*"), [{ text: "a\\*b", italic: true }]);
  // Low#234 (Round 19): the escaped star emits as `&#42;` so a second
  // format pass cannot re-read it as an italic marker; Plotly decodes
  // it back to `*`, so the rendered label is unchanged.
  strictEqual(formatLabelForPlotly("*a\\*b*"), "<i>a&#42;b</i>");
  const nodes = formatLabelNodes("H_2O **x_1** H_2O");
  const keys = nodes
    .filter((node) => typeof node === "object" && node !== null)
    .map((node) => (node as { key: unknown }).key);
  strictEqual(new Set(keys).size, keys.length, `no duplicate React keys, got ${keys.join(",")}`);
});

check("L10: the inspector reports the clamped spine/title values it draws", () => {
  const groups = graphInspectorGroups({
    options: opts({
      xSpineWidth: 99,
      yTitleLocation: 2,
      yTitleRotation: 999,
      catTickSkip: 0,
      catTickRotate: 999,
    }),
    selectedKeys: [],
    drawnStyleOf: () => undefined,
  });
  const rows = Object.fromEntries(groups[0].rows.map((r) => [r.label, r.value]));
  ok(rows["X spine"].endsWith(", 6 px"), `spine width clamped to GRAPH_LIMITS, got ${rows["X spine"]}`);
  strictEqual(rows["Y title along axis"], "1 (0 bottom, 1 top)");
  strictEqual(rows["Y title rotation"], "180°");
  strictEqual(rows["Category labels"], "every 1, turned 90°");
});

console.log(`\n${n} sweep129 graphs-export pins passed`);
