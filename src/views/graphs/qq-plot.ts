// "QQ plot": whether each data set's values follow a normal distribution.
// Prism plots the actual values on the horizontal axis and the predicted
// values — the values a Gaussian with the data set's own mean and SD would
// give at each rank — on the vertical axis, with the line of identity:
// points on that line are normal ones; a bow or S says how they depart.
// (Prism 11 Statistics Guide, "QQ plot"; GraphPad FAQ 1872.) The axes are
// linear both ways: a log scale would break the identity line.
import type { GraphOptions } from "../../store/types";
import type { GraphModule, GraphFigure } from ".";
import type { Column } from "../../lib/dataset";
import { qnorm } from "../../lib/normal";
import { mean, sd } from "../../lib/summary";
import { addNote, guideLine, seriesMarker, xyLayout, type Paint } from "./plot-helpers";
import { densify } from "./dense-points";

/** Prism's plotting position (Motulsky): the i-th smallest of n stands at
 *  percentile (i − 0.5)/n — not R's ppoints, which puts it at
 *  (i − 3/8)/(n + 1/4) up to n = 10. */
function plottingPositions(n: number): number[] {
  return Array.from({ length: n }, (_, i) => (i + 0.5) / n);
}

/** A sample's QQ points: its sorted actual values, and the values a Gaussian
 *  of its own mean and SD predicts at each rank. */
export function qqPoints(values: number[]): { x: number[]; y: number[] } {
  const x = [...values].sort((a, b) => a - b);
  const [m, s] = [mean(values), sd(values)];
  return { x, y: plottingPositions(x.length).map((p) => m + s * qnorm(p)) };
}

/** The QQ traces of named samples: their points, then each one's line of
 *  identity, in its color. */
export function qqTraces(
  samples: { name: string; values: number[] }[],
  paint: Paint,
  options?: GraphOptions,
): unknown[] {
  return samples.flatMap(({ name, values }, i) => {
    if (values.length < 2) return [];
    const { x, y } = qqPoints(values);
    const lo = Math.min(x[0], y[0]);
    const hi = Math.max(x[x.length - 1], y[y.length - 1]);
    return [
      { type: "scatter", mode: "markers", name, x, y, marker: seriesMarker(paint, name, i), hoverinfo: "x+y" },
      {
        type: "scatter",
        mode: "lines",
        name,
        legendgroup: name,
        showlegend: false,
        x: [lo, hi],
        y: [lo, hi],
        line: options
          ? guideLine(options, { color: paint.color(name, i), width: options.lineWidth, dash: "dash" })
          : { ...paint.line(name, i), dash: "dash" },
        hoverinfo: "skip",
      },
    ];
  });
}

function build(columns: Column[], options: GraphOptions, paint: Paint): GraphFigure {
  const samples = columns.map((c) => ({ name: c.name, values: c.values }));
  const fig: GraphFigure = {
    data: qqTraces(samples, paint, options),
    layout: xyLayout(
      { ...options, xScale: "linear", yScale: "linear" },
      "Actual value",
      samples.length,
      { yName: "Predicted value" },
    ),
  };
  // A data set too small for a QQ plot is named on the figure instead of
  // silently drawing nothing (G-F8) — the regression overlay does the same
  // for a fit it cannot draw.
  const failed = samples
    .filter((s) => s.values.length < 2)
    .map((s) => `QQ plot for “${s.name}” not drawn: it needs at least 2 values.`);
  if (failed.length) addNote(fig, failed.join("<br>"), options);
  // Past the dense threshold the points draw on WebGL, all of them
  // (the identity lines are 2-point traces the layer leaves alone).
  return densify(fig, options);
}

export const qqPlot: GraphModule = {
  label: "QQ plot",
  family: "column",
  axes: () => ({ x: "range", y: "range" }),
  points: () => true,
  build,
};
