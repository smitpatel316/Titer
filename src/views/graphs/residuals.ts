// "Residual plot": how far each point lies from its data set's straight line (least squares,
// `fitLinear`, R's lm). Prism plots residuals four ways (Curve Fitting Guide, "Plotting
// residuals from multiple regression"): against the predicted Y value, against the predicted
// Y as absolute values (homoscedasticity), as a QQ plot of the actual residuals against
// the predicted ones, and against the row number. The pre-2.0.11 "Against X"
// mode is kept as a legacy value ("x") so files saved with it draw as before.
// A pattern (a curve, a funnel) says the
// line or its constant scatter doesn't fit. With unequal weighting Prism shows the
// weighted residual; this graph fits unweighted — the weights live in the analysis, not
// the table — so a weighted regression's plots here are its raw residuals.
import type { GraphOptions } from "../../store/types";
import type { GraphModule, GraphFigure } from ".";
import { splitXY, xyPoints, type Column } from "../../lib/dataset";
import { fitLinear, linearFitProblem } from "./regression-overlay";
import { addNote, INK, seriesMarker, xyLayout, type Paint } from "./plot-helpers";
import { qqTraces } from "./qq-plot";

/** Each Y data set's points (its replicates each): their X, their fitted
 *  (predicted) Y, their residuals on its line, and their row numbers
 *  (1-based, as Prism numbers its rows). */
export function residualsOf(columns: Column[]): {
  name: string;
  x: number[];
  predicted: number[];
  residuals: number[];
  rows: number[];
}[] {
  const { x, ys } = splitXY(columns);
  if (!x) return [];
  return ys.flatMap((set) => {
    const pairs = xyPoints(x, set);
    const fit = fitLinear(pairs.x, pairs.y, false);
    return fit
      ? [
          {
            name: set.name,
            x: pairs.x,
            predicted: pairs.x.map((xi) => fit.intercept + fit.slope * xi),
            residuals: pairs.y.map((y, i) => y - (fit.intercept + fit.slope * pairs.x[i])),
            rows: pairs.rows.map((r) => r + 1),
          },
        ]
      : [];
  });
}

/** Why each Y data set's line cannot be fitted — named on the figure (G-F8)
 *  instead of silently drawing nothing, with the same reasons the
 *  regression overlay reports for the same fit. */
function residualProblems(columns: Column[]): string[] {
  const { x, ys } = splitXY(columns);
  if (!x) return [];
  return ys.flatMap((set) => {
    const pairs = xyPoints(x, set);
    const reason = linearFitProblem(pairs.x, pairs.y, false);
    return reason ? [`Residual plot for “${set.name}” not drawn: ${reason}.`] : [];
  });
}

/** The line at 0, across the plot. */
const zeroLine = {
  type: "line",
  xref: "paper",
  x0: 0,
  x1: 1,
  yref: "y",
  y0: 0,
  y1: 0,
  line: { color: INK, width: 1, dash: "dot" },
};

function build(columns: Column[], given: GraphOptions, paint: Paint): GraphFigure {
  const options: GraphOptions = { ...given, yScale: "linear" };
  const sets = residualsOf(columns);
  const markers = (xs: (s: (typeof sets)[number]) => number[], ys: (s: (typeof sets)[number]) => number[]) =>
    sets.map((s, i) => ({
      type: "scatter",
      mode: "markers",
      name: s.name,
      x: xs(s),
      y: ys(s),
      marker: seriesMarker(paint, s.name, i),
      hoverinfo: "x+y",
    }));
  let data: unknown[];
  let layout: Record<string, unknown>;
  const mode = options.residualsAs;
  if (mode === "qq") {
    // Prism's QQ plot: the actual residuals on X, the predicted ones on Y.
    data = qqTraces(
      sets.map((s) => ({ name: s.name, values: s.residuals })),
      paint,
    );
    layout = xyLayout({ ...options, xScale: "linear" }, "Actual residual", sets.length, { yName: "Predicted residual" });
  } else if (mode === "homoscedasticity") {
    data = markers(
      (s) => s.predicted,
      (s) => s.residuals.map((r) => Math.abs(r)),
    );
    layout = xyLayout(options, "Predicted Y value", sets.length, { yName: "Absolute residual" });
    layout.shapes = [zeroLine];
  } else if (mode === "row") {
    data = markers(
      (s) => s.rows,
      (s) => s.residuals,
    );
    layout = xyLayout(options, "Row number", sets.length, { yName: "Residual" });
    layout.shapes = [zeroLine];
  } else if (mode === "x") {
    // Legacy (pre-2.0.11) "Against X": the table's X on X, the residual on Y.
    // Kept so files saved with it draw exactly as before; not offered in the UI.
    const xName = splitXY(columns).x?.name ?? "X";
    data = markers(
      (s) => s.x,
      (s) => s.residuals,
    );
    layout = xyLayout(options, xName, sets.length, { yName: "Residual" });
    layout.shapes = [zeroLine];
  } else {
    // "predicted": Prism's residual plot — the predicted Y on X, the residual on Y.
    data = markers(
      (s) => s.predicted,
      (s) => s.residuals,
    );
    layout = xyLayout(options, "Predicted Y value", sets.length, { yName: "Residual" });
    layout.shapes = [zeroLine];
  }
  const fig: GraphFigure = { data, layout };
  const failed = residualProblems(columns);
  if (failed.length) addNote(fig, failed.join("<br>"), options);
  return fig;
}

export const residuals: GraphModule = {
  label: "Residual plot",
  family: "xy",
  // Residuals lie either side of 0: no log scale on Y. The QQ plot's X is
  // the actual residuals and the row plot's X is a row number: linear too.
  // The predicted-Y X of the residual and homoscedasticity plots keeps a
  // scale, as does the legacy "x" mode's table X.
  axes: (options) => ({
    x: options.residualsAs === "qq" || options.residualsAs === "row" ? "range" : "scale",
    y: "range",
  }),
  points: () => true,
  build,
};
