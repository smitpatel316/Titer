// "Residual plot": how far each point lies from its data set's straight line (least squares,
// `fitLinear`, R's lm). Prism plots residuals four ways (Curve Fitting Guide, "Plotting
// residuals from multiple regression"): against the predicted Y value, against the predicted
// Y as absolute values (homoscedasticity), as a QQ plot of the actual residuals against
// the predicted ones, and against the row number. The pre-2.0.11 "Against X"
// mode is kept as a legacy value ("x") so files saved with it draw as before.
// A pattern (a curve, a funnel) says the
// line or its constant scatter doesn't fit. With unequal weighting Prism shows the
// weighted residual in all four plots ("If you choose unequal weighting, the
// residual plots all show the weighted residual, not the actual residual") —
// the raw residual divided by the weighting factor: for 1/Y² the residual
// divided by Y, for 1/Y by √Y, and so on, i.e. √w·e for the weight w. The
// weight here is taken at the observed value, matching R's `lm(weights = w)`
// and Titer's own weighted fit (`fitLinear`); Prism's nonlinear guide takes
// it at the curve's (predicted) Y instead — the two agree wherever the fit
// is close, and the observed-value weight is the one the fit minimized.
import type { GraphOptions, TableType } from "../../store/types";
import type { AnalysisResult, MultipleRegressionParams } from "../../stats/types";
import { fittedLinear } from "./observed-fitted";
import type { SummaryFormat } from "../../lib/summary-format";
import type { NonlinearWeightScheme } from "../../stats/types";
import type { GraphModule, GraphFigure } from ".";
import { splitXY, xyPoints, type Column } from "../../lib/dataset";
import { fitLinear, linearFitProblem, weightAt } from "./regression-overlay";
import { addNote, guideLine, INK, seriesMarker, xyLayout, type Paint } from "./plot-helpers";
import { densify } from "./dense-points";
import { qqTraces } from "./qq-plot";

/** Each Y data set's points (its replicates each): their X, their fitted
 *  (predicted) Y, their residuals on its line, and their row numbers
 *  (1-based, as Prism numbers its rows). With a weighting scheme the fit is
 *  weighted least squares and the residuals are the weighted ones (√w·e);
 *  "none" is the plain OLS fit and the raw residuals, as before. */
export function residualsOf(
  columns: Column[],
  weights: Exclude<NonlinearWeightScheme, "1/sd2"> = "none",
): {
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
    const fit = fitLinear(pairs.x, pairs.y, false, weights);
    return fit
      ? [
          {
            name: set.name,
            x: pairs.x,
            predicted: pairs.x.map((xi) => fit.intercept + fit.slope * xi),
            residuals: pairs.y.map((y, i) => {
              const raw = y - (fit.intercept + fit.slope * pairs.x[i]);
              if (weights === "none") return raw;
              // The fit exists, so every point carries a weight.
              return raw * Math.sqrt(weightAt(weights, pairs.x[i], y)!);
            }),
            rows: pairs.rows.map((r) => r + 1),
          },
        ]
      : [];
  });
}

/** Why each Y data set's line cannot be fitted — named on the figure (G-F8)
 *  instead of silently drawing nothing, with the same reasons the
 *  regression overlay reports for the same fit. */
function residualProblems(columns: Column[], weights: Exclude<NonlinearWeightScheme, "1/sd2">): string[] {
  const { x, ys } = splitXY(columns);
  if (!x) return [];
  return ys.flatMap((set) => {
    const pairs = xyPoints(x, set);
    const reason = linearFitProblem(pairs.x, pairs.y, false, weights);
    return reason ? [`Residual plot for “${set.name}” not drawn: ${reason}.`] : [];
  });
}

/** The line at 0, across the plot (its style: seq 726 guide options). */
const zeroLine = (options: GraphOptions) => ({
  type: "line",
  xref: "paper",
  x0: 0,
  x1: 1,
  yref: "y",
  y0: 0,
  y1: 0,
  line: guideLine(options, { color: INK, width: 1, dash: "dot" }),
});

function build(
  columns: Column[],
  given: GraphOptions,
  paint: Paint,
  _titles?: (string | null)[],
  _summary?: SummaryFormat,
  tableType?: TableType,
): GraphFigure {
  // A Multiple Variables table's residual plot is the linked multiple
  // regression's (Prism's "Residual plot"): the base builder draws only
  // the axes and addMlrResiduals overlays the points, exactly like
  // observed-fitted — fitting Y~X here would draw a different model.
  if (tableType === "multiple") {
    // Honor the selected diagnostic (CodeRabbit #560): the Style
    // panel offers all four modes on MV tables, so the axes follow
    // the mode addMlrResiduals will draw.
    const mode = given.residualsAs;
    const titles: Record<string, [string, string]> = {
      qq: ["Actual residual", "Predicted residual"],
      homoscedasticity: ["Predicted Y value", "Absolute residual"],
      row: ["Row number", "Residual"],
    };
    const [xName, yName] = titles[mode] ?? ["Predicted Y value", "Residual"];
    const layout = xyLayout(
      { ...given, yScale: "linear", ...(mode === "qq" || mode === "row" ? { xScale: "linear" as const } : {}) },
      xName,
      1,
      { yName },
    );
    if (mode !== "qq") layout.shapes = [zeroLine(given)];
    return { data: [], layout };
  }
  const options: GraphOptions = { ...given, yScale: "linear" };
  const sets = residualsOf(columns, options.residualsWeights ?? "none");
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
      options,
    );
    layout = xyLayout({ ...options, xScale: "linear" }, "Actual residual", sets.length, { yName: "Predicted residual" });
  } else if (mode === "homoscedasticity") {
    data = markers(
      (s) => s.predicted,
      (s) => s.residuals.map((r) => Math.abs(r)),
    );
    layout = xyLayout(options, "Predicted Y value", sets.length, { yName: "Absolute residual" });
    layout.shapes = [zeroLine(options)];
  } else if (mode === "row") {
    data = markers(
      (s) => s.rows,
      (s) => s.residuals,
    );
    layout = xyLayout(options, "Row number", sets.length, { yName: "Residual" });
    layout.shapes = [zeroLine(options)];
  } else if (mode === "x") {
    // Legacy (pre-2.0.11) "Against X": the table's X on X, the residual on Y.
    // Kept so files saved with it draw exactly as before; not offered in the UI.
    const xName = splitXY(columns).x?.name ?? "X";
    data = markers(
      (s) => s.x,
      (s) => s.residuals,
    );
    layout = xyLayout(options, xName, sets.length, { yName: "Residual" });
    layout.shapes = [zeroLine(options)];
  } else {
    // "predicted": Prism's residual plot — the predicted Y on X, the residual on Y.
    data = markers(
      (s) => s.predicted,
      (s) => s.residuals,
    );
    layout = xyLayout(options, "Predicted Y value", sets.length, { yName: "Residual" });
    layout.shapes = [zeroLine(options)];
  }
  const fig: GraphFigure = { data, layout };
  const failed = residualProblems(columns, options.residualsWeights ?? "none");
  if (failed.length) addNote(fig, failed.join("<br>"), options);
  // Past the dense threshold the points draw on WebGL, all of them
  // (the QQ mode's identity lines are 2-point traces left alone).
  return densify(fig, options);
}

/** Overlay a multiple linear regression's residuals against its
 *  predicted values (Prism's MLR "Residual plot"), from the same
 *  closed-form fitted values as the actual-vs-predicted graph. */
export function addMlrResiduals(
  fig: GraphFigure,
  columns: Column[],
  outcome: AnalysisResult,
  params: MultipleRegressionParams | undefined,
  paint: Paint,
  options: GraphOptions,
) {
  const points = fittedLinear(columns, outcome, params);
  if (!points?.length) return;
  const kept = points.filter((pt) => Number.isFinite(pt.observed) && Number.isFinite(pt.fitted));
  const dropped = points.length - kept.length;
  if (dropped > 0) {
    addNote(
      fig,
      `${dropped} row${dropped === 1 ? "" : "s"} omitted: the fitted value is not finite and cannot be drawn.`,
      options,
    );
  }
  if (!kept.length) return;
  const residuals = kept.map((pt) => pt.observed - pt.fitted);
  if (options.residualsAs === "qq") {
    fig.data = qqTraces([{ name: "Residual", values: residuals }], paint, options);
    return;
  }
  const xs =
    options.residualsAs === "row"
      ? kept.map((pt, i) => pt.row ?? i + 1)
      : kept.map((pt) => pt.fitted);
  const ys = options.residualsAs === "homoscedasticity" ? residuals.map((r) => Math.abs(r)) : residuals;
  fig.data.push({
    type: "scatter",
    mode: "markers",
    name: "Residual",
    x: xs,
    y: ys,
    marker: seriesMarker(paint, "Residual", 0),
    hoverinfo: "x+y",
    showlegend: false,
  });
  densify(fig, options);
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
