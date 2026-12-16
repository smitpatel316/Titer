// "Density plot" and "Ridgeline plot": a Gaussian kernel density estimate
// per data set (Column tables) or per group (Grouped tables, its replicates
// pooled), from lib/kde.ts — Silverman's rule of thumb as R's bw.nrd0,
// times the graph's `densityBandwidth` factor. These are estimates, not
// counts: the curve is evaluated on a fixed grid (128 points a series for
// the overlay, 256 shared points for the ridgeline) and every data point
// contributes to it, so nothing is thinned or sampled away — for large
// series lib/kde.ts bins the values and convolves (within ~0.1% of the
// exact sum) instead of evaluating every value at every grid point. The
// grid is the resolution limit, and the Format panel says so.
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
    const over = paint.pattern(s.name, i);
    data.push({
      type: "scatter",
      mode: "lines",
      name: s.name,
      x,
      y,
      fill: "tozeroy",
      fillcolor: paint.fill(s.name, i),
      ...(over && { fillpattern: over }),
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
  // No legend, ever: every ridge trace opts out (the y tick labels name
  // the ridges), so a legend margin would reserve width for a legend
  // that can never appear and the legend toggle would do nothing
  // (sweep 128). Forcing showLegend off + a single-series count keeps
  // the margin at the no-legend width whatever the options say.
  const layout = () =>
    xyLayout({ ...options, xLabel: options.xLabel || xName, showLegend: false }, xName, 1, {
      seriesNames: series.map((s) => s.name),
    });
  if (summary && summary !== "replicates") {
    const fig: GraphFigure = { data: [], layout: layout() };
    addNote(fig, "A ridgeline needs the raw values — this table holds summaries (means and errors).", options);
    return fig;
  }
  const overlapRaw = options.ridgelineOverlap;
  const overlap = overlapRaw != null && Number.isFinite(overlapRaw) && overlapRaw > 0 ? overlapRaw : 1.4;
  const ready = series
    .map((s, i) => ({ s, i, h: bandwidthOf(s.values, options) }))
    .filter((r) => r.h != null);
  const skipped = series.filter((s) => bandwidthOf(s.values, options) == null).map(tooFew);
  const data: unknown[] = [];
  if (ready.length) {
    // One shared grid, so ridges line up: the widest reach of any series'
    // own cut=3 grid, 256 points. Clamped to the finite range: at
    // extreme magnitudes min - 3h / max + 3h overflow to ±Infinity and
    // the grid (and curve) would be NaN (sweep 128; gaussianKde clamps
    // its own grid the same way).
    const lo = Math.max(-Number.MAX_VALUE, Math.min(...ready.map((r) => minOf(r.s.values) - 3 * r.h!)));
    const hi = Math.min(Number.MAX_VALUE, Math.max(...ready.map((r) => maxOf(r.s.values) + 3 * r.h!)));
    const grid = Array.from({ length: 256 }, (_, i) =>
      // hi - lo itself overflows when the clamped ends are opposite
      // extremes; the weighted form stays finite there.
      Number.isFinite(hi - lo) ? lo + (i * (hi - lo)) / 255 : lo * (1 - i / 255) + hi * (i / 255),
    );
    // The first series sits on top; draw bottom-first so each ridge's fill
    // covers the overlap of the one below it.
    const n = ready.length;
    [...ready].reverse().forEach(({ s, i, h }) => {
      const slot = n - 1 - ready.findIndex((r) => r.s === s);
      const density = kdeOnGrid(s.values, h!, grid);
      const peak = maxOf(density);
      const over = paint.pattern(s.name, i);
      data.push({
        type: "scatter",
        mode: "lines",
        name: s.name,
        // A closed polygon: the curve forward, the baseline back.
        // Normalized by the peak before scaling (not d * overlap/peak):
        // at extreme magnitudes the peak is subnormal and the ratio
        // overflows, though every drawn height is <= overlap.
        x: [...grid, ...[...grid].reverse()],
        y: [
          ...density.map((d) => slot + (peak > 0 ? (d / peak) * overlap : 0)),
          ...density.map(() => slot).reverse(),
        ],
        fill: "toself",
        fillcolor: paint.fill(s.name, i),
        ...(over && { fillpattern: over }),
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
  // The top ridge's peak stands at (top slot + overlap); the range top
  // must clear it (with the same 0.5 padding as the bottom), or Plotly
  // clips the peak flat — at the default overlap of 1.4 the old fixed
  // top already cut the top ridge off (plane4 lane D screenshot).
  yaxis.range = [-0.5, Math.max(ready.length - 0.5, ready.length - 1 + overlap + 0.5)];
  yaxis.autorange = false;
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
