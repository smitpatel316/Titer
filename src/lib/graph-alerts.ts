// Graph alerts (seq 225 remainder L6): what Prism's "Show alerts on
// graphs" warns about — error bars asked for with no error values to draw,
// and points outside the axes the user set — as notes on the canvas. The
// checks read the built traces, so they hold for every graph kind: the
// traces are what is actually drawn, not what the options hoped for. Pure.
import type { GraphOptions } from "../store/types";

/** The graph types whose builders draw error bars (the builders that call
 *  `paint.errorBars`): an error-bars alert only makes sense for these —
 *  a pie or a box plot never draws error bars, so their absence is not a
 *  warning. */
export const ERROR_BAR_GRAPH_TYPES: ReadonlySet<string> = new Set([
  "individual",
  "before-after",
  "grouped-before-after",
  "mean-error",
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

type Trace = { x?: unknown; y?: unknown; error_x?: { array?: unknown }; error_y?: { array?: unknown } };

/** Whether any trace carries error bars: an error array holding at least
 *  one finite number. An array of missing values is no error bars. */
export function tracesHaveErrorBars(traces: readonly unknown[]): boolean {
  for (const t of traces as Trace[]) {
    for (const axis of [t.error_x?.array, t.error_y?.array]) {
      if (!Array.isArray(axis)) continue;
      if (axis.some((v) => typeof v === "number" && Number.isFinite(v))) return true;
    }
  }
  return false;
}

/** The plotted points outside the explicit axis ranges: the count, or 0
 *  when no range is set (an automatic range never clips a point) or
 *  nothing falls outside. Only finite numbers count — dates and category
 *  labels are not points on a value axis. */
export function offScaleCount(
  traces: readonly unknown[],
  xMin?: number,
  xMax?: number,
  yMin?: number,
  yMax?: number,
): number {
  if (xMin === undefined && xMax === undefined && yMin === undefined && yMax === undefined) return 0;
  let count = 0;
  for (const t of traces as Trace[]) {
    if (!Array.isArray(t.x) || !Array.isArray(t.y)) continue;
    for (let i = 0; i < Math.min(t.x.length, t.y.length); i++) {
      const x = t.x[i];
      const y = t.y[i];
      if (typeof x === "number" && Number.isFinite(x) && ((xMin !== undefined && x < xMin) || (xMax !== undefined && x > xMax))) {
        count++;
        continue;
      }
      if (typeof y === "number" && Number.isFinite(y) && ((yMin !== undefined && y < yMin) || (yMax !== undefined && y > yMax))) {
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
  options: Pick<GraphOptions, "error" | "xMin" | "xMax" | "yMin" | "yMax">,
  type: string,
): string[] {
  const alerts: string[] = [];
  if (options.error !== "none" && ERROR_BAR_GRAPH_TYPES.has(type) && !tracesHaveErrorBars(traces)) {
    alerts.push("Error bars are on, but this graph has no error values to show.");
  }
  const offScale = offScaleCount(traces, options.xMin, options.xMax, options.yMin, options.yMax);
  if (offScale > 0) {
    alerts.push(
      offScale === 1 ? "1 point falls outside the axes." : `${offScale} points fall outside the axes.`,
    );
  }
  return alerts;
}
