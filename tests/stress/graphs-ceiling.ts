/// <reference types="node" />
// Stress-lane L4 pins: graphs at the ceiling (500k-point class).
//
// Behaviour pins, not timings: which layer a builder's points land on
// past the dense threshold, how many traces a before-after graph has,
// what the vector-export cap counts and says, and that the per-draw
// label/selection passes stay behaviour-identical. Sizes here are just
// past the thresholds (6k points, 2k subjects) so the pin runs in
// milliseconds; the 100k–500k measurements live in the lane report.
// Run: `node --import tsx tests/stress/graphs-ceiling.ts`.
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { DEFAULT_GRAPH_OPTIONS, type GraphOptions } from "../../src/store/types";
import type { Column } from "../../src/lib/dataset";
import { paintOf, rasterTraces, vectorTraces } from "../../src/views/graphs/plot-helpers";
import {
  exportShapeCount,
  hasWebglPoints,
  VECTOR_EXPORT_SHAPE_CAP,
  vectorExportTooLarge,
} from "../../src/views/graphs/plot-helpers";
import { blandAltmanGraph } from "../../src/views/graphs/bland-altman";
import { qqPlot } from "../../src/views/graphs/qq-plot";
import { residuals } from "../../src/views/graphs/residuals";
import { xySpikes } from "../../src/views/graphs/xy-spikes";
import { xyScatter } from "../../src/views/graphs/xy-scatter";
import { beforeAfter, groupedBeforeAfter } from "../../src/views/graphs/before-after";
import { bubblePlot } from "../../src/views/graphs/bubble-plot";
import { buildGroupedLines } from "../../src/views/graphs/grouped-common";
import { addObservedFitted } from "../../src/views/graphs/observed-fitted";
import { applyAxisBreaks } from "../../src/views/graphs/axis-breaks";
import { formatFigureLabels } from "../../src/lib/label-format";
import { drawnStyle, pointLabels, selectionRing } from "../../src/views/graphs/selection";
import { buildFlowDotPlot, buildFlowPseudocolorPlot } from "../../src/flow/viewer";
import { FLOW_FIXTURE_SAMPLE_ID, loadFixtureSample } from "../../src/flow/fixture";

let checks = 0;
const eq = (actual: unknown, expected: unknown, msg: string) => {
  strictEqual(actual, expected, msg);
  checks++;
};
const truthy = (value: unknown, msg: string) => {
  ok(value, msg);
  checks++;
};

const rng = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const col = (name: string, values: number[], set?: string): Column =>
  ({
    name,
    cells: values.map(String),
    byRow: [...values],
    values,
    rows: values.map((_, i) => i),
    ...(set ? { set } : {}),
  }) as Column;
const opts = (patch: Partial<GraphOptions> = {}): GraphOptions => ({ ...DEFAULT_GRAPH_OPTIONS, ...patch });
const paint = (o: GraphOptions, names: string[]) => paintOf(o, names.length, names);
type Trace = Record<string, any>;
const pointsOf = (traces: unknown[]) =>
  (traces as Trace[]).reduce((sum, t) => sum + (Array.isArray(t.x) ? t.x.filter((v: unknown) => v !== null).length : 0), 0);
const typesOf = (traces: unknown[]) => (traces as Trace[]).map((t) => `${t.type}/${t.mode ?? ""}`);

// ── Builders that skipped the dense layer now ride it ──────────────────
{
  const n = 6000;
  const r = rng(42);
  const a = Array.from({ length: n }, () => r() * 100);
  const b = a.map((v) => v + r() * 4 - 2);
  const o = opts();

  const ba = blandAltmanGraph.build([col("A", a), col("B", b)], o, paint(o, ["A"]));
  truthy(typesOf(ba.data).includes("scattergl/markers"), "bland-altman points go WebGL past the dense threshold");
  eq(pointsOf(ba.data), n + 6, "bland-altman keeps every point (3 guide lines × 2)");

  const qq = qqPlot.build([col("A", a)], o, paint(o, ["A"]));
  truthy(typesOf(qq.data).includes("scattergl/markers"), "qq points go WebGL past the dense threshold");
  eq(pointsOf(qq.data), n + 2, "qq keeps every point plus the identity line");

  const xcols = [col("X", Array.from({ length: n }, (_, i) => i)), col("Y", a)];
  const ro = opts({ residualsAs: "predicted" });
  const re = residuals.build(xcols, ro, paint(ro, ["Y"]));
  truthy(typesOf(re.data).includes("scattergl/markers"), "residual points go WebGL past the dense threshold");
  eq(pointsOf(re.data), n, "residuals keep every point");

  const sp = xySpikes.build(xcols, o, paint(o, ["Y"]));
  truthy(typesOf(sp.data).includes("scattergl/markers"), "spike tips go WebGL past the dense threshold");
  truthy(typesOf(sp.data).includes("scatter/lines"), "spike stems stay one whole SVG path");
  eq(pointsOf(sp.data), 3 * n, "spikes keep every stem point (2 per spike + null) and tip");

  // Small graphs are untouched: the layer is a no-op at or under 5000.
  const small = blandAltmanGraph.build([col("A", a.slice(0, 20)), col("B", b.slice(0, 20))], o, paint(o, ["A"]));
  truthy(typesOf(small.data).every((t) => !t.startsWith("scattergl")), "a small bland-altman stays plain SVG scatter");
}

// ── Grouped lines: dense on numeric rows, whole SVG on category rows ──
{
  const n = 6000;
  const r = rng(11);
  const a = Array.from({ length: n }, () => r() * 100);
  const b = a.map((v) => v + 1);
  const gcols = [col("G1", a, "G1"), col("G2", b, "G2")];
  const titles = Array.from({ length: n }, (_, i) => String(i));

  const vo = opts({ rowsAt: "values", error: "sd" });
  const numeric = buildGroupedLines(gcols, vo, paint(vo, ["G1", "G2"]), titles);
  truthy(typesOf(numeric.data).some((t) => t.startsWith("scattergl")), "grouped-lines on numeric rows goes WebGL");
  // The densified parts each hold every point once: the split lines
  // whole, the WebGL points whole, the error carriers thinned on
  // screen with the full arrays in meta for export.
  const glTraces = numeric.data as Trace[];
  const glPoints = glTraces.filter((t) => t.type === "scattergl").reduce((s, t) => s + (t.x as unknown[]).length, 0);
  eq(glPoints, 2 * n, "grouped-lines (numeric) keeps every point on the WebGL layer");
  const glLines = pointsOf(glTraces.filter((t) => t.mode === "lines"));
  eq(glLines, 2 * n, "grouped-lines (numeric) keeps every line point whole");
  const glFull = glTraces
    .filter((t) => t.meta?.denseAux === "errors")
    .reduce((s, t) => s + (t.meta.denseFullErrors?.x?.length ?? 0), 0);
  eq(glFull, 2 * n, "grouped-lines error carriers store every error bar for export");

  const lo = opts({ rowsAt: "order", error: "sd" });
  const labelled = buildGroupedLines(gcols, lo, paint(lo, ["G1", "G2"]), titles);
  truthy(typesOf(labelled.data).every((t) => !t.startsWith("scattergl")), "grouped-lines on category rows stays SVG (WebGL cannot label categories)");
}

// ── Before-after: merged past 1000 subjects, per-subject under it ──────
{
  const subjects = 2000;
  const r = rng(5);
  const before = Array.from({ length: subjects }, () => r() * 100);
  const after = before.map((v) => v + r() * 6 - 3);
  const o = opts();
  const fig = beforeAfter.build([col("Before", before), col("After", after)], o, paint(o, ["Before", "After"]));
  // (The dense layer then splits the merged trace into its line +
  // WebGL points + styled points, so the figure holds a handful of
  // traces, not 2002.)
  truthy((fig.data as Trace[]).length <= 6, "2000 subjects merge into a handful of traces, not 2002");
  const mergedLine = (fig.data as Trace[]).find((t) => t.mode === "lines") as Trace;
  truthy(typesOf(fig.data).some((t) => t.startsWith("scattergl")), "the merged subjects ride the dense layer");
  const allKeys = ((fig.data as Trace[]).flatMap((t) => (Array.isArray(t.customdata) ? t.customdata : [])) as unknown[]).filter(
    (k): k is string => typeof k === "string",
  );
  eq(allKeys.length, 2 * subjects, "merged + styled parts carry all 4000 point keys (separators carry none)");
  eq(new Set(allKeys).size, 2 * subjects, "no point key is duplicated or lost in the merge");
  const nulls = (mergedLine.x as unknown[]).filter((v) => v === null).length;
  eq(nulls, subjects, "one null separator per subject keeps subject lines unjoined");

  // Parity: a handful of subjects keeps the per-subject traces.
  const few = beforeAfter.build(
    [col("Before", before.slice(0, 3)), col("After", after.slice(0, 3))],
    o,
    paint(o, ["Before", "After"]),
  );
  const fewSubjects = (few.data as Trace[]).filter((t) => t.showlegend === false && Array.isArray(t.customdata));
  eq(fewSubjects.length, 3, "3 subjects keep 3 subject traces (bit-identical small graphs)");

  // The grouped reading merges too.
  const r2 = rng(6);
  const rows = 1500;
  const g1 = Array.from({ length: rows }, () => r2() * 100);
  const g2 = g1.map((v) => v + 2);
  const gfig = groupedBeforeAfter.build([col("G1r1", g1, "G1"), col("G2r1", g2, "G2")], o, paint(o, ["G1", "G2"]));
  const gKeys = ((gfig.data as Trace[]).flatMap((t) => (Array.isArray(t.customdata) ? t.customdata : [])) as unknown[]).filter(
    (k): k is string => typeof k === "string",
  );
  eq(gKeys.length, 2 * rows, "grouped before-after keeps every point key past the merge");
}

// ── Observed-vs-fitted overlay rides the dense layer ───────────────────
{
  const n = 6000;
  const x = Array.from({ length: n }, (_, i) => i * 0.01);
  const y = x.map((v) => Math.round(Math.exp(0.1 * v)));
  const columns = [col("X", x), col("Y", y)];
  const outcome = {
    coefficients: [
      { term: "Intercept", estimate: 0 },
      { term: "X", estimate: 0.1 },
    ],
  } as never;
  const o = opts();
  const fig = { data: [] as unknown[], layout: {} as Record<string, unknown> };
  addObservedFitted(fig, columns, outcome, { dependent: "Y" } as never, paint(o, ["Observed vs fitted"]), o);
  truthy(typesOf(fig.data).includes("scattergl/markers"), "observed-fitted points go WebGL past the dense threshold");
  eq(pointsOf(fig.data), n + 2, "observed-fitted keeps every point plus the identity line");
}

// ── Bubble cap stays loud (regression guard for the export law) ───────
{
  const n = 6000;
  const r = rng(9);
  const cols = [
    col("X", Array.from({ length: n }, () => r() * 100)),
    col("Y", Array.from({ length: n }, () => r() * 100)),
    col("Size", Array.from({ length: n }, () => 1 + r() * 9)),
  ];
  const o = opts();
  const fig = bubblePlot.build(cols, o, paint(o, ["Y"]));
  const notes = ((fig.layout as { annotations?: { text: string }[] }).annotations ?? []).map((a) => a.text);
  // Integration (sweep-128 Lane A): the note's actual wording is "Bubble
  // plot point cap: showing 1 in N points (X of 6000 plotted)" — identical
  // on base bc400c17 (bubble-plot.ts untouched by either source branch);
  // the pin's "Large series thinned" text was stale on main already (the
  // stress suite was unwired). Same behavioral claim: cap named + counts.
  truthy(notes.some((t) => t.includes("Bubble plot point cap") && t.includes("3000 of 6000 plotted")), "bubble thinning is named on the figure, with the plotted count");
  eq(pointsOf(fig.data), 3000, "bubble stride-thins 6000 points to every 2nd (3000 drawn, named above)");
}

// ── The vector-export cap: counting, message, WebGL detection ─────────
{
  eq(VECTOR_EXPORT_SHAPE_CAP, 50_000, "the vector export cap is 50k shapes");
  eq(exportShapeCount([{ type: "scatter", mode: "markers", x: [1, 2, 3], y: [1, 2, 3] }]), 3, "points count one each");
  eq(
    exportShapeCount([{ type: "scatter", mode: "lines", x: new Array(200).fill(0), y: new Array(200).fill(0) }]),
    10,
    "a lines-only path weighs 1/20 (one path, not 200 shapes)",
  );
  eq(
    exportShapeCount([
      { type: "scatter", mode: "markers", x: [1, 2], y: [1, 2], error_y: { array: [1, 1, 1] } },
    ]),
    5,
    "error bars count one each on top of their points",
  );
  eq(exportShapeCount([{ type: "heatmap", z: [[1, 2, 3], [4, 5, 6]] }]), 6, "heatmap cells count one each");
  // Sweep 128 #9: a contour grid is paths, not per-cell shapes — a max-bins
  // 256x256 flow contour weighs cells/20, well under the cap that refused it.
  const grid256 = Array.from({ length: 256 }, () => new Array(256).fill(0));
  eq(exportShapeCount([{ type: "contour", z: grid256 }]), 3277, "contour cells weigh 1/20");
  truthy(exportShapeCount([{ type: "contour", z: grid256 }]) < VECTOR_EXPORT_SHAPE_CAP, "256x256 contour exports as vector");
  eq(exportShapeCount([{ type: "heatmap", z: grid256 }]), 65536, "a 256x256 heatmap still counts every cell");
  eq(exportShapeCount([{ type: "bar", x: ["a", "b", "c", "d"], y: [1, 2, 3, 4] }]), 4, "bars count one each");
  const msg = vectorExportTooLarge(500_000, "SVG");
  truthy(msg.includes("500,000") && msg.includes("50,000") && msg.includes("PNG"), "the refusal names the count, the cap and the raster way out");
  eq(hasWebglPoints([{ type: "scattergl", x: [1] }]), true, "WebGL points detected");
  eq(hasWebglPoints([{ type: "scatter", x: [1] }]), false, "plain scatter is not WebGL");
  eq(hasWebglPoints([{ type: "scattergl", x: [] }]), false, "an empty WebGL trace draws nothing");
}

// ── Over-cap raster hybrid: WebGL points, full error bars (sweep 128 #1) ──
{
  type T = {
    type: string;
    mode?: string;
    x: number[];
    y: number[];
    error_y?: { array: number[] };
    meta?: unknown;
    visible?: boolean | string;
  };
  const full = {
    type: "scatter",
    mode: "markers",
    x: [1, 2, 3],
    y: [2, 3, 4],
    marker: { opacity: 0 },
    error_y: { type: "data", array: [0.5, 0.5, 0.5] },
    hoverinfo: "skip",
    showlegend: false,
  };
  const screen: unknown[] = [
    { type: "scattergl", mode: "markers", x: [1, 2, 3], y: [2, 3, 4], marker: { color: "#2563eb" } },
    // The screen carrier: one thinned bar shown, all three stored for export.
    {
      type: "scatter",
      mode: "markers",
      x: [1],
      y: [2],
      marker: { opacity: 0 },
      error_y: { type: "data", array: [0.5] },
      visible: "legendonly",
      meta: { denseAux: "errors", denseFullErrors: full },
    },
    { type: "scatter", mode: "lines", x: [1, 2, 3], y: [2, 3, 4], meta: { denseAux: "line" } },
    // A bar caps twin restores whole and stays a bar.
    {
      type: "bar",
      x: [1],
      y: [2],
      error_y: { type: "data", array: [0] },
      meta: {
        denseAux: "caps",
        denseFullErrors: { type: "bar", x: [1, 2, 3], y: [2, 3, 4], error_y: { type: "data", array: [0, 0, 0] } },
      },
    },
  ];
  const raster = rasterTraces(screen) as T[];
  eq(raster[0].type, "scattergl", "points stay WebGL in the over-cap raster export");
  eq(raster[0].x.length, 3, "every point is drawn");
  eq(raster[1].type, "scattergl", "the restored error carrier is WebGL, not SVG shapes");
  eq(raster[1].error_y!.array.length, 3, "every error bar is drawn, not the thinned subset");
  eq(raster[1].meta, undefined, "screen bookkeeping does not ride into the file");
  eq(raster[1].visible, "legendonly", "a legend-hidden series stays hidden in the export");
  eq(raster[2].type, "scatter", "the dense line stays one SVG path");
  eq(raster[2].meta, undefined, "the line's denseAux tag is stripped");
  eq(raster[3].type, "bar", "a bar caps twin stays a bar");
  eq(raster[3].x.length, 3, "every cap is restored");
}

// ── Axis-break exports stay correct on dense figures (guard) ───────────
{
  const n = 6000;
  const r = rng(7);
  const xs = Array.from({ length: n }, (_, i) => i);
  const y1 = xs.map(() => 50 + r() * 10);
  const y2 = xs.map((v) => v + 1);
  const cols = [col("X", xs), col("Y_1", y1, "Y"), col("Y_2", y2, "Y")];
  const o = opts({
    xyReplicates: "mean",
    error: "sd",
    yBreak: { segments: 2, style: "|", gapPercent: 5, ranges: [{ min: 40, max: 55 }, { min: 55, max: 70 }] },
  });
  const fig = xyScatter.build(cols, o, paint(o, ["Y"]));
  const applied = applyAxisBreaks(fig, o);
  eq(applied.y, true, "the Y break draws");
  const exported = vectorTraces(fig.data) as Trace[];
  const carrier = exported.find((t) => t.error_y) as Trace;
  const ys = (carrier.y as number[]).filter((v) => Number.isFinite(v));
  truthy(Math.max(...ys) <= 1 && Math.min(...ys) >= 0, "exported error carrier is in display coordinates, not data");
}

// ── Per-draw passes: identical answers, numeric arrays shared ──────────
{
  const fig: { data: unknown[]; layout: object } = {
    data: [
      {
        type: "scatter",
        mode: "markers",
        name: "GFP^hi",
        x: [1, 2, 3],
        y: [4, 5, 6],
        z: [7, 8, 9],
        customdata: ["Y:0", "Y:1", "Y:2"],
        marker: { color: "#ff0000", size: 7, symbol: "circle", line: { color: "#111111", width: 1 } },
      },
    ],
    layout: { title: { text: "H_2O" } },
  };
  const formatted = formatFigureLabels(fig);
  const ft = formatted.data[0] as Trace;
  const ot = fig.data[0] as Trace;
  eq(ft.x as unknown, ot.x as unknown, "numeric trace arrays pass through by reference (no per-draw rebuild)");
  eq(ft.z as unknown, ot.z as unknown, "numeric z arrays pass through by reference");
  eq(ft.name, "GFP<sup>hi</sup>", "label text still formats");
  eq((formatted.layout as { title: { text: string } }).title.text, "H<sub>2</sub>O", "layout label text still formats");

  // Selection helpers answer the same with the only-filter.
  eq(drawnStyle(fig.data, "Y:1")?.color, "#ff0000", "drawnStyle reads the one point");
  eq(drawnStyle(fig.data, "Y:9"), undefined, "drawnStyle of an undrawn key is undefined");
  const ring = selectionRing(fig.data, new Set(["Y:2"]), "#00f") as Trace;
  deepStrictEqual(ring.x, [3], "the selection ring holds only the selected point");
  checks++;
  eq(pointLabels(fig.data, undefined, [], 13).length, 0, "no labelled points → no labels");
  const labels = pointLabels(fig.data, { "Y:0": { label: true } }, ["RowA"], 13);
  eq(labels.length, 1, "one labelled point → one label");
  // Without geometry the flip ranges span ALL drawn points, not just
  // the labelled subset (G-F4): the rightmost point's long label flips.
  const edge = pointLabels(fig.data, { "Y:2": { label: true } }, ["a", "b", "A very long row title here"], 13);
  truthy(edge[0].ax < 0, "right-edge label flips left against the full drawn extent");
}

// ── Flow dot plots say when their dots are capped ──────────────────────
{
  loadFixtureSample();
  const dot = buildFlowDotPlot({ sampleId: FLOW_FIXTURE_SAMPLE_ID, xParam: "CD4", yParam: "CD8" });
  const notes = ((dot.layout as { annotations?: { text: string }[] }).annotations ?? []).map((a) => a.text);
  truthy(
    notes.some((t) => t.includes("Dots capped") && t.includes("of 20000")),
    "the flow dot plot names its capped dots on the figure",
  );
  const pseudo = buildFlowPseudocolorPlot({ sampleId: FLOW_FIXTURE_SAMPLE_ID, xParam: "CD4", yParam: "CD8" });
  const pnotes = ((pseudo.layout as { annotations?: { text: string }[] }).annotations ?? []).map((a) => a.text);
  truthy(pnotes.some((t) => t.includes("Dots capped")), "the flow pseudocolor plot names its capped dots");
}

console.log(`graphs-ceiling: ${checks} checks passed`);
