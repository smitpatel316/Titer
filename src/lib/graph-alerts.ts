// Graph alerts (seq 225 remainder L6): what Prism's "Show alerts on
// graphs" warns about — error bars asked for with no error values to draw,
// and points outside the axes the user set — as notes on the canvas. The
// checks read the built traces, so they hold for every graph kind: the
// traces are what is actually drawn, not what the options hoped for. Pure.
import type { AxisBreak, GraphOptions } from "../store/types";
import { resolveAxisBreak } from "../views/graphs/axis-breaks";

/** The graph types whose builders draw error bars (the builders that call
 *  `paint.errorBars`): an error-bars alert only makes sense for these —
 *  a pie or a box plot never draws error bars, so their absence is not a
 *  warning. */
export const ERROR_BAR_GRAPH_TYPES: ReadonlySet<string> = new Set([
  "individual",
  "before-after",
  "grouped-before-after",
  "mean-error",
  "column-hbars",
  "xy-scatter",
  "xy-bar",
  "xy-area",
  "xy-spikes",
  "xy-bar-scatter",
  "grouped-bars",
  "grouped-bars-scatter",
  "grouped-scatter",
  "grouped-lines",
  "grouped-stacked",
  "grouped-hbars",
]);

type Trace = {
  x?: unknown;
  y?: unknown;
  error_x?: { array?: unknown };
  error_y?: { array?: unknown };
  meta?: {
    denseAux?: string;
    denseFullErrors?: { error_x?: { array?: unknown }; error_y?: { array?: unknown } };
  };
};

/** Whether any trace carries error bars: an error array holding at least
 *  one finite number. An array of missing values is no error bars. A
 *  dense carrier's stored full arrays count too — its thinned screen
 *  subset may hold only missing values while an unsampled point has a
 *  real error (sweep 121 L5) — but a caps twin's zero-long arrays are
 *  caps, not error values, and never count. */
export function tracesHaveErrorBars(traces: readonly unknown[]): boolean {
  for (const t of traces as Trace[]) {
    if (t.meta?.denseAux === "caps") continue;
    const full = t.meta?.denseFullErrors;
    for (const axis of [t.error_x?.array, t.error_y?.array, full?.error_x?.array, full?.error_y?.array]) {
      if (!Array.isArray(axis)) continue;
      if (axis.some((v) => typeof v === "number" && Number.isFinite(v))) return true;
    }
  }
  return false;
}

function isPlottableCoordinate(value: unknown): value is number | string {
  return typeof value === "number" ? Number.isFinite(value) : typeof value === "string" && value !== "";
}

/** The plotted points outside the explicit axis ranges: the count, or 0
 *  when no range is set (an automatic range never clips a point) or
 *  nothing falls outside. Only finite numbers count — dates and category
 *  labels are not points on a value axis. With an axis break (B17), the
 *  visible range is the segments' union: a point in an omitted range
 *  counts as outside, like one past the axis's ends. The dense layer's
 *  auxiliary parts (its line, thinned error carrier and caps twin,
 *  tagged `meta.denseAux`) are skipped: they redraw the points the main
 *  and styled traces already count, so counting them double- and
 *  triple-counted a dense figure (sweep 121 L5). Other `hoverinfo:
 *  "skip"` traces still count — a summary grouped scatter's centers
 *  exist only as such traces, and their alert is real. */
export function offScaleCount(
  traces: readonly unknown[],
  xMin?: number,
  xMax?: number,
  yMin?: number,
  yMax?: number,
  xBreak?: AxisBreak,
  yBreak?: AxisBreak,
): number {
  // The visible intervals of one axis: its segments when broken, else the
  // whole-axis limits. Null when nothing is set (an automatic range never
  // clips a point) or the break can't resolve and no limits are set.
  const intervals = (
    values: number[],
    brk: AxisBreak | undefined,
    outerMin: number | undefined,
    outerMax: number | undefined,
  ): [number, number][] | null => {
    if (!brk) {
      if (outerMin === undefined && outerMax === undefined) return null;
      return [[outerMin ?? -Infinity, outerMax ?? Infinity]];
    }
    const dataMin = values.length ? values.reduce((a, b) => Math.min(a, b), Infinity) : undefined;
    const dataMax = values.length ? values.reduce((a, b) => Math.max(a, b), -Infinity) : undefined;
    const resolved = resolveAxisBreak(brk, outerMin, outerMax, undefined, dataMin, dataMax);
    if (!resolved) {
      if (outerMin === undefined && outerMax === undefined) return null;
      return [[outerMin ?? -Infinity, outerMax ?? Infinity]];
    }
    return resolved.segments.map((s): [number, number] => [s.min, s.max]);
  };
  if (!xBreak && !yBreak && xMin === undefined && xMax === undefined && yMin === undefined && yMax === undefined) return 0;
  const counted = (traces as Trace[]).filter((t) => !t.meta?.denseAux);
  const xs: number[] = [];
  const ys: number[] = [];
  for (const t of counted) {
    if (!Array.isArray(t.x) || !Array.isArray(t.y)) continue;
    for (let i = 0; i < Math.min(t.x.length, t.y.length); i++) {
      const x = t.x[i];
      const y = t.y[i];
      if (!isPlottableCoordinate(x) || !isPlottableCoordinate(y)) continue;
      if (typeof x === "number") xs.push(x);
      if (typeof y === "number") ys.push(y);
    }
  }
  const xRanges = intervals(xs, xBreak, xMin, xMax);
  const yRanges = intervals(ys, yBreak, yMin, yMax);
  if (xRanges === null && yRanges === null) return 0;
  const outside = (v: number, ranges: [number, number][] | null) =>
    ranges !== null && !ranges.some(([lo, hi]) => v >= lo && v <= hi);
  let count = 0;
  for (const t of counted) {
    if (!Array.isArray(t.x) || !Array.isArray(t.y)) continue;
    for (let i = 0; i < Math.min(t.x.length, t.y.length); i++) {
      const x = t.x[i];
      const y = t.y[i];
      if (!isPlottableCoordinate(x) || !isPlottableCoordinate(y)) continue;
      if (typeof x === "number" && outside(x, xRanges)) {
        count++;
        continue;
      }
      if (typeof y === "number" && outside(y, yRanges)) {
        count++;
      }
    }
  }
  return count;
}

/** The alerts for a built graph, in the order they read on the canvas:
 *  missing error bars first, then points off scale. Empty when nothing is
 *  wrong — or when the graph kind never draws error bars. */
export function graphAlertsFor(
  traces: readonly unknown[],
  options: Pick<GraphOptions, "error" | "xMin" | "xMax" | "yMin" | "yMax" | "xBreak" | "yBreak">,
  type: string,
): string[] {
  const alerts: string[] = [];
  if (options.error !== "none" && ERROR_BAR_GRAPH_TYPES.has(type) && !tracesHaveErrorBars(traces)) {
    alerts.push("Error bars are on, but this graph has no error values to show.");
  }
  // Horizontal graphs (sweep 117): the value axis lies across, its
  // settings stay in the y keys, and trace x holds the values while
  // trace y holds category indices — checking unswapped raised no
  // alert for a clipped bar and a false one for a large yMin.
  const horizontal = type === "grouped-hbars" || type === "column-hbars";
  const offScale = horizontal
    ? offScaleCount(traces, options.yMin, options.yMax, options.xMin, options.xMax, options.yBreak, options.xBreak)
    : offScaleCount(traces, options.xMin, options.xMax, options.yMin, options.yMax, options.xBreak, options.yBreak);
  if (offScale > 0) {
    alerts.push(
      offScale === 1 ? "1 point falls outside the axes." : `${offScale} points fall outside the axes.`,
    );
  }
  return alerts;
}
