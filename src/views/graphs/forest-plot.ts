// "Forest plot" of a Cox proportional-hazards regression's hazard ratios:
// one row per covariate, the hazard ratio on the X axis (log scale by
// default; Linear/Log10/Log2 selectable — the builder honours the selected
// scale, BUG-REPORT #132), a vertical reference line at HR = 1,
// whiskers = the 95% CI. Family `xy`: the x-axis is numeric (log HR), the
// y-axis is the covariate names. The rows come from
// a sibling Cox analysis's cached runAnalysis result (see graph-view.tsx) —
// the graph draws only its axes until one is chosen, exactly like the
// dose-response curve's fitted overlay (see dose-response-curve.ts).
import type { GraphOptions } from "../../store/types";
import type { AnalysisResult } from "../../stats/types";
import type { Column } from "../../lib/dataset";
import { addNote, GUIDE, INK, type Paint, xyLayout } from "./plot-helpers";
import { num } from "../../lib/format";
import type { GraphFigure, GraphModule } from ".";

/** One row's label: "HR 0.37 (95% CI 0.10–1.34)". */
export function forestRowLabel(hazardRatio: number, low: number, high: number): string {
  return `HR ${num(hazardRatio)} (95% CI ${num(low)}–${num(high)})`;
}

/** The vertical reference line at HR = 1, drawn as a layout shape. */
function referenceLine(): Record<string, unknown> {
  return {
    type: "line",
    x0: 1,
    x1: 1,
    y0: 0,
    y1: 1,
    yref: "paper",
    line: { color: GUIDE, width: 1.5, dash: "dash" },
  };
}

function build(_columns: Column[], options: GraphOptions, _paint: Paint): GraphFigure {
  // Y is the covariate names, so no scale, range or step applies there (the
  // panel offers none of them). Scrub them so a stale option cannot move
  // the labels axis; xyLayout would otherwise apply yScale/yMin/yMax/yStep.
  // X keeps its scale: xyLayout already types the axis from options.xScale
  // (linear, or log with a log10-unit range) — the old hardcoded
  // `type: "log"` here ignored a Linear/Log2 selection (BUG-REPORT #132).
  const layout = xyLayout(
    { ...options, yScale: "linear", yMin: undefined, yMax: undefined, yStep: undefined },
    "Hazard ratio",
    1,
    { yName: "" },
  );
  return {
    data: [],
    layout: {
      ...layout,
      showlegend: false,
      yaxis: { ...(layout.yaxis as Record<string, unknown>), autorange: "reversed" },
      shapes: [referenceLine()],
    },
  };
}

/** Draw the hazard-ratio rows of a Cox result onto a forest-plot figure (its
 *  build's axes + reference line). No-op when the result has no hazard ratios
 *  (not a Cox result, or the fit failed). Rows whose hazard ratio or CI bound
 *  is not finite and positive are omitted with a note: a log axis cannot draw
 *  them (see below), and silently hiding a covariate would be worse. */
export function addForestPlot(
  fig: GraphFigure,
  outcome: AnalysisResult,
  _paint: Paint,
  options: GraphOptions,
): void {
  const rows = outcome.coefficients ?? [];
  if (!rows.length) return;
  // Under separation R's exp(confint(m)) underflows a CI bound to 0 or
  // overflows it to Inf (and the hazard ratio itself can underflow to 0);
  // log10(0) = -Infinity / log10(Inf) = Infinity is an invalid Plotly range
  // that blanks the whole plot, and a whisker to 0 or Inf has no place on a
  // log scale anyway. The overflow case usually arrives as a null bound,
  // not Inf: evalNamedVector maps every non-finite R value to null, so a
  // null hazard ratio or CI bound is an omittable-with-note row too — it
  // must reach the guard below, not be silently filtered out first.
  // Keep only drawable rows, so the range below is finite by construction,
  // and name the omitted covariates on the figure.
  const kept = rows.filter(
    (c) =>
      Number.isFinite(c.hazardRatio!) &&
      c.hazardRatio! > 0 &&
      Number.isFinite(c.low!) &&
      c.low! > 0 &&
      Number.isFinite(c.high!) &&
      c.high! > 0,
  );
  if (kept.length < rows.length) {
    const dropped = rows.filter((c) => !kept.includes(c)).map((c) => `“${c.term}”`);
    addNote(
      fig,
      `${dropped.join(", ")} omitted: the hazard ratio or 95% CI is not finite and positive, so it cannot be drawn on a log scale.`,
      options,
    );
  }
  if (!kept.length) return;
  const terms = kept.map((c) => c.term);
  const hrs = kept.map((c) => c.hazardRatio!);
  const los = kept.map((c) => c.low!);
  const his = kept.map((c) => c.high!);
  const layout = fig.layout as Record<string, unknown>;
  // The range covers every whisker plus the reference line at 1, with room
  // for the labels. A typed X bound replaces the data-driven end of the
  // range (G-F8: the Axes inputs were silently ignored); a bound at or below
  // 0 has no place on a log axis, so it falls back to the data-driven end.
  const lo = options.xMin != null && options.xMin > 0 ? options.xMin : Math.min(1, ...los) * 0.7;
  const hi = options.xMax != null && options.xMax > 0 ? options.xMax : Math.max(1, ...his) * 1.4;
  // The axis honours the selected X scale (BUG-REPORT #132): Linear draws
  // the data-unit range as-is; a log axis takes its range in log10 units
  // (Plotly reference: "If the axis `type` is `log`, then you must take the
  // log of your desired range"). The first version passed data units
  // [0.072, 1.89] and rendered [1.18, 78] — caught by Linux GUI QA, Plan 10.
  // `autorange: false` is the codebase's usual pairing for an explicit range
  // (Plotly sets it anyway when `range` is provided).
  const logX = options.xScale !== "linear";
  layout.xaxis = {
    ...(layout.xaxis as Record<string, unknown>),
    type: logX ? "log" : "linear",
    range: logX ? [Math.log10(lo), Math.log10(hi)] : [lo, hi],
    autorange: false,
  };
  layout.yaxis = {
    ...(layout.yaxis as Record<string, unknown>),
    categoryorder: "array",
    categoryarray: terms,
    autorange: "reversed",
  };
  fig.data = [
    {
      type: "scatter",
      mode: "markers",
      name: "Hazard ratio",
      x: hrs,
      y: terms,
      marker: { color: INK, size: 9, symbol: "diamond" },
      error_x: {
        type: "data",
        symmetric: false,
        array: his.map((v, i) => v - hrs[i]),
        arrayminus: hrs.map((v, i) => v - los[i]),
        color: INK,
        thickness: 1.5,
        width: 6,
      },
      text: kept.map((c) => forestRowLabel(c.hazardRatio!, c.low!, c.high!)),
      hoverinfo: "text+x",
      showlegend: false,
    },
  ];
}

export const forestPlot: GraphModule = {
  label: "Forest plot",
  family: "xy",
  axes: () => ({ x: "scale", y: "labels" }),
  // A forest plot is a log-HR plot by design (BUG-REPORT #132): new ones
  // default to Log10, the scale they always rendered on while the builder
  // hardcoded it. The toggle now works, so a Linear/Log2 selection is
  // honoured instead of silently ignored.
  defaults: { xScale: "log10" },
  points: () => true,
  build,
};
