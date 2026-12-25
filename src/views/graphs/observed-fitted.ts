// "Observed vs fitted": the observed counts of a Multiple Variables table
// against the fitted counts of a sibling "Poisson regression" analysis
// (and, for a multiple linear regression, actual against predicted) —
// the same cached run the analysis view reads (see graph-view), evaluated
// here in plain TS from its coefficients (fitted = exp(b0 + b1·X1 + …)), so
// no second R call is needed. A dashed y = x identity line shows where the
// model fits: points far from it are the rows the model fits badly. Without
// a linked analysis the graph draws only its axes, and the Format panel says
// to run the analysis first — exactly like the forest plot (see forest-plot.ts).
import type { GraphOptions } from "../../store/types";
import type {
  AnalysisResult,
  MultipleLogisticRegressionParams,
  MultipleRegressionParams,
  PoissonRegressionParams,
} from "../../stats/types";
import type { Column } from "../../lib/dataset";
import { addNote, extent, GUIDE, type Paint, seriesMarker, XY_AXES, xyLayout } from "./plot-helpers";
import { densify } from "./dense-points";
import type { GraphFigure, GraphModule } from ".";

/** The one series this graph draws, as the Series section names it. */
export const OBSERVED_FITTED_SERIES = "Observed vs fitted";

/** One complete row: its observed count and the model's fitted count. */
export interface FittedPoint {
  observed: number;
  fitted: number;
  /** 1-based source row (residual-vs-row diagnostic). */
  row?: number;
}

/** One predictor term's per-row values, or null when the table holds no such
 *  column. A numeric predictor reads its column's numbers; a dummy-coded
 *  categorical term (`Variable[Level]`, how the multiple-logistic runner
 *  names its coefficients) reads 1 where the cell text is that level and 0
 *  where it holds another, blank where the cell is blank. */
function predictorByRow(
  columns: Column[],
  term: string,
  predictors?: string[],
): (number | null)[] | null {
  const dummy = /^(.+)\[(.+)\]$/.exec(term);
  const dummyValues = (): (number | null)[] | null => {
    if (!dummy) return null;
    const base = columns.find((c) => c.name === dummy[1]);
    if (!base) return null;
    return base.cells.map((c) => (c == null || c.trim() === "" ? null : c.trim() === dummy[2] ? 1 : 0));
  };
  // A selected categorical predictor's dummy term resolves from that
  // predictor even when an unselected numeric column happens to share
  // the term's name (`Group[1]` the column vs `Group[1]` the dummy).
  if (dummy && predictors?.includes(dummy[1])) {
    const values = dummyValues();
    if (values) return values;
  }
  const direct = columns.find((c) => c.name === term);
  if (direct) return direct.byRow;
  return dummyValues();
}

/** The linear predictor (b0 + Σ b·x) of every complete row of a result — the
 *  shared closed form behind both fitted counts (exp) and fitted
 *  probabilities (logistic). Predictor names come from the coefficients'
 *  terms (so a run whose wizard left `predictors` out still resolves); the
 *  dependent comes from the analysis's params. Null when the result has no
 *  usable coefficients, or the params don't name its columns. */
function linearPredictorPoints(
  columns: Column[],
  outcome: AnalysisResult,
  params: { dependent?: string; predictors?: string[] } | undefined,
): { observed: number; eta: number; row: number }[] | null {
  const coefficients = outcome.coefficients ?? [];
  const byTerm = new Map(coefficients.map((c) => [c.term, c.estimate]));
  const b0 = byTerm.get("Intercept");
  if (b0 == null || !Number.isFinite(b0)) return null;
  const predNames = coefficients.filter((c) => c.term !== "Intercept").map((c) => c.term);
  if (!predNames.length) return null;
  // Default dependent (CodeRabbit #560): an analysis created without
  // params runs with the runner's default — first eligible (non-label)
  // variable (selectPredictors) — so resolve it the same way instead
  // of drawing nothing.
  const dep =
    params?.dependent !== undefined
      ? columns.find((c) => c.name === params.dependent)
      : // Runner default is dataGroups()[0] non-label (sweep 174): a
        // leading empty/categorical-text column has no values and is
        // never the dependent — picking it drew nothing.
        columns.find((c) => c.variableType !== "label" && c.values.length > 0);
  if (!dep) return null;
  const preds = predNames.map((name) => predictorByRow(columns, name, params?.predictors));
  if (preds.some((c) => !c)) return null;
  const bs = predNames.map((name) => byTerm.get(name));
  if (bs.some((b) => b == null || !Number.isFinite(b))) return null;
  const points: { observed: number; eta: number; row: number }[] = [];
  for (let r = 0; r < dep.byRow.length; r++) {
    const observed = dep.byRow[r];
    if (observed == null) continue;
    let eta = b0;
    let complete = true;
    for (let j = 0; j < preds.length; j++) {
      const pv = preds[j];
      const v = pv ? pv[r] : null;
      if (v == null) {
        complete = false;
        break;
      }
      eta += (bs[j] as number) * v;
    }
    if (complete) points.push({ observed, eta, row: r + 1 });
  }
  return points;
}

/** The observed and fitted counts of a Poisson result's complete rows, from
 *  its coefficients — closed-form in TS (fitted = exp(linear predictor)), so
 *  the graph needs no second R round-trip. */
export function fittedCounts(
  columns: Column[],
  outcome: AnalysisResult,
  params: PoissonRegressionParams | undefined,
): FittedPoint[] | null {
  const points = linearPredictorPoints(columns, outcome, params);
  return points?.map((p) => ({ observed: p.observed, fitted: Math.exp(p.eta), row: p.row })) ?? null;
}

/** The observed outcomes and fitted probabilities of a multiple-logistic
 *  result's complete rows (seq 342): fitted = σ(linear predictor), computed
 *  in the overflow-safe form, so the same observed-vs-fitted graph can draw
 *  a logistic fit — points at observed 1 rising toward the y = x line as
 *  their probability approaches 1. */
export function fittedProbabilities(
  columns: Column[],
  outcome: AnalysisResult,
  params: MultipleLogisticRegressionParams | undefined,
): FittedPoint[] | null {
  const points = linearPredictorPoints(columns, outcome, params);
  return (
    points?.map((p) => ({
      observed: p.observed,
      fitted: p.eta >= 0 ? 1 / (1 + Math.exp(-p.eta)) : Math.exp(p.eta) / (1 + Math.exp(p.eta)),
      row: p.row,
    })) ?? null
  );
}

/** Draws the observed-vs-fitted points of a Poisson result, with the dashed
 *  y = x identity line through the data range (floored at 0 — counts can't be
 *  negative). No-op when the result has no fitted counts to draw. Rows whose
 *  fitted count overflowed are omitted with a note: exp() past ~709 comes
 *  back Infinity, and Plotly silently drops non-finite points from the trace
 *  (its numeric test fails Infinity), so the overflowed rows — the worst
 *  misfits, far above y = x — would vanish without a trace. Worse, the y = x
 *  line's range is taken over all points, so one Infinity stretches it to
 *  [0, Infinity] and the line vanishes too. The range below is therefore
 *  taken over the drawable points only. */
export function addObservedFitted(
  fig: GraphFigure,
  columns: Column[],
  outcome: AnalysisResult,
  params: PoissonRegressionParams | undefined,
  paint: Paint,
  options: GraphOptions,
) {
  drawFittedPoints(fig, fittedCounts(columns, outcome, params), paint, options, { floorAtZero: true, overflowNote: true });
}

/** Draws the observed-vs-fitted points of a multiple-logistic result
 *  (seq 342): observed 0/1 against fitted probabilities, same y = x guide.
 *  Probabilities come from the overflow-safe logistic form, so no point is
 *  ever non-finite and no overflow note is needed. */
export function addObservedFittedLogistic(
  fig: GraphFigure,
  columns: Column[],
  outcome: AnalysisResult,
  params: MultipleLogisticRegressionParams | undefined,
  paint: Paint,
  options: GraphOptions,
) {
  drawFittedPoints(fig, fittedProbabilities(columns, outcome, params), paint, options, { floorAtZero: true, overflowNote: false });
  // The base builder's count titles would mislabel probabilities: swap
  // the defaults for probability titles, leaving any typed or hidden
  // title (anything but the exact defaults) untouched.
  const retitle = (axis: "xaxis" | "yaxis", from: string, to: string) => {
    const a = fig.layout[axis] as { title?: { text?: string } } | undefined;
    if (a?.title?.text === from) a.title = { ...a.title, text: to };
  };
  retitle("xaxis", "Observed count", "Observed");
  retitle("yaxis", "Fitted count", "Fitted probability");
}

/** The observed and fitted values of a multiple linear regression
 *  result's complete rows (Prism's "Actual vs Predicted plot"):
 *  fitted is the linear predictor itself, closed-form from the
 *  coefficients like the Poisson/logistic readings. */
export function fittedLinear(
  columns: Column[],
  outcome: AnalysisResult,
  params: MultipleRegressionParams | undefined,
): FittedPoint[] | null {
  const points = linearPredictorPoints(columns, outcome, params);
  return points?.map((p) => ({ observed: p.observed, fitted: p.eta, row: p.row })) ?? null;
}

/** Draws the actual-vs-predicted points of a multiple linear
 *  regression result, same y = x guide; the base builder's count
 *  titles become value titles (a typed title stands). */
export function addObservedFittedLinear(
  fig: GraphFigure,
  columns: Column[],
  outcome: AnalysisResult,
  params: MultipleRegressionParams | undefined,
  paint: Paint,
  options: GraphOptions,
) {
  drawFittedPoints(fig, fittedLinear(columns, outcome, params), paint, options, { floorAtZero: false, overflowNote: false });
  const retitle = (axis: "xaxis" | "yaxis", from: string, to: string) => {
    const a = fig.layout[axis] as { title?: { text?: string } } | undefined;
    if (a?.title?.text === from) a.title = { ...a.title, text: to };
  };
  retitle("xaxis", "Observed count", "Actual");
  retitle("yaxis", "Fitted count", "Predicted");
}

function drawFittedPoints(
  fig: GraphFigure,
  points: FittedPoint[] | null,
  paint: Paint,
  options: GraphOptions,
  // floorAtZero: counts/probabilities can't be negative, so the identity
  // line starts at 0; a linear regression's actual/predicted values can,
  // and clipping its line at 0 hid the negative half (sweep 173 C3).
  { floorAtZero, overflowNote }: { floorAtZero: boolean; overflowNote: boolean },
) {
  if (!points?.length) return;
  // Keep only drawable points, so the range below is finite by construction,
  // and name how many rows were omitted on the figure — for every model,
  // not just Poisson: a non-finite fitted value vanishing silently
  // hides exactly the worst misfits (sweep 173 C3).
  const kept = points.filter((p) => Number.isFinite(p.observed) && Number.isFinite(p.fitted));
  const dropped = points.length - kept.length;
  if (dropped > 0) {
    addNote(
      fig,
      overflowNote
        ? `${dropped} row${dropped === 1 ? "" : "s"} omitted: the fitted count overflowed and cannot be drawn.`
        : `${dropped} row${dropped === 1 ? "" : "s"} omitted: the fitted value is not finite and cannot be drawn.`,
      options,
    );
  }
  if (!kept.length) return;
  const observed = kept.map((p) => p.observed);
  const fitted = kept.map((p) => p.fitted);
  const [lo, hi] = extent([...observed, ...fitted]);
  const pad = (hi - lo) * 0.05 || 1;
  const line: [number, number] = [floorAtZero ? Math.max(0, lo - pad) : lo - pad, hi + pad];
  fig.data = [
    {
      type: "scatter",
      mode: "lines",
      name: "y = x",
      x: line,
      y: line,
      line: { color: GUIDE, width: 1.5, dash: "dash" },
      hoverinfo: "skip",
      showlegend: false,
    },
    {
      type: "scatter",
      mode: "markers",
      name: OBSERVED_FITTED_SERIES,
      x: observed,
      y: fitted,
      marker: seriesMarker(paint, OBSERVED_FITTED_SERIES, 0),
      hoverinfo: "x+y",
      showlegend: false,
    },
  ];
  // Past the dense threshold the points draw on WebGL, all of them (the
  // y = x identity line is a 2-point trace the layer leaves alone).
  densify(fig, options);
}

function build(_columns: Column[], options: GraphOptions, _paint: Paint): GraphFigure {
  return { data: [], layout: xyLayout(options, "Observed count", 1, { yName: "Fitted count" }) };
}

export const observedFitted: GraphModule = {
  label: "Observed vs fitted",
  family: "multiple",
  axes: XY_AXES,
  points: () => true,
  build,
};
