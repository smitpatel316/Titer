/// <reference types="node" />
// Round 12 Lane C pins (graphs/export/render cluster): CodeRabbit Mediums
// #58/#70/#71/#72/#73/#75 from the PR #216 backlog, re-verified against
// current main before fixing. Standalone:
//   node --import tsx tests/plane12/c.ts
// Exit 1 while any check fails (base pins FAIL, head pins PASS).
import { readFileSync } from "node:fs";
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { DEFAULT_GRAPH_OPTIONS, type GraphOptions } from "../../src/store/types";
import { readTable } from "../../src/lib/dataset";
import type { GraphFigure } from "../../src/views/graphs/index";
import { bubblePlot } from "../../src/views/graphs/bubble-plot";
import { densify } from "../../src/views/graphs/dense-points";
import { applyAxisBreaks } from "../../src/views/graphs/axis-breaks";
import { withInset } from "../../src/views/graphs/graph-inset";
import { addObservedFittedLogistic, fittedProbabilities } from "../../src/views/graphs/observed-fitted";
import { xyBox } from "../../src/views/graphs/xy-box";
import { xyScatter } from "../../src/views/graphs/xy-scatter";
import { smoothCurve } from "../../src/views/graphs/smooth-curve";
import { logisticCurveGraph } from "../../src/views/graphs/logistic-curve";
import { powStacked } from "../../src/views/graphs/pow-stacked";
import { waterfall } from "../../src/views/graphs/waterfall";
import { atRiskLogTicks } from "../../src/views/graphs/survival";
import { heatmapTraceOptions } from "../../src/views/graphs/heatmap";
import { addSilhouettePlot } from "../../src/views/graphs/choosing-k";
import { applyAxisFrame } from "../../src/views/graphs/axis-frame";
import { graphInspectorGroups } from "../../src/views/graphs/graph-inspector";
import { grandStatValues, graphSeriesDataset, choosableSets } from "../../src/views/graphs/index";
import {
  applyAdditionalTicks,
  applyAxisLabelExtras,
  applyAxisVisibility,
  applyMinorTicks,
  computedMinorTickvals,
  paintOf,
  pointsOverAxes,
  rasterTraces,
  vectorTraces,
} from "../../src/views/graphs/plot-helpers";
import { moveGuide } from "../../src/lib/layout-objects";

let pass = 0;
let fail = 0;
const check = (name: string, fn: () => void) => {
  try {
    fn();
    pass++;
    console.log(`ok - ${name}`);
  } catch (err) {
    fail++;
    console.log(`FAIL - ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
};
const opts = (patch: Partial<GraphOptions> = {}): GraphOptions => ({ ...DEFAULT_GRAPH_OPTIONS, ...patch });
const src = (rel: string) => readFileSync(new URL(`../../src/${rel}`, import.meta.url), "utf8");
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- pins poke at untyped figure traces
type Trace = Record<string, any>;

// ── Med#58 (PR142 r4937422125): categorical source columns to both
//    addObservedFittedLogistic callers ──────────────────────────────────

// Column[] the way readTable hands them over for an MV table (a numeric
// dependent by `byRow`, a text predictor by `cells`); fittedProbabilities
// reads only name/byRow/cells.
const mvColumns = [
  { name: "Y", byRow: [1, 0, 1, 0], cells: ["1", "0", "1", "0"] },
  { name: "Group", byRow: [null, null, null, null], cells: ["A", "B", "B", "A"] },
] as never;

check("Med58 control: fittedProbabilities resolves a dummy term from full source columns", () => {
  const outcome = {
    coefficients: [
      { term: "Intercept", estimate: 0 },
      { term: "Group[B]", estimate: 1 },
    ],
  } as never;
  const params = { dependent: "Y", predictors: ["Group"] } as never;
  const pts = fittedProbabilities(mvColumns, outcome, params);
  ok(pts && pts.length === 4, `expected 4 points from full columns, got ${pts?.length}`);
});

check("Med58 control: numeric-only columns cannot resolve the dummy term (the bug input)", () => {
  const numericOnly = (mvColumns as { name: string }[]).filter((c) => c.name === "Y") as never;
  const outcome = {
    coefficients: [
      { term: "Intercept", estimate: 0 },
      { term: "Group[B]", estimate: 1 },
    ],
  } as never;
  const params = { dependent: "Y", predictors: ["Group"] } as never;
  strictEqual(fittedProbabilities(numericOnly, outcome, params), null);
});

check("Med58: graph-figure caller passes the primary dataset's full source columns", () => {
  const s = src("views/graphs/graph-figure.ts");
  ok(
    /addObservedFittedLogistic\(fig, dataset\.columns/.test(s),
    "graph-figure must pass dataset.columns (incl. categorical) to addObservedFittedLogistic",
  );
});

check("Med58: graph-view caller passes the primary dataset's full source columns", () => {
  const s = src("views/graphs/graph-view.tsx");
  ok(
    /const sourceColumns = curDataset \? curDataset\.columns : curColumns/.test(s) &&
      /addObservedFittedLogistic\(fig, sourceColumns/.test(s),
    "graph-view must pass curDataset.columns (incl. categorical) to addObservedFittedLogistic",
  );
});

// ── Med#70 (PR153 r4938033219): one color mapping screen vs export ─────

check("Med70: a retained bubble keeps its palette color under stride thinning", () => {
  const rows: string[][] = [];
  for (let i = 0; i <= 5000; i++) rows.push([String(i), String(i), "1", i === 0 ? "A" : i === 1 ? "B" : "C"]);
  const ds = readTable({ columns: ["X", "Y", "Size", "Color"], rows });
  const options = opts({ bubbleColorVariable: "Color", bubbleSizeVariable: "Size" });
  const fig = bubblePlot.build(ds.columns, options, paintOf(options, 1));
  strictEqual(fig.data.length, 1);
  const screen = fig.data[0] as Trace;
  const full = screen.meta?.denseFullPoints as Trace | undefined;
  ok(full, "capped bubble must carry its full export twin");
  // Row 2 (C) is screen index 1 at stride 2, export index 2. Its color
  // must be the same string in both traces. Keys are `<series>#<row>`.
  const keyIdx = (keys: string[]) => keys.findIndex((k) => k.endsWith("#2"));
  const screenIdx = keyIdx(screen.customdata as string[]);
  const fullIdx = keyIdx(full!.customdata as string[]);
  ok(screenIdx >= 0 && fullIdx >= 0, "row 2 present in both traces");
  strictEqual(
    (screen.marker.color as string[])[screenIdx],
    (full!.marker.color as string[])[fullIdx],
    "row 2 (C) color differs screen vs export",
  );
});

// ── Med#71 (PR153 r4938033224): exported full traces honor axis breaks ──

check("Med71: vector-exported full trace is remapped onto the broken [0,1] axis", () => {
  const options = opts({
    screenPointCap: 3,
    xScale: "linear",
    xBreak: {
      segments: 2,
      style: "|",
      gapPercent: 5,
      ranges: [
        { min: 0, max: 40 },
        { min: 60, max: 100 },
      ],
    },
  });
  const fig = {
    data: [
      {
        type: "scatter",
        mode: "markers",
        name: "A",
        x: [0, 20, 40, 60, 80, 100],
        y: [1, 2, 3, 4, 5, 6],
        marker: { color: "#2563eb" },
        error_x: { type: "data", array: [1, 1, 1, 1, 1, 1] },
      },
    ],
    layout: { xaxis: {}, yaxis: {} },
  } as unknown as GraphFigure;
  densify(fig, options);
  applyAxisBreaks(fig, options);
  const exported = vectorTraces(fig.data) as Trace[];
  strictEqual(exported.length, 1, "the decimated trace restores once");
  const xs = exported[0].x as (number | null)[];
  strictEqual(xs.length, 6, "every point restored");
  for (const x of xs) ok(x === null || (x >= 0 && x <= 1), `exported x ${x} outside the normalized axis`);
  ok(typeof xs[1] === "number" && (xs[1] as number) < 0.5, `data 20 must map into segment 1, got ${xs[1]}`);
  const errs = exported[0].error_x.array as number[];
  ok(errs[1] > 0 && errs[1] < 1, `exported error bar must be display-scaled, got ${errs[1]}`);
});

// ── Med#72 (PR153 r4938033243): raster exports use full points ──────────

check("Med72: over-cap raster traces restore every capped point", () => {
  const n = 6001;
  const fig = {
    data: [
      {
        type: "scatter",
        mode: "markers",
        name: "A",
        x: Array.from({ length: n }, (_, i) => i),
        y: Array.from({ length: n }, (_, i) => i),
        marker: { color: "#2563eb" },
      },
    ],
    layout: { xaxis: {}, yaxis: {} },
  } as unknown as GraphFigure;
  densify(fig, opts({ screenPointCap: 3000 }));
  const raster = rasterTraces(fig.data) as Trace[];
  const markerTrace = raster.find((t) => typeof t.mode === "string" && t.mode.includes("markers"));
  ok(markerTrace, "raster export must carry a markers trace");
  strictEqual((markerTrace!.x as unknown[]).length, n, "raster export holds every point, not the thinned subset");
});

// ── Med#73 (PR153 r4938033282): window-filtered full trace for inset ────

check("Med73: inset copy holds the in-window point the screen cap thinned out", () => {
  const options = opts({
    screenPointCap: 3,
    inset: { xMin: 0.5, xMax: 1.5, yMin: 0.5, yMax: 1.5, xDomain: [0.55, 0.95], yDomain: [0.55, 0.95] },
  });
  const fig = {
    data: [
      {
        type: "scatter",
        mode: "markers",
        name: "A",
        x: [0, 1, 2, 3, 4, 5],
        y: [0, 1, 2, 3, 4, 5],
        marker: { color: "#2563eb" },
      },
    ],
    layout: { xaxis: {}, yaxis: {} },
  } as unknown as GraphFigure;
  densify(fig, options);
  withInset(fig, options);
  const insetTrace = (fig.data as Trace[]).find((t) => t.xaxis === "x2");
  ok(insetTrace, "inset copy must exist");
  deepStrictEqual(insetTrace!.x, [1], "inset holds exactly the in-window full point (index 1)");
});

// ── Med#75 (PR154 r4938168604): guide drag as one undo step ─────────────

check("Med75: guide drag dispatches to the store once on release, never per move", () => {
  const s = src("components/drawing-objects.tsx");
  const start = s.indexOf("const startGuideDrag");
  ok(start >= 0, "startGuideDrag found");
  const body = s.slice(start, s.indexOf("\n  // Keyboard move/copy/paste", start));
  const onMove = body.slice(body.indexOf("const onMove"), body.indexOf("const onUp"));
  const onUp = body.slice(body.indexOf("const onUp"));
  ok(onMove.length > 0 && !onMove.includes("setDrawingGuides"), "pointermove must not dispatch guide updates");
  ok(onUp.includes("setDrawingGuides"), "pointerup must commit the guide drag once");
});

// ── Round-12 Lows (behavioral where the unit is callable) ──────────────

const fakeCol = (name: string, byRow: (number | null)[], extra: Record<string, unknown> = {}) =>
  ({
    name,
    byRow,
    values: byRow.filter((v): v is number => v != null),
    rows: byRow.flatMap((v, i) => (v != null ? [i] : [])),
    cells: byRow.map((v) => (v == null ? "" : String(v))),
    ...extra,
  }) as never;

check("Low309: XY box width survives >125k distinct X values (no spread into Math.min)", () => {
  const n = 130000;
  const xs = Array.from({ length: n }, (_, i) => i);
  const ys = Array.from({ length: n }, (_, i) => i % 7);
  const options = opts();
  const fig = xyBox.build([fakeCol("X", xs), fakeCol("Y", ys)], options, paintOf(options, 1));
  ok(fig.data.length > 0, "box figure draws");
  let sawWidth = false;
  for (const t of fig.data as Trace[]) {
    const w = t.width;
    if (typeof w === "number") {
      sawWidth = true;
      ok(Number.isFinite(w) && w > 0, `finite positive box width, got ${w}`);
    }
  }
  ok(sawWidth, "a box width was computed");
});

check("Low316: XY area band trace shares the area's legend group", () => {
  const s = src("views/graphs/xy-area.ts");
  ok(/legendgroup: set\.name/.test(s) && /\.\.\.\(band \? \{ legendgroup: set\.name \} : \{\}\)/.test(s), "area trace carries legendgroup in band mode");
});

check("Low281: titled trailing XY waterfall row counts as a missing step", () => {
  const cols = [fakeCol("X", [1, 2, null]), fakeCol("Y", [10, 5, null])] as never[];
  const options = opts();
  const fig = waterfall.build(cols, options, paintOf(options, 1), ["", "", "Final"], undefined, "xy");
  const notes = (((fig.layout as Trace).annotations as Trace[] | undefined) ?? []).map((a) => String(a.text)).join("\n");
  ok(/1 step with no value was skipped/.test(notes), `titled trailing row noted as skipped: ${notes}`);
});

check("Low304/336: at-risk log ticks stay exact at the binary/e boundaries", () => {
  const log2 = atRiskLogTicks(2 ** -18, 2 ** -18, "log2");
  ok(log2.includes(2 ** -18), `2^-18 kept exact, got ${log2}`);
  const ln = atRiskLogTicks(Math.E, Math.E, "ln");
  ok(ln.includes(Math.E), `e kept exact, got ${ln}`);
});

check("Low253/254: pow-stacked note follows the plotted values, stack wording", () => {
  const cols = [fakeCol("A", [5, -5])] as never[];
  const percent = opts({ stackAs: "percent" });
  const fig1 = powStacked.build(cols, percent, paintOf(percent, 1));
  const notes1 = ((fig1.layout as Trace).annotations as Trace[]).map((a) => String(a.text)).join("\n");
  ok(notes1.includes("totals 0"), `zero-total named undefined: ${notes1}`);
  ok(!/stack downward/.test(notes1), `undrawn parts not called downward: ${notes1}`);
  const values = opts();
  const fig2 = powStacked.build(cols, values, paintOf(values, 1));
  const notes2 = ((fig2.layout as Trace).annotations as Trace[]).map((a) => String(a.text)).join("\n");
  ok(/stack downward/.test(notes2), `negative part named: ${notes2}`);
  ok(!/below the axis/.test(notes2), "stack mode does not claim below-axis: " + notes2);
});

check("Low310: spaghetti points carry their X error bars", () => {
  const cols = [fakeCol("X", [1, 2, 3]), fakeCol("Y", [2, 3, 4]), fakeCol("X error", [0.5, 0.25, 1])] as never[];
  const options = opts({ xyStyle: "spaghetti", xError: true });
  const fig = xyScatter.build(cols, options, paintOf(options, 1));
  const markers = (fig.data as Trace[]).find((t) => t.mode === "markers" && !t.showlegend);
  ok(markers, "spaghetti markers trace exists");
  ok(Array.isArray(markers!.error_x?.array), "markers carry error_x");
  strictEqual((markers!.error_x.array as number[]).length, 3);
});

check("Low317: fitted-curve wrappers ignore a series draw-mode override", () => {
  const cols = [fakeCol("X", [0, 1, 2, 3]), fakeCol("Y", [0, 0.2, 0.8, 1])] as never[];
  const options = opts({ series: { Y: { xyStyle: "line" } } as never });
  for (const [name, mod] of [["smooth", smoothCurve], ["logistic", logisticCurveGraph]] as const) {
    const fig = mod.build(cols, options, paintOf(options, 1));
    const modes = (fig.data as Trace[]).map((t) => String(t.mode ?? ""));
    ok(!modes.some((m) => m === "lines"), `${name} wrapper draws no lines-only trace, modes=${modes.join("/")}`);
  }
});

check("Low318: capability predicates read series draw modes", () => {
  const lineSeries = opts({ xyStyle: "points", series: { A: { xyStyle: "line" } } as never });
  strictEqual(xyScatter.lines?.(lineSeries), true);
  const pointSeries = opts({ xyStyle: "line", series: { A: { xyStyle: "points" } } as never });
  strictEqual(xyScatter.points?.(pointSeries), true);
  strictEqual(xyScatter.lines?.(opts({ xyStyle: "points" })), false);
  strictEqual(xyScatter.points?.(opts({ xyStyle: "line" })), false);
});

check("Low311: the screen cap is a total budget across traces", () => {
  const trace = (name: string) => ({
    type: "scatter",
    mode: "markers",
    name,
    x: [0, 1],
    y: [0, 1],
    marker: { color: "#2563eb" },
  });
  const fig = { data: [trace("A"), trace("B"), trace("C"), trace("D")], layout: { xaxis: {}, yaxis: {} } } as unknown as GraphFigure;
  densify(fig, opts({ screenPointCap: 3 }));
  const shown = (fig.data as Trace[]).reduce((acc, t) => acc + ((t.x as unknown[])?.length ?? 0), 0);
  strictEqual(shown, 3, "four 2-point series under a cap of 3 show 3 markers");
});

check("Low312 control: ineligible traces do not consume the cap total", () => {
  const fig = {
    data: [
      { type: "scatter", mode: "markers", name: "A", x: [0, 1], y: [0, 1], marker: { color: "#2563eb" } },
      {
        type: "scatter",
        mode: "markers+text",
        name: "labels",
        x: Array.from({ length: 10000 }, (_, i) => i),
        y: Array.from({ length: 10000 }, (_, i) => i),
        text: Array.from({ length: 10000 }, () => "x"),
        marker: { color: "#2563eb" },
      },
    ],
    layout: { xaxis: {}, yaxis: {} },
  } as unknown as GraphFigure;
  densify(fig, opts({ screenPointCap: 3 }));
  const notes = ((fig.layout as Trace).annotations as Trace[] | undefined) ?? [];
  ok(!notes.some((a) => /not drawn|1 in|thinned/i.test(String(a.text))), "no thinning note: ineligible trace keeps the total at 2");
  strictEqual(((fig.data as Trace[])[0].x as unknown[]).length, 2, "eligible trace untouched");
});

check("Low314: bubble plot honors the user's screen point cap", () => {
  const rows: string[][] = [];
  for (let i = 0; i < 6001; i++) rows.push([String(i), String(i), "1", "A"]);
  const ds = readTable({ columns: ["X", "Y", "Size", "Color"], rows });
  const options = opts({ bubbleColorVariable: "Color", bubbleSizeVariable: "Size", screenPointCap: 250 });
  const fig = bubblePlot.build(ds.columns, options, paintOf(options, 1));
  const screen = fig.data[0] as Trace;
  ok((screen.x as unknown[]).length <= 250, `screen bubble markers capped, got ${(screen.x as unknown[]).length}`);
});

check("Low84: inset copy keeps the connectgaps break between retained runs", () => {
  const options = opts({
    inset: { xMin: -1, xMax: 10, yMin: -1, yMax: 10, xDomain: [0.55, 0.95], yDomain: [0.55, 0.95] },
  });
  const fig = {
    data: [
      {
        type: "scatter",
        mode: "lines",
        name: "A",
        x: [0, 1, null, 3, 4],
        y: [0, 1, null, 3, 4],
        connectgaps: false,
      },
    ],
    layout: { xaxis: {}, yaxis: {} },
  } as unknown as GraphFigure;
  withInset(fig, options);
  const copy = (fig.data as Trace[]).find((t) => t.xaxis === "x2");
  ok(copy, "inset copy exists");
  const xs = copy!.x as (number | null)[];
  ok(xs.includes(null), `separator null present in ${JSON.stringify(xs)}`);
  ok(xs.indexOf(null) > xs.indexOf(1) && xs.indexOf(null) < xs.indexOf(3), "separator sits between the runs");
});

check("Low85: inset copy filters per-point textposition with the coordinates", () => {
  const options = opts({
    inset: { xMin: 0.5, xMax: 1.5, yMin: 0.5, yMax: 1.5, xDomain: [0.55, 0.95], yDomain: [0.55, 0.95] },
  });
  const fig = {
    data: [
      {
        type: "scatter",
        mode: "markers+text",
        name: "A",
        x: [0, 1, 2],
        y: [0, 1, 2],
        text: ["a", "b", "c"],
        textposition: ["top left", "bottom right", "middle center"],
      },
    ],
    layout: { xaxis: {}, yaxis: {} },
  } as unknown as GraphFigure;
  withInset(fig, options);
  const copy = (fig.data as Trace[]).find((t) => t.xaxis === "x2");
  ok(copy, "inset copy exists");
  deepStrictEqual(copy!.textposition, ["bottom right"], "only the retained point's position rides along");
});

check("Low315: pointsOverAxes masks the stored full trace too", () => {
  const options = opts({ screenPointCap: 3 });
  const fig = {
    data: [
      {
        type: "scatter",
        mode: "markers",
        name: "A",
        x: [0, 1, 2, 3, 4, 5],
        y: [0, 1, 2, 3, 4, 5],
        marker: { color: "#2563eb" },
      },
    ],
    layout: { xaxis: {}, yaxis: { range: [0.5, 10] } },
  } as unknown as GraphFigure;
  densify(fig, options);
  pointsOverAxes(fig);
  const exported = vectorTraces(fig.data) as Trace[];
  const ys = exported[0].y as (number | null)[];
  strictEqual(ys.length, 6, "full trace restored");
  strictEqual(ys[0], null, "the hidden y=0 point stays hidden in the restore");
  strictEqual(ys[1], 1);
});

check("Low222: additional ticks dedupe at relative tolerance on a tiny axis", () => {
  const fig = {
    data: [],
    layout: {
      xaxis: { type: "log", tickmode: "array", tickvals: [1e-12, 1e-11, 1e-10, 1e-9], ticktext: ["1e-12", "1e-11", "1e-10", "1e-9"] },
      yaxis: {},
    },
  } as unknown as GraphFigure;
  applyAdditionalTicks(fig, opts({ xTicks: [5e-12] }));
  const vals = ((fig.layout as Trace).xaxis.tickvals as number[]);
  ok(vals.some((v) => Math.abs(v - 5e-12) < 1e-24), `5e-12 admitted as its own tick: ${vals}`);
});

check("Low296: log subdivisions survive a hand-added major inside a power interval", () => {
  const minors = computedMinorTickvals({ type: "log", tickvals: [1, 2, 2.5, 4, 8] });
  ok(minors.includes(3), `the 2×1.5 minor is subdivided across 2.5: ${minors}`);
});

check("Low298: step-only linear axis still subdivides its majors", () => {
  const minors = computedMinorTickvals({ type: "linear", dtick: 10, tick0: 0 });
  ok(minors.length > 0 && minors.includes(2), `minors from dtick alone: ${minors.slice(0, 8)}`);
});

check("Low297: a break on a log scale does not suppress additional ticks", () => {
  const fig = {
    data: [],
    layout: { xaxis: { type: "log", tickmode: "array", tickvals: [1, 10, 100], ticktext: ["1", "10", "100"] }, yaxis: {} },
  } as unknown as GraphFigure;
  applyAdditionalTicks(
    fig,
    opts({ xScale: "log10", xBreak: { ranges: [{ min: 0, max: 5 }], style: "|", segments: 1, gapPercent: 5 } as never, xTicks: [20] }),
  );
  const vals = ((fig.layout as Trace).xaxis.tickvals as number[]);
  ok(vals.includes(20), `hand tick admitted despite the inert break: ${vals}`);
});

check("Low216/293: hidden axis keeps minor marks off through the tick passes", () => {
  const fig = {
    data: [],
    layout: { xaxis: { type: "linear" }, yaxis: {} },
  } as unknown as GraphFigure;
  const options = opts({ xHidden: true, xTicks: [1, 2], xMinorTicks: [0.5, 1.5] });
  applyAxisVisibility(fig, options);
  applyAdditionalTicks(fig, options);
  applyMinorTicks(fig, options);
  const minor = (fig.layout as Trace).xaxis.minor as Trace;
  strictEqual(minor.ticks, "", "minor ticks stay suppressed on the hidden axis");
});

check("Low221/299/285/287: semantic category axes are guarded as categories", () => {
  const catAxis = () => ({ tickmode: "array", tickvals: [0, 1, 2], ticktext: ["A", "B", "C"] });
  const fig = { data: [], layout: { xaxis: catAxis(), yaxis: {} } } as unknown as GraphFigure;
  applyAdditionalTicks(fig, opts({ xTicks: [0.5] }));
  deepStrictEqual((fig.layout as Trace).xaxis.tickvals, [0, 1, 2], "no numeric tick between category labels");
  applyAxisLabelExtras(fig, opts({ xTickSuffix: " units", xTickAngle: 30 }));
  deepStrictEqual((fig.layout as Trace).xaxis.ticktext, ["A", "B", "C"], "no suffix wrapped onto category labels");
  strictEqual((fig.layout as Trace).xaxis.tickangle, 30, "rotation still applies");
  // Frame: category thinning applies, numeric custom ticks survive.
  const fig2 = {
    data: [],
    layout: { xaxis: catAxis(), yaxis: { tickmode: "array", tickvals: [1, 2, 3], ticktext: ["1", "2", "3"] } },
  } as unknown as GraphFigure;
  applyAxisFrame(fig2, opts({ catTickSkip: 2 }));
  strictEqual(((fig2.layout as Trace).xaxis.tickvals as unknown[]).length, 2, "category labels thinned");
  deepStrictEqual((fig2.layout as Trace).yaxis.tickvals, [1, 2, 3], "hand-listed numeric ticks untouched");
  // Origins: no origin line on the category axis, one on the numeric.
  const fig3 = {
    data: [],
    layout: { xaxis: catAxis(), yaxis: { type: "linear" } },
  } as unknown as GraphFigure;
  applyAxisFrame(fig3, opts({ xOrigin: 0.5, yOrigin: 0 }));
  const shapes = ((fig3.layout as Trace).shapes as Trace[]) ?? [];
  ok(!shapes.some((s) => s.xref === "x"), `no X origin on the category axis: ${JSON.stringify(shapes)}`);
  ok(shapes.some((s) => s.yref === "y"), "Y origin drawn on the numeric axis");
});

check("Low284: row-title labels skip a date axis", () => {
  const fig = {
    data: [],
    layout: { xaxis: { type: "linear", range: [0, 2] }, yaxis: {} },
  } as unknown as GraphFigure;
  const ctx = { rowTitles: ["r0", "r1", "r2"], rowXs: [0, 1, 2], dateX: true };
  applyAxisFrame(fig, opts({ xRowTitleLabels: true }), ctx as never);
  const ax = (fig.layout as Trace).xaxis as Trace;
  ok(ax.tickmode !== "array", "date tick labels stand (no row-title tickmode)");
});

check("Low217: a lone heatmap limit resolves its pair from the data range", () => {
  deepStrictEqual(heatmapTraceOptions({ heatmapZMin: 5 } as never, { min: 0, max: 10 }), { zmin: 5, zmax: 10 });
  deepStrictEqual(heatmapTraceOptions({ heatmapZMax: 5 } as never, { min: 0, max: 10 }), { zmin: 0, zmax: 5 });
  deepStrictEqual(heatmapTraceOptions(opts(), { min: 0, max: 10 }), {}, "both blank stays automatic");
  deepStrictEqual(heatmapTraceOptions({ heatmapZMin: 5 } as never), {}, "unresolvable lone limit drops to automatic");
});

check("Low264: a selected categorical dummy beats a same-named numeric column", () => {
  const cols = [
    { name: "Y", byRow: [1, 0, 1, 0], cells: ["1", "0", "1", "0"] },
    { name: "Group", byRow: [0, 1, 1, 0], cells: ["0", "1", "1", "0"] },
    { name: "Group[1]", byRow: [9, 9, 9, 9], cells: ["9", "9", "9", "9"] },
  ] as never;
  const outcome = {
    coefficients: [
      { term: "Intercept", estimate: 0 },
      { term: "Group[1]", estimate: 2 },
    ],
  } as never;
  const params = { dependent: "Y", predictors: ["Group"] } as never;
  const pts = fittedProbabilities(cols, outcome, params);
  ok(pts && pts.length === 4, "points resolve");
  // fitted = sigmoid(2 * dummy(Group=="1")): rows 1,2 sit above rows 0,3.
  ok(pts![1].fitted > pts![0].fitted && pts![2].fitted > pts![3].fitted, `dummy coding used, fitted=${pts!.map((p) => p.fitted)}`);
  ok(pts![1].fitted < 0.999, "the 9-valued shadow column was not used");
});

check("Low265: logistic overlay retitles the count defaults, preserves custom titles", () => {
  const cols = mvColumns;
  const outcome = {
    coefficients: [
      { term: "Intercept", estimate: 0 },
      { term: "Group[B]", estimate: 1 },
    ],
  } as never;
  const params = { dependent: "Y", predictors: ["Group"] } as never;
  const mkFig = (xt: string, yt: string) =>
    ({
      data: [],
      layout: { xaxis: { title: { text: xt } }, yaxis: { title: { text: yt } } },
    }) as unknown as GraphFigure;
  const fig = mkFig("Observed count", "Fitted count");
  addObservedFittedLogistic(fig, cols, outcome, params, paintOf(opts(), 1), opts());
  strictEqual(((fig.layout as Trace).xaxis.title as Trace).text, "Observed");
  strictEqual(((fig.layout as Trace).yaxis.title as Trace).text, "Fitted probability");
  const custom = mkFig("My X", "");
  addObservedFittedLogistic(custom, cols, outcome, params, paintOf(opts(), 1), opts());
  strictEqual(((custom.layout as Trace).xaxis.title as Trace).text, "My X", "custom title preserved");
  strictEqual(((custom.layout as Trace).yaxis.title as Trace).text, "", "hidden title preserved");
});

check("Low262: graph-figure reports a linked logistic error, not the missing fallback", () => {
  const s = src("views/graphs/graph-figure.ts");
  const at = s.indexOf('record("observed-fitted", "error", multiLogisticResolved.error)');
  ok(at > 0, "logistic error recorded");
  ok(s.indexOf('unlinked("observed-fitted")', at) > at, "fallback follows the error branch");
});

check("Low305/306: grand statistics pool the plotted value columns only", () => {
  const bubble = grandStatValues("bubble-plot", [fakeCol("X", [100]), fakeCol("Y", [2, 4]), fakeCol("Size", [9]), fakeCol("Color", [7])] as never[], opts());
  deepStrictEqual([...bubble].sort(), [2, 4], "bubble pools Y only");
  const waterfall = grandStatValues("waterfall", [fakeCol("Change", [3, 5])] as never[], opts());
  deepStrictEqual([...waterfall].sort(), [3, 5], "column waterfall pools its only column");
  const xy = grandStatValues("xy-scatter", [fakeCol("X", [100]), fakeCol("Y", [1, 3])] as never[], opts());
  deepStrictEqual([...xy].sort(), [1, 3], "XY scatter pools Y columns");
});

check("Low184 control: waterfall series name follows the shown set", () => {
  const s = src("views/graphs/index.ts");
  ok(/waterfallDrawn\(dataset\.columns, options, tableType\)\.name/.test(s), "named from the drawn (shown-set) column");
});

check("Low251/252: label-only sets are not MV/heatmap series", () => {
  const labelCol = { name: "IDnum", byRow: [1, 2], values: [1, 2], rows: [0, 1], cells: ["1", "2"], variableType: "label" };
  const yCol = { name: "Y", byRow: [1, 2], values: [1, 2], rows: [0, 1], cells: ["1", "2"] };
  const ds = {
    columns: [labelCol, yCol],
    sets: [
      { name: "IDnum", columns: [labelCol] },
      { name: "Y", columns: [yCol] },
    ],
    titles: undefined,
    numeric: [yCol],
  } as never;
  const series = graphSeriesDataset("mv-bar-chart", ds, "multiple", opts());
  ok(!series.includes("IDnum"), `label set excluded from MV series: ${series}`);
  ok(series.includes("Y"), "value series kept");
  const offered = choosableSets("heatmap", ds, "multiple");
  ok(!offered.includes("IDnum") && offered.includes("Y"), `label set not choosable for heatmap: ${offered}`);
});

check("Low294: silhouette reversal lands on the overlay's range", () => {
  const result = {
    choosingK: [
      { k: 2, avgSilhouette: 0.5, gap: 0, gapSe: 0 },
      { k: 3, avgSilhouette: 0.4, gap: 0, gapSe: 0 },
    ],
    stats: [],
  } as never;
  const fig = { data: [], layout: { yaxis: { type: "linear" } } } as never;
  addSilhouettePlot(fig, result, paintOf(opts(), 1), opts({ yReversed: true }));
  deepStrictEqual(((fig as unknown as Trace).layout.yaxis as Trace).range, [1, -1]);
  const fig2 = { data: [], layout: { yaxis: { type: "linear" } } } as never;
  addSilhouettePlot(fig2, result, paintOf(opts(), 1), opts());
  deepStrictEqual(((fig2 as unknown as Trace).layout.yaxis as Trace).range, [-1, 1]);
});

check("Low289: Graph Inspector joins the folding list", () => {
  const s = src("views/graphs/format-panel.tsx");
  const list = s.slice(s.indexOf("export const SECTIONS"), s.indexOf("];", s.indexOf("export const SECTIONS")));
  ok(/"Graph Inspector"/.test(list), "SECTIONS includes Graph Inspector");
});

check("Low292: inspector reports row-title labels only when drawn", () => {
  const drawn = graphInspectorGroups({
    options: opts({ xRowTitleLabels: true }),
    selectedKeys: [],
    drawnStyleOf: () => undefined,
  });
  const axesDrawn = drawn.find((g) => g.title === "Graph");
  ok(axesDrawn?.rows.some((r) => r.value === "row titles"), `drawn state reported: ${JSON.stringify(axesDrawn?.rows)}`);
  const skipped = graphInspectorGroups({
    options: opts({ xRowTitleLabels: true, xBreak: { segments: 1, style: "|", gapPercent: 5, ranges: [{ min: 0, max: 1 }] } as never }),
    selectedKeys: [],
    drawnStyleOf: () => undefined,
  });
  const axesSkipped = skipped.find((g) => g.title === "Graph");
  ok(
    axesSkipped?.rows.some((r) => r.value.includes("not drawn")),
    `undrawn state reported: ${JSON.stringify(axesSkipped?.rows)}`,
  );
});

check("Low324 control: moving one guide preserves the others (Med75 preview base)", () => {
  const moved = moveGuide({ x: [50, 100], y: [] }, "x", 50, 120);
  deepStrictEqual(moved?.x, [100, 120]);
  const s = src("components/drawing-objects.tsx");
  ok(/moveGuide\(base, axis, from, pos\)/.test(s), "preview and commit derive from the drag-start guides");
});

// Source contracts for the DOM/React Lows (no headless units): each
// asserts the fixed call shape in the owning file.
const has = (rel: string, re: RegExp, why: string) =>
  check(why, () => ok(re.test(src(rel)), `${rel}: ${re.source}`));

has("views/graphs/plot-helpers.ts", /const spreadCol = cols\.find\(\(c\) => c\.spread\);[\s\S]{0,120}spreadCol\?\band|const spreadCol = cols\.find\(\(c\) => c\.spread\);/, "Low80: spread metadata wins over a Mean rename");
has("views/graphs/significance-overlay.ts", /Number\.isFinite\(e\) \? e : 0/, "Low81: missing error reads zero for the bracket top");
has("views/graphs/format-panel.tsx", /props\.onCopySvg \|\|[\s\S]{0,40}props\.onCopyPng/, "Low83: transparency offered with the copy actions");
has("views/graphs/graph-view.tsx", /new Set\(drawColumns\.flatMap\(\(c\) => c\.rows\)\)\.size/, "Low128: row count by row identity");
has("views/graphs/graph-view.tsx", /merged\.tables\.map\(\(t\) => t\.name\)/, "Low129: merged sources named in the summary/description");
has("views/graphs/drawings/drawing-bar.tsx", /e\.shiftKey \|\| e\.metaKey \|\| e\.ctrlKey \|\| e\.altKey\) return;/, "Low141: modified arrows keep their graph shortcuts");
has("views/graphs/drawings/drawing-bar.tsx", /Consume recognized navigation even at the edge/, "Low142: toolbar navigation consumed at the edge");
has("views/graphs/graph-view.tsx", /rocPairs\(columns\[0\], columns\[1\]\)\.pairs/, "Low181: ROC classes from the plotted pairs");
has("views/graphs/format-sections-data.tsx", /clamp\(v, GRAPH_LIMITS\.densityBandwidth\)/, "Low182 control: bandwidth callbacks clamp at the control");
has("views/graphs/format-sections-style.tsx", /shapes\("Area", undefined, false\)/, "Low183: no dead outline controls on density/ridgeline");
has("views/graphs/format-panel.tsx", /options\[`\$\{keyOf\("X"\)\}Hidden`\]/, "Low214: hide toggles follow the displayed axis");
has("views/graphs/graph-figure.ts", /Axis hiding reapplies to the final layout/, "Low215: visibility reapplies after overlays (figure path)");
has("views/graphs/graph-view.tsx", /Axis hiding reapplies to the final layout/, "Low215: visibility reapplies after overlays (view path)");
has("views/graphs/format-sections-data.tsx", /names=\{numericNames\.filter\(\(n\) => n !== x\)\}/, "Low219: Y control never offers X itself");
has("views/graphs/graph-view.tsx", /poissonFrozen \? undefined : data/, "Low263: frozen Poisson never re-runs on the screen graph");
has("views/graphs/graph-view.tsx", /multiLogisticFrozen \? undefined : data/, "Low263: frozen logistic never re-runs on the screen graph");
has("views/graphs/graph-view.tsx", /window\.removeEventListener\("mouseup", swallowUp, true\)/, "Low267/268: legend swallow covers mouseup and resets flags");
has("views/graphs/graph-view.tsx", /key=\{`\$\{legendTyping\.text\}@/, "Low269: legend edit remounts per entry");
has("views/graphs/graph-view.tsx", /const resetZoomFit =/, "Low275: one reset operation for zoom (keyboard + button)");
has("views/graphs/plotly.ts", /name === "y-title"/, "Low286: relocated Y title selectable as the axis label");
has("views/graphs/format-panel.tsx", /clamp\(xSpineWidth, GRAPH_LIMITS\.xSpineWidth\)/, "Low290: spine width clamped at the callback");
has("views/graphs/format-panel.tsx", /Math\.floor\(clamp\(catTickSkip, GRAPH_LIMITS\.catTickSkip\)\)/, "Low290: category skip normalized at the callback");
has("views/graphs/graph-figure.ts", /rowXs: hasTableXAxis\(type, buildOptions\) \?/, "Low291: row positions gated to table-X graphs (figure)");
has("views/graphs/graph-view.tsx", /rowXs: hasTableXAxis\(type, curBuildOptions\) \?/, "Low291: row positions gated to table-X graphs (view)");
has("views/graphs/graph-figure.ts", /Label extras last of all/, "Low295: label extras after breaks (figure path)");
has("views/graphs/graph-view.tsx", /Label extras last:/, "Low295: label extras after breaks (view path)");
check("Low86: inset built from pre-mask traces (both paths)", () => {
  for (const rel of ["views/graphs/graph-figure.ts", "views/graphs/graph-view.tsx"]) {
    const s = src(rel);
    const cap = s.indexOf("const preMaskData = fig.data;");
    const mask = s.indexOf("pointsOverAxes(fig);", cap);
    const use = s.indexOf("fig.data = preMaskData;", cap);
    ok(cap >= 0 && mask > cap && use > mask, `${rel}: snapshot before masking, inset after (cap=${cap}, mask=${mask}, use=${use})`);
  }
});
has("views/graphs/graph-view.tsx", /points: stylePoints\(options\.points, selected, null\)/, "Low307: point reset clears styles+nudges in one patch");
has("components/drawing-objects.tsx", /key=\{`\$\{value\}:\$\{epoch\}`\}/, "Low320: placement field resyncs after a normalized commit");
has("components/drawing-objects.tsx", /normalizeRotationDeg\(o\.rotation\)/, "Low321: resize rotates into the object's axes");
has("components/drawing-objects.tsx", /constrainedAxis === "x"\) adjustY = 0/, "Low322: snap keeps a Shift-locked axis locked");
has("components/drawing-objects.tsx", /objects\.filter\(\(x\) => x\.groupId === o\.groupId\)/, "Low323: marquee selects whole groups");
has("components/drawing-objects.tsx", /!aliveRef\.current \|\| nodeIdRef\.current !== node\.id/, "Low325: late paste aborts after unmount/sheet switch");
// Sweep 161: paste/cut capture the active tab at start and abort
// at resolve if it changed (duplicated tab shares node ids); the
// alive effect setup resets true for StrictMode remounts.
has("components/drawing-objects.tsx", /const tabIdAtStart = activeTabIdRef\.current;[\s\S]*?if \(activeTabIdRef\.current !== tabIdAtStart\) return;/, "sweep161: paste captures tab at start, aborts on tab change");
has("components/drawing-objects.tsx", /aliveRef\.current = true;[\s\S]*?aliveRef\.current = false;/, "sweep161: aliveRef setup resets true");
has("components/drawing-objects.tsx", /\.currentTarget\.focus\(\)/, "Low327: click focuses the dragged object");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
