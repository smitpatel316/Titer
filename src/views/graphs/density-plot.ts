// "Density plot" and "Ridgeline plot": a Gaussian kernel density estimate
// per data set (Column tables) or per group (Grouped tables, its replicates
// pooled), from lib/kde.ts — Silverman's rule of thumb as R's bw.nrd0,
// times the graph's `densityBandwidth` factor. These are estimates, not
// counts: the curve is evaluated on a fixed grid (128 points a series for
// the overlay, 256 shared points for the ridgeline) and every data point
// contributes to it, so nothing is thinned or sampled away — the grid is
// the only resolution limit, and the Format panel says so.
import type { GraphOptions, TableType } from "../../store/types";
import type { GraphFigure, GraphModule } from ".";
import { groupsOf, type Column } from "../../lib/dataset";
import type { SummaryFormat } from "../../lib/summary-format";
import { gaussianKde, kdeOnGrid, silvermanBandwidth } from "../../lib/kde";
import { maxOf, minOf } from "../../lib/summary";
import { addNote, xyLayout, type Paint } from "./plot-helpers";

interface DensitySeries {
  name: string;
  values: number[];
}

/** The series a density graph draws: a grouped table's groups (replicates
 *  pooled), an XY table's Y data sets (their replicates pooled — `plotColumns`
 *  hands the Y columns only, X aside), else one series per column (a Multiple
 *  Variables table's one chosen variable, per `plotColumns`). */
function densitySeries(columns: Column[], tableType?: TableType): DensitySeries[] {
  if (tableType === "grouped")
    return groupsOf(columns).map((g) => ({
      name: g.name,
      values: g.columns.flatMap((c) => c.values),
    }));
  if (tableType === "xy") {
    const sets: DensitySeries[] = [];
    const byName = new Map<string, DensitySeries>();
    for (const c of columns) {
      const key = c.set ?? c.name;
      let s = byName.get(key);
      if (!s) {
        s = { name: key, values: [] };
        byName.set(key, s);
        sets.push(s);
      }
      s.values.push(...c.values);
    }
    return sets;
  }
  return columns.map((c) => ({ name: c.name, values: c.values }));
}

/** The bandwidth multiplier the graph asks for, sanitised (a file's value
 *  is kept in limits by the reader; a hand-set 0 or NaN draws the rule). */
const multiplier = (options: GraphOptions) => {
  const m = options.densityBandwidth;
  return m != null && Number.isFinite(m) && m > 0 ? m : 1;
};

/** A series' bandwidth, or null when it has fewer than 2 values (named on
 *  the figure by the caller, never silently skipped). */
function bandwidthOf(values: number[], options: GraphOptions): number | null {
  if (values.length < 2) return null;
  const h = silvermanBandwidth(values) * multiplier(options);
  return Number.isFinite(h) && h > 0 ? h : null;
}

const tooFew = (s: DensitySeries) => `“${s.name}” has fewer than 2 values, so it has no density curve.`;

function buildDensity(
  columns: Column[],
  options: GraphOptions,
  paint: Paint,
  _titles?: (string | null)[],
  summary?: SummaryFormat,
  tableType?: TableType,
): GraphFigure {
  const series = densitySeries(columns, tableType);
  const xName = series.length === 1 ? series[0].name : "Value";
  const layout = () =>
    xyLayout({ ...options, xLabel: options.xLabel || xName }, xName, series.length, {
      zeroBase: true,
      yName: "Density",
      seriesNames: series.map((s) => s.name),
    });
  if (summary && summary !== "replicates") {
    const fig: GraphFigure = { data: [], layout: layout() };
    addNote(fig, "A density needs the raw values — this table holds summaries (means and errors).", options);
    return fig;
  }
  const data: unknown[] = [];
  const skipped: string[] = [];
  series.forEach((s, i) => {
    const h = bandwidthOf(s.values, options);
    if (h == null) {
      skipped.push(tooFew(s));
      return;
    }
    const { x, y } = gaussianKde(s.values, h, 128);
    data.push({
      type: "scatter",
      mode: "lines",
      name: s.name,
      x,
      y,
      fill: "tozeroy",
      fillcolor: paint.fill(s.name, i),
      ...(paint.pattern(s.name, i) ? { fillpattern: paint.pattern(s.name, i) } : {}),
      line: paint.line(s.name, i),
      hoverinfo: "x+y",
    });
  });
  const fig: GraphFigure = { data, layout: layout() };
  if (skipped.length) addNote(fig, skipped.join(" "), options);
  return fig;
}

export const densityPlot: GraphModule = {
  label: "Density plot",
  family: "column",
  axes: () => ({ x: "scale", y: "scale" }),
  defaults: { fill: 0.35, densityBandwidth: 1 },
  lines: () => true,
  patterns: () => true,
  build: buildDensity,
};

function buildRidgeline(
  columns: Column[],
  options: GraphOptions,
  paint: Paint,
  _titles?: (string | null)[],
  summary?: SummaryFormat,
  tableType?: TableType,
): GraphFigure {
  const series = densitySeries(columns, tableType);
  const xName = series.length === 1 ? series[0].name : "Value";
  // Ridges are named on the Y axis; no legend (seriesCount 1 keeps
  // xyLayout from reserving a phantom legend margin, sweep 128).
  const layout = () =>
    xyLayout({ ...options, xLabel: options.xLabel || xName }, xName, 1, {
      seriesNames: series.map((s) => s.name),
    });
  if (summary && summary !== "replicates") {
    const fig: GraphFigure = { data: [], layout: layout() };
    addNote(fig, "A ridgeline needs the raw values — this table holds summaries (means and errors).", options);
    return fig;
  }
  const overlapRaw = options.ridgelineOverlap;
  // Clamped (sweep 131): an extreme stored overlap (a hand-edited
  // file's 10^9) blew the Y range out to match and flattened every
  // ridge; the panel's own span is well inside this.
  const overlap =
    overlapRaw != null && Number.isFinite(overlapRaw) && overlapRaw > 0
      ? Math.min(4, Math.max(0.1, overlapRaw))
      : 1.4;
  const ready = series
    .map((s, i) => ({ s, i, h: bandwidthOf(s.values, options) }))
    .filter((r) => r.h != null);
  const skipped = series.filter((s) => bandwidthOf(s.values, options) == null).map(tooFew);
  const data: unknown[] = [];
  if (ready.length) {
    // One shared grid, so ridges line up: the widest reach of any series'
    // own cut=3 grid, 256 points.
    let lo = Math.min(...ready.map((r) => minOf(r.s.values) - 3 * r.h!));
    let hi = Math.max(...ready.map((r) => maxOf(r.s.values) + 3 * r.h!));
    // Extreme values/bandwidths overflow the cut=3 reach to ±Infinity
    // (sweep 131): fall back to the data's own finite extent, padded,
    // so the grid stays finite instead of NaN-poisoning every ridge.
    // Opposite-extreme series (-1e308 beside +1e308) keep lo/hi finite
    // while hi-lo overflows (sweep 132 L5), so the span itself is
    // checked too, and the fallback pad stays 0 there — any pad
    // computed from the infinite span would poison lo/hi themselves.
    if (!Number.isFinite(lo) || !Number.isFinite(hi) || !Number.isFinite(hi - lo) || hi <= lo) {
      lo = Math.min(...ready.map((r) => minOf(r.s.values)));
      hi = Math.max(...ready.map((r) => maxOf(r.s.values)));
      const pad = Number.isFinite(hi - lo) ? Math.max(1, (hi - lo) * 0.05) : 0;
      // The pad itself can overflow past the finite range (sweep 133:
      // data 1e308..MAX_VALUE pads hi to Infinity): clamp both ends.
      lo = Math.max(-Number.MAX_VALUE, lo - pad);
      hi = Math.min(Number.MAX_VALUE, hi + pad);
    }
    // A span too wide for i*(hi-lo) to stay finite interpolates as
    // lo*(1-t)+hi*t instead, which never leaves [lo, hi].
    const span = hi - lo;
    const grid = Array.from({ length: 256 }, (_, i) =>
      span <= Number.MAX_VALUE / 255 ? lo + (i * span) / 255 : lo * (1 - i / 255) + hi * (i / 255),
    );
    // The first series sits on top; draw bottom-first so each ridge's fill
    // covers the overlap of the one below it.
    const n = ready.length;
    [...ready].reverse().forEach(({ s, i, h }) => {
      const slot = n - 1 - ready.findIndex((r) => r.s === s);
      const density = kdeOnGrid(s.values, h!, grid);
      const peak = maxOf(density);
      // Normalised by the peak, guarded (sweep 131): a non-finite
      // peak (extreme bandwidth) draws the flat baseline, and each
      // point is clamped into its slot's overlap however the
      // arithmetic rounded.
      const scale = Number.isFinite(peak) && peak > 0 ? overlap / peak : 0;
      const lift = (d: number) =>
        slot + (Number.isFinite(d) ? Math.min(overlap, Math.max(0, d * scale)) : 0);
      data.push({
        type: "scatter",
        mode: "lines",
        name: s.name,
        // A closed polygon: the curve forward, the baseline back.
        x: [...grid, ...[...grid].reverse()],
        y: [...density.map(lift), ...density.map(() => slot).reverse()],
        fill: "toself",
        fillcolor: paint.fill(s.name, i),
        ...(paint.pattern(s.name, i) ? { fillpattern: paint.pattern(s.name, i) } : {}),
        line: paint.line(s.name, i),
        hoverinfo: "x+y",
        showlegend: false,
      });
    });
  }
  const fig: GraphFigure = { data, layout: layout() };
  // Category ticks for the slots, first series at the top. Y carries no
  // scale, range or step of its own (the Format panel offers none for a
  // "labels" axis), so every scale-derived property xyLayout put there is
  // stripped before the slots go in.
  const yaxis = fig.layout.yaxis as Record<string, unknown>;
  // Delete-then-assign (not assign-in-place) so the keys land in the same
  // order whatever xyLayout put there — the axis-settings check compares
  // the drawn axes as JSON strings.
  for (const key of [
    "type", "minor", "rangemode", "autorangeoptions", "dtick", "tick0",
    "range", "autorange", "tickmode", "tickvals", "ticktext",
  ]) delete yaxis[key];
  const names = ready.map((r) => r.s.name);
  yaxis.tickmode = "array";
  yaxis.tickvals = names.map((_, i) => ready.length - 1 - i);
  yaxis.ticktext = names;
  // The top ridge rises `overlap` above its slot (every ridge is scaled
  // to that peak), so the range top must clear slot + overlap — at the
  // old half-unit pad the top ridge's crown was clipped flat at every
  // overlap past 0.5, including the 1.4 default (plane6 visual proof).
  yaxis.range = [
    -0.5,
    ready.length ? Math.max(ready.length - 0.5, ready.length - 1 + overlap + 0.05) : ready.length - 0.5,
  ];
  yaxis.autorange = false;
  // Ridges are named on the Y axis and every trace hides its legend
  // entry — no legend, and no phantom legend margin (sweep 128).
  fig.layout.showlegend = false;
  if (skipped.length) addNote(fig, skipped.join(" "), options);
  return fig;
}

export const ridgelinePlot: GraphModule = {
  label: "Ridgeline plot",
  family: "column",
  // X is the value axis (a scale); Y only names the ridges' slots.
  axes: () => ({ x: "scale", y: "labels" }),
  defaults: { fill: 0.5, densityBandwidth: 1, ridgelineOverlap: 1.4 },
  lines: () => true,
  patterns: () => true,
  build: buildRidgeline,
};
