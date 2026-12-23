// Nonlinear regression for an XY table — Prism's dose-response and standard curves, fitted by
// R: models linear in their parameters (line, semilog, polynomials) with lm(), the others
// (sigmoidal 3PL, 4PL and 5PL, hyperbola, exponential growth and decay, Michaelis-Menten)
// with nls(). Each model reports its coefficients with their 95% CI (asymptotic, as Prism's
// default), a goodness-of-fit block (R², df, sum of squares, Sy.x) and, where meaningful,
// derived quantities with their CI (EC50, Span, half-life…). A dose-response curve can be
// compared with another data set's: is the EC50 different, or does one curve fit both (the
// extra sum-of-squares F test). A standard curve interpolates its unknowns: the rows holding
// a Y but no X — with our band-inversion 95% CIs on the interpolated X (Prism reports them;
// upstream 1.0.7 has none). The fit itself lives in nonlinear-fit.ts, shared with the
// binding / enzyme-inhibition / global-fit runners.
import type {
  AnalysisOutcome,
  Column,
  InterpolatedRow,
  NonlinearRegressionParams,
  RegressionCoefficient,
  StatRow,
} from "../types";
import { missingColumn, rVec } from "../column/base";
import {
  NONLINEAR_CONVERGENCES,
  NONLINEAR_DIFFICULT_FIT_HANDLINGS,
  NONLINEAR_FIT_METHODS,
  routQError,
} from "../types";
import { lineEquation } from "../../lib/format";
import { maxOf, minOf } from "../../lib/summary";
import { datasetColumns, splitXY, xyDataSetAt, xyProblem, type DataSet } from "../../lib/dataset";
import { evalNamedVector, type RVector } from "../webr";
import { type Weights } from "./summaries";
import { rowName } from "../grouped/base";
import {
  applyFitOptions,
  applyAmbiguousFlags,
  applyUnstableFlags,
  ecAnything,
  fitEntries,
  fitError,
  fitModelSpec,
  isPolynomialModel,
  MODEL_LABEL,
  modelSpec,
  parseFit,
  prepareFit,
  addOmitted,
  NO_OMITTED,
  profileCiStatements,
  withNlsControl,
  type AppliedFitOptions,
  type DerivedRow,
  type FitOptions,
  type ModelSpec,
  type NonlinearFit,
} from "./nonlinear-fit";
// The overlay's closed-form evaluator, reused for a global fit's per-series
// R² (the fit and the overlay can never disagree). This closes an import
// cycle with fitted-curve.ts (it imports termLabel/positiveXOnly from here),
// which is safe: both sides only call across it inside function bodies,
// never at module top level.

export {
  MODEL_LABEL,
  R_ROUT_CURVE,
  aicc,
  invertMethod,
  invertModel,
  logYOnly,
  nestedPair,
  nonNegativeXOnly,
  positiveXOnly,
  positiveYOnly,
  termLabel,
  type InvertMethod,
} from "./nonlinear-helpers";
export { aiccComparisonTable, coefficientsForSet, compareManyModelsRCode } from "./nonlinear-global";
import {
  R_INTERP,
  assembleResult,
  cleanedDataTable,
  computeWeights,
  detectRoutOutliers,
  dontFitParsed,
  excludeRoutOutliers,
  fitRange,
  interpolationCode,
  isTwoSiteCompetition,
  labelFor,
  nlsControlOf,
  numericBounds,
  retryChain,
  summaryWeights,
  narrowToXY,
  type CurveOutlier,
} from "./nonlinear-helpers";
import { compareManyModels, compareModels, comparisonRCode, runGlobalNonlinear } from "./nonlinear-global";

export async function runNonlinearRegression(
  columnsIn: Column[],
  params: NonlinearRegressionParams | undefined,
  titles: (string | null)[] = [],
): Promise<AnalysisOutcome> {
  const model = params?.model;
  if (!model || !Object.hasOwn(MODEL_LABEL, model)) return { error: "Choose a standard curve to fit." };
  // v2 item 23: the user types their own equation.
  const isUserDefinedModel = model === "user-defined";

  // A Multiple Variables table names its X and Y variables (`x`, `y`): the fit runs on
  // those two columns alone, so the rest of the runner — built on splitXY's
  // first-column-is-X — works unchanged, interpolation included. Comparing data sets,
  // a global fit and several Y variables need the table's other Y series, so they are
  // refused here, plainly, instead of fitting the wrong columns.
  let columns = columnsIn;
  if (params?.x !== undefined) {
    const narrowed = narrowToXY(columns, params);
    if ("error" in narrowed) return narrowed;
    columns = narrowed;
  }

  const { x: xCol, ys: yCols } = splitXY(columns);
  // A Y data set's replicates pool (see datasetColumns): "Control" fits
  // "Control_1..3" together, as Prism does — an imported Prism analysis
  // names its data set, not a column. When the fit pins its Y by column
  // index (`yColumn`, the TITER-588 positional fix applied to the
  // nonlinear-regression branch), the set holding that column is the
  // fit's — a name alone can't tell two same-titled data sets apart.
  const yCol =
    params?.yColumn !== undefined
      ? xyDataSetAt(columns, params.yColumn, params.y)?.columns[0]
      : params?.y === undefined
        ? yCols[0]?.columns[0]
        : datasetColumns(yCols.flatMap((s) => s.columns), params.y)[0];
  if (!xCol || !yCol)
    return { error: xyProblem(columns, params?.y, params?.yColumn) ?? missingColumn(params?.y ?? "Y") };
  // Binding competition (plan 28): Fit Ki needs [L] and Kd (the
  // Cheng–Prusoff divisor 1 + [L]/Kd); the homologous model needs [L] (a
  // constant of its equation). Refuse before calling R — a missing constant
  // is a user-facing error, not an R crash. `fitKi` on any other model is
  // ignored (the wizard only offers it on competition fits).
  const isHomologous = model === "homologous-competition-logx";
  const wantsKi = params?.fitKi === true && (model === "inhibitor-3pl-logx" || isTwoSiteCompetition(model));
  const ligand = params?.ligandConcentration;
  const ligandKd = params?.ligandKd;
  const validPositive = (v: number | undefined) => v != null && Number.isFinite(v) && v > 0;
  if (isHomologous && !validPositive(ligand))
    return {
      error:
        "Enter the radioligand concentration [L] (greater than 0, in the same units as X) to fit the homologous competition model.",
    };
  if (wantsKi && (!validPositive(ligand) || !validPositive(ligandKd)))
    return {
      error:
        "Enter the radioligand concentration [L] and Kd (both greater than 0, in the same units as X) to calculate Ki — Ki = IC50 / (1 + [L]/Kd).",
    };
  const kiDivisor = wantsKi ? 1 + ligand! / ligandKd! : undefined;
  // The spec comes from the user's equation for a user-defined fit — a bad equation or
  // bad starting values are a user-facing error, not an R crash.
  let spec: ModelSpec;
  try {
    spec = modelSpec(model, {
      ...(kiDivisor != null ? { kiDivisor } : {}),
      ...(isHomologous ? { ligandConcentration: ligand } : {}),
      ...(isUserDefinedModel
        ? { customEquation: params?.customEquation, customParameters: params?.customParameters }
        : {}),
      ...(params?.centered === true ? { centered: true } : {}),
    });
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
  // Seq 201: centering only applies to polynomial fits (quadratic
  // through sextic) — any other model refuses it plainly.
  if (params?.centered === true && !isPolynomialModel(model))
    return {
      error: "Centering only applies to polynomial fits — choose a polynomial (quadratic through sextic) to center it.",
    };
  // A two-site fit that does not converge says so plainly (plan 28): the
  // likeliest cause is data with a single phase, not a numerical quirk.
  const twoSiteError: AnalysisOutcome = {
    error: "Two-site fit did not converge — try the one-site fit first, or check that the curve shows two clear phases.",
  };
  // ROUT (upstream 1.0.9): Q defaults to 1% — the wizard offers no Q, its
  // choice says "Q = 1%". A bad Q is refused before R runs.
  const useRout = params?.rout === true;
  const qPercent = params?.q ?? 1;
  if (useRout) {
    const qErr = routQError(qPercent);
    if (qErr) return { error: qErr };
  }

  // ── Plan 26 validation (all combinations refused up front, plainly) ──
  const weightsScheme = params?.weights ?? "none";
  const weightExponent = params?.weightExponent;
  const fixed = params?.fixed ?? {};
  const bounds = numericBounds(params?.bounds);
  const fixedNames = Object.keys(fixed);
  const boundNames = Object.keys(bounds);
  const fixedOriginLine = model === "line-through-origin" && fixedNames.length === 1 &&
    fixedNames[0] === "Slope" && boundNames.length === 0;
  for (const name of [...fixedNames, ...boundNames])
    if (!spec.terms.includes(name))
      return { error: `“${name}” is not a parameter of “${MODEL_LABEL[model]}”.` };
  for (const name of fixedNames)
    if (Object.hasOwn(bounds, name))
      return { error: `“${name}” cannot be both fixed and bounded — fix it or bound it, not both.` };
  for (const [name, [lo, hi]] of Object.entries(params?.bounds ?? {})) {
    if ((lo === null && hi === null) || (lo !== null && !Number.isFinite(lo)) || (hi !== null && !Number.isFinite(hi)))
      return { error: `“${name}” needs a finite lower or upper bound.` };
    if (!((lo ?? -Infinity) < (hi ?? Infinity)))
      return { error: `“${name}” bounds [${lo}, ${hi}]: the lower bound must be below the upper.` };
  }
  for (const [name, value] of Object.entries(fixed))
    if (!Number.isFinite(value)) return { error: `Fixed “${name}” must be a finite number.` };
  // Any ECx (upstream 1.1.0): a dose-response curve also reports its ECF
  // (`ecx` = F, in %: EC80…), with its CI by the delta method. Not when the
  // curves are being compared (upstream skips it there), and not when the
  // midpoint, Hill slope or asymmetry is fixed — `dl()` reads those from
  // the fit, and a fixed one is not in it.
  if (params?.ecx != null && params.compareWith === undefined && spec.dose) {
    const f = params.ecx;
    if (!(f >= 1 && f <= 99)) return { error: "ECx must be between 1 and 99%." };
    // Round 2 Issue 39: a two-site competition curve has two midpoints,
    // so ECx has no single closed form — ecAnything would index a
    // LogEC50/EC50 + HillSlope the fit does not have, and R dies with
    // "subscript out of bounds". Refuse it plainly; a homologous
    // competition curve has one midpoint (LogKd) and ecAnything handles it.
    if (isTwoSiteCompetition(model))
      return {
        error:
          "ECx isn't defined for a two-site competition curve — it has two midpoints (a high- and a low-affinity one), so there is no single X at F% response. Read each site's IC50 from the coefficients instead.",
      };
    const ecxBlocked = [spec.dose.midpoint, "HillSlope", "S"].some((t) => fixedNames.includes(t));
    if (!ecxBlocked) spec = { ...spec, derived: [...(spec.derived ?? []), ecAnything(model, f, params?.ligandConcentration)] };
  }
  // Seq 200: the fitting method — least squares, robust, or Poisson.
  // A bogus value (from MCP or a stored file) is refused, not defaulted.
  const fitMethod = params?.fitMethod ?? "least-squares";
  if (!(NONLINEAR_FIT_METHODS as readonly string[]).includes(fitMethod))
    return { error: "Choose a fitting method: least squares, robust, or Poisson." };
  // Round 2 Issue 38: Poisson weights by 1/fitted, but a log-Y model's
  // fitted values are log(Y) — 1/log(Y) is not a Poisson weight (and
  // goes negative when Y < 1). Refused up front, like the other
  // method combinations below; fitModelSpec refuses it too.
  if (fitMethod === "poisson" && spec.logY)
    return {
      error:
        "Poisson fitting isn't supported for a log-Y curve — its fitted values are log(Y), so the Poisson weights 1/fitted would be 1/log(Y), not 1/Y. Fit the curve on the raw Y scale instead.",
    };
  // Seq 323: difficult-fit handling — identify unstable parameters, or
  // neither. Seq 387: a third mode, identify ambiguous fits (Prism's
  // older method). A bogus value is refused, not defaulted.
  const difficultFitHandling = params?.difficultFitHandling ?? "unstable";
  if (!(NONLINEAR_DIFFICULT_FIT_HANDLINGS as readonly string[]).includes(difficultFitHandling))
    return {
      error: "Choose how difficult fits are handled: identify ambiguous fits, identify unstable parameters, or neither.",
    };
  const comparingModels = params?.compareModel !== undefined;
  if (comparingModels && params.compareModel === model)
    return { error: "Choose a different model to compare with." };
  if (comparingModels && !Object.hasOwn(MODEL_LABEL, params.compareModel!))
    return { error: "Choose a model to compare with." };
  const comparingSets = params?.compareWith !== undefined;
  const global = params?.globalY !== undefined && params.globalY.length > 0;
  if (comparingModels && comparingSets)
    return { error: "Compare with another model or another data set — not both at once." };
  if (comparingModels && (fixedNames.length || boundNames.length))
    return { error: "Fixed parameters and bounds can't be combined with comparing models — compare the unconstrained fits." };
  if (comparingModels && params?.interpolate)
    return { error: "Interpolation can't be combined with comparing models — fit the model first, then interpolate from it." };
  if (comparingModels && useRout)
    return { error: "ROUT can't be combined with comparing models yet — fit the model with ROUT first, then compare it with the other model." };
  // Seq 200: the robust/Poisson methods run through fitModelSpec's IRLS —
  // the model-comparison, two-data-set, global and interpolation paths
  // build their own R, so those combinations are refused plainly for now
  // (the single-fit and several-Y paths take the method).
  if (fitMethod !== "least-squares" && comparingModels)
    return { error: "The robust and Poisson fitting methods can't be combined with comparing models yet — fit the model on its own first." };
  if (fitMethod !== "least-squares" && comparingSets)
    return { error: "The robust and Poisson fitting methods can't be combined with comparing two data sets yet — fit each data set separately." };
  if (fitMethod !== "least-squares" && global)
    return { error: "The robust and Poisson fitting methods can't be combined with a global fit yet — fit each data set on its own first." };
  if (fitMethod !== "least-squares" && params?.interpolate)
    return { error: "The robust and Poisson fitting methods can't be combined with interpolation yet — fit the model first, then interpolate from it." };
  // Seq 705: profile CIs run on the single/several-Y and interpolation
  // paths; comparison and global fits build their own R and keep Wald,
  // so the combination is refused rather than silently downgraded.
  if (params?.ciMethod === "profile" && (comparingModels || comparingSets || global))
    return { error: "Profile-likelihood confidence intervals can't be combined with comparing models, comparing two data sets, or a global fit yet — fit the curve on its own for profile intervals." };
  if (global && comparingSets)
    return { error: "A global fit can't be combined with comparing two data sets — the global fit already fits them together." };
  if (comparingModels && global)
    return { error: "A global fit can't be combined with comparing two models — fit the model globally first, then compare it with the other model." };
  // Parity2 curve-fitting: several candidate models compared by AICc in
  // one table. Same refusals as the pairwise comparison, plus its own.
  const comparingMany = params?.compareModels !== undefined;
  if (comparingMany) {
    const list = params!.compareModels!;
    if (!Array.isArray(list) || list.length === 0)
      return { error: "Choose at least one model to compare with — or fit this model only." };
    if (new Set(list).size !== list.length)
      return { error: "Each model can appear once in a model comparison." };
    for (const m of list) {
      if (!Object.hasOwn(MODEL_LABEL, m)) return { error: `“${m}” is not a model that can be fitted.` };
      if (m === model) return { error: "Choose models different from the primary model to compare with." };
      if (m === "user-defined")
        return { error: "A user-defined equation can't be a comparison model yet — compare built-in models, or fit the equation on its own." };
    }
    if (isUserDefinedModel)
      return { error: "Comparing models can't be combined with a user-defined equation yet — fit the equation on its own first." };
    if (comparingModels)
      return { error: "Compare with one other model (compareModel) or several (compareModels) — not both at once." };
    if (comparingSets)
      return { error: "Compare with other models or another data set — not both at once." };
    if (global)
      return { error: "A global fit can't be combined with comparing models — fit the model globally first, then compare it with the other models." };
    if (fixedNames.length || boundNames.length)
      return { error: "Fixed parameters and bounds can't be combined with comparing models — compare the unconstrained fits." };
    if (params?.interpolate)
      return { error: "Interpolation can't be combined with comparing models — fit the model first, then interpolate from it." };
    if (useRout)
      return { error: "ROUT can't be combined with comparing models yet — fit the model with ROUT first, then compare it with the other models." };
    if (fitMethod !== "least-squares")
      return { error: "The robust and Poisson fitting methods can't be combined with comparing models yet — fit the model on its own first." };
    // Sweep 128: the seq-705 profile refusal above names the pairwise
    // comparison but not this several-model one (declared after it), so
    // profile + compareModels silently downgraded to Wald. Refuse here
    // too, with the same words.
    if (params?.ciMethod === "profile")
      return { error: "Profile-likelihood confidence intervals can't be combined with comparing models, comparing two data sets, or a global fit yet — fit the curve on its own for profile intervals." };
  }
  if (global && params?.interpolate)
    return { error: "Interpolation can't be combined with a global fit — fit one curve first, then interpolate from it." };
  if (params?.interpolate && spec.logY)
    return {
      error:
        "Interpolation isn't supported for a log-Y curve — its fit is on log(Y), so the interpolated X would be read off the wrong scale. Fit the curve, then read X off the fitted line.",
    };
  if (global && weightsScheme !== "none")
    return { error: "Weighting can't be combined with a global fit yet." };
  if (global && spec.kind === "lm")
    return { error: "Global fitting is only supported for nonlinear (nls) curves, not for line/polynomial fits." };
  if ((fixedNames.length || boundNames.length) && spec.kind === "lm" && !fixedOriginLine)
    return { error: "Fixing or bounding parameters is only supported for nonlinear (nls) curves, not for line/polynomial fits." };
  if (comparingSets && (weightsScheme !== "none" || fixedNames.length || boundNames.length))
    return { error: "Weighting, fixed parameters and bounds can't be combined with comparing two data sets yet — fit each data set separately." };
  // ── Upstream 1.1.3: tables of summaries ──
  // A table can hold each data set's mean, SD (or SEM) and N: the fit runs
  // on the means, each weighted by its N, with the scatter around them
  // added to its sum of squares and degrees of freedom
  // (stats/xy/summaries.ts) — what the same test gives on the values.
  // ROUT needs the values themselves, and so do the robust/Poisson methods,
  // the "don't fit" initial-values curve and the global / model-comparison
  // paths (Titer-only fits with no upstream summary form); a user's own
  // weights would fight the Ns.
  const summaries = columns.some((c) => c.spread);
  if (summaries && useRout)
    return {
      error:
        "Finding outliers needs the values themselves: a table of summaries holds each data set's mean, SD and N.",
    };
  if (summaries && fitMethod !== "least-squares")
    return {
      error:
        "Robust and Poisson fitting need the values themselves: a table of summaries holds each data set's mean, SD and N.",
    };
  if (summaries && weightsScheme !== "none")
    return { error: "Weighting can't be combined with a table of summaries — its means are already weighted by their N." };
  if (summaries && global)
    return { error: "A global fit can't be combined with a table of summaries yet — fit each data set on its own first." };
  if (summaries && comparingModels)
    return { error: "Comparing models can't be combined with a table of summaries yet — fit each model on its own first." };
  if (summaries && comparingMany)
    return { error: "Comparing models can't be combined with a table of summaries yet — fit each model on its own first." };
  if (summaries && params?.dontFit === true)
    return { error: "Plotting the initial-values curve isn't supported for a table of summaries — fit the curve instead." };
  // A log-Y curve fits log(Y), so its residuals and total sum of squares
  // are on the log scale — but a table of summaries' scatter, Σ(N−1)·SD²,
  // is on the raw Y scale, and the summaries fit adds it to both (see
  // fitSummaryStatements). Mixing the scales makes Sy.x, R² and every
  // standard error wrong, so the combination is refused up front.
  if (summaries && spec.logY)
    return {
      error:
        "A log-Y curve can't be fitted on a table of summaries — the summaries' scatter is on the raw Y scale while the fit is on log(Y), so the sums of squares would mix scales. Fit the curve on the values themselves instead.",
    };
  // ── Seq 200 validation: convergence + max iterations, 1/Y^K, replicates,
  // cleaned data, don't fit — all refused up front, plainly. ──
  const replicates = params?.replicates ?? "each";
  if (replicates !== "each" && replicates !== "means")
    return {
      error: "Choose how replicates are fitted: each replicate as its own point, or the mean of the replicates.",
    };
  const maxIterations = params?.maxIterations ?? 200;
  if (!Number.isInteger(maxIterations) || maxIterations < 1)
    return { error: "Maximum iterations must be a whole number of at least 1." };
  if (maxIterations > 100000) return { error: "Maximum iterations must be no more than 100000." };
  const convergence = params?.convergence ?? "medium";
  if (!(NONLINEAR_CONVERGENCES as readonly string[]).includes(convergence))
    return { error: "Choose a convergence criteria: quick, medium, or strict." };
  const nlsControl = nlsControlOf(params);
  if (weightsScheme === "1/yk" && (weightExponent == null || !Number.isFinite(weightExponent) || weightExponent <= 0))
    return { error: "Weighting by 1/Y^K needs the exponent K (greater than 0)." };
  if (weightsScheme !== "1/yk" && weightExponent != null)
    return { error: "The weighting exponent K only applies to 1/Y^K weighting." };
  const cleanedData = params?.cleanedData === true;
  if (cleanedData && !useRout)
    return { error: "The cleaned-data table needs ROUT — it is the fitted data with ROUT's outliers removed." };
  if (cleanedData && global)
    return { error: "The cleaned-data table can't be combined with a global fit yet — fit each data set on its own first." };
  const dontFit = params?.dontFit === true;
  if (dontFit) {
    if (spec.kind === "lm")
      return {
        error: `“${MODEL_LABEL[model]}” has no initial values to plot — it is fitted directly, so there is no initial-values curve.`,
      };
    if (weightsScheme !== "none")
      return { error: "“Don't fit” plots the plain initial-values curve — it can't be combined with weighting." };
    if (comparingModels || comparingMany || comparingSets || global || params?.interpolate || useRout)
      return {
        error:
          "“Don't fit” plots one curve from its initial values — it can't be combined with comparing, a global fit, interpolation, or ROUT.",
      };
    if (fixedNames.length || boundNames.length)
      return { error: "“Don't fit” plots the curve from the initial values — fixed parameters and bounds don't apply to it." };
    if (fitMethod !== "least-squares")
      return { error: "“Don't fit” plots the plain initial-values curve — it can't be combined with a robust or Poisson fit." };
    if (params?.ecx != null)
      return { error: "“Don't fit” plots the curve from the initial values — there is no fitted ECx to report." };
  }
  // A non-default convergence control rewrites the spec's nls.control
  // calls (see withNlsControl); the default keeps byte-identical R.
  if (nlsControl) spec = withNlsControl(spec, nlsControl);
  // v2 item 23: a user-defined equation fits on its own for now — the comparison and
  // global paths build their specs from curated models, and cannot build one from an
  // equation yet. Each refusal names what to do instead.
  if (isUserDefinedModel && comparingModels)
    return { error: "Comparing models can't be combined with a user-defined equation yet — fit the equation on its own first." };
  if (comparingModels && params.compareModel === "user-defined")
    return { error: "A user-defined equation can't be the comparison model yet — compare two built-in models, or fit the equation on its own." };
  if (isUserDefinedModel && comparingSets)
    return { error: "Comparing two data sets' curves can't be combined with a user-defined equation yet — fit each data set on its own first." };
  if (isUserDefinedModel && global)
    return { error: "A global fit can't be combined with a user-defined equation yet — fit each data set on its own first." };
  if (global) {
    for (const name of params.globalY!) {
      if (name === yCol.name) return { error: `“${name}” is already the fitted data set — pick other Y data sets for the global fit.` };
      if (!yCols.some((c) => c.name === name)) return { error: xyProblem(columns, name)! };
    }
    if (new Set(params.globalY!).size !== params.globalY!.length)
      return { error: "Each Y data set can appear once in a global fit." };
    for (const p of params.sharedParams ?? [])
      if (!spec.terms.includes(p)) return { error: `“${p}” is not a parameter of “${MODEL_LABEL[model]}”.` };
  }

  // Several Y data sets fitted, each on its own (`params.ys`, the type's
  // promise — the wizard's "which Y data sets" answer): one fit per set,
  // coefficients named after their set ("Control — Bottom", the comparison
  // path's convention, so the overlays draw each one's curve), fit rows one
  // value per set. A comparison, a global fit, a model comparison or
  // interpolation cannot combine with it — those take one set (or their own
  // branch) and would silently fit only the first.
  const multiYs = params?.ys !== undefined && params.ys.length > 1;
  if (multiYs) {
    if (comparingSets || comparingModels || comparingMany || global || params?.interpolate)
      return {
        error:
          "Fitting several Y data sets cannot be combined with comparing data sets or models, a global fit, or interpolation — fit one data set for those, or fit each data set separately.",
      };
    if (new Set(params.ys!).size !== params.ys!.length)
      return { error: "Each Y data set can be fitted once — pick each data set at most once." };
    const yColsAll = yCols.flatMap((s) => s.columns);
    const multiSets: { name: string; xs: number[]; ys: number[]; rows: number[]; columns: string[] }[] = [];
    const multiParsed: {
      coefficients: RegressionCoefficient[];
      derived: DerivedRow[];
      stats: StatRow[];
      hessianCondition?: number;
    }[] = [];
    const multiYCols: Column[] = [];
    const routOutliers: CurveOutlier[] = [];
    let anyRetried = false;
    let retryMethod: string | undefined;
    let multiRangeExcluded = 0;
    let multiOmitted = NO_OMITTED;
    // Seq 200: the fitted sets BEFORE ROUT — the cleaned-data table's rows.
    const multiPreRout: { yCol: Column; xs: number[]; ys: number[]; rows: number[]; columns: string[] }[] = [];
    for (const name of params.ys!) {
      let prep = prepareFit(columns, name, model, fixedNames.length, spec, fitRange(params), undefined, replicates);
      if ("error" in prep) return prep;
      multiRangeExcluded += prep.rangeExcluded;
      multiOmitted = addOmitted(multiOmitted, prep.omitted);
      // Seq 200: 1/Y^K takes its exponent; fitting means takes the set's
      // own columns for the 1/SD² spread (not the whole table's).
      const setCols = datasetColumns(yColsAll, name);
      const wr = computeWeights(weightsScheme, prep, yColsAll, weightExponent, replicates === "means" ? setCols : undefined);
      if ("error" in wr) return wr;
      // A table of summaries fits its means, each weighted by its N.
      const set = yCols.find((s) => s.name === name);
      const sw = summaries && set ? summaryWeights(set, xCol, prep.rows) : undefined;
      if (sw && "error" in sw) return sw;
      if (summaries && !sw) return { error: `No data set “${name}” to fit.` };
      let setFitOpts: FitOptions = {
        ...(sw ? { weights: sw.w, summaryE: sw.e } : wr.weights ? { weights: wr.weights } : {}),
        ...(fixedNames.length ? { fixed } : {}),
        ...(boundNames.length ? { bounds } : {}),
        ...(fitMethod !== "least-squares" ? { fitMethod } : {}),
        ...(difficultFitHandling !== "unstable" ? { difficultFitHandling } : {}),
        ...(params?.ciMethod === "profile" ? { ciMethod: "profile" as const } : {}),
      };
      let applied: AppliedFitOptions;
      try {
        applied = applyFitOptions(spec, setFitOpts);
      } catch (err) {
        return { error: err instanceof Error ? err.message : String(err) };
      }
      // Seq 200: the pre-ROUT prep is the cleaned-data table's row source.
      multiPreRout.push(prep);
      if (useRout) {
        const problem = spec.fitProblem?.(prep.xs, prep.ys, setFitOpts);
        if (problem) return { error: `“${name}”: ${problem}` };
        let det: { out: boolean[] };
        try {
          det = await detectRoutOutliers(prep.xs, prep.ys, applied.spec, applied.extraAssignments, qPercent);
        } catch (err) {
          return { error: err instanceof Error ? err.message : String(err) };
        }
        const { kept, outliers } = excludeRoutOutliers(prep, det.out, name, titles);
        if (kept.xs.length < applied.spec.terms.length + 1)
          return {
            error:
              `ROUT (Q = ${qPercent}%) left only ${kept.xs.length} points in “${name}” — too few to fit this curve; try a larger Q, or fit every point.`,
          };
        prep = { ...prep, xs: kept.xs, ys: kept.ys, rows: kept.rows, columns: kept.columns };
        routOutliers.push(...outliers);
        if (wr.weights) {
          setFitOpts = { ...setFitOpts, weights: wr.weights.filter((_, i) => !det.out[i]) };
          try {
            applied = applyFitOptions(spec, setFitOpts);
          } catch (err) {
            return { error: err instanceof Error ? err.message : String(err) };
          }
        }
      }
      // Seq 200: Poisson fitting needs counts — checked on the fitted
      // values (post-ROUT), not the raw column.
      if (fitMethod === "poisson" && prep.ys.some((y) => y < 0))
        return { error: "Poisson fitting needs counts — all Y values must be 0 or more." };
      let fitted: NonlinearFit;
      // Seq 200: "don't fit" plots the initial-values curve — no nls call.
      if (dontFit) {
        const df = await dontFitParsed(model, spec, prep.xs, prep.ys, params);
        if ("error" in df) return { error: `“${name}”: ${df.error}` };
        fitted = { coefficients: df.coefficients, derived: df.derived, stats: df.stats, rCode: "" };
      } else
        try {
          fitted = await fitModelSpec(prep.xs, prep.ys, spec, "", labelFor(model), setFitOpts);
        } catch (err) {
          if (isTwoSiteCompetition(model)) return twoSiteError;
          const failed = fitError(err, model);
          return { error: `“${name}”: ${"error" in failed ? failed.error : "could not be fitted."}` };
        }
      if (fitted.retried) {
        anyRetried = true;
        retryMethod = fitted.retryMethod;
      }
      // Fixed parameters are not in the fit — report them as coefficient
      // rows with no standard error (the single-fit path's precedent).
      for (const fixedName of fixedNames)
        fitted.coefficients.push({
          term: labelFor(model)(fixedName),
          estimate: fixed[fixedName]!,
          stdError: null,
          t: null,
          p: null,
          low: null,
          high: null,
        });
      // Coefficients name their set, so the overlays draw each one's curve.
      fitted.coefficients.forEach((c) => {
        c.term = `${name} — ${c.term}`;
      });
      multiSets.push({ name, xs: prep.xs, ys: prep.ys, rows: prep.rows, columns: prep.columns });
      multiParsed.push({
        coefficients: fitted.coefficients,
        derived: fitted.derived,
        stats: fitted.stats,
        ...(fitted.hessianCondition != null ? { hessianCondition: fitted.hessianCondition } : {}),
      });
      multiYCols.push(prep.yCol);
    }
    return assembleResult(
      model,
      spec,
      xCol,
      multiYCols[0],
      multiYCols[1],
      multiSets,
      multiParsed,
      [],
      [],
      titles,
      { xs: multiSets[0].xs, ys: multiSets[0].ys, rangeExcluded: multiRangeExcluded, omitted: multiOmitted },
      anyRetried || undefined,
      retryMethod,
      params,
      [],
      "",
      false,
      useRout ? { outliers: routOutliers, q: qPercent } : undefined,
      false,
      cleanedData && useRout
        ? { table: cleanedDataTable(xCol, multiPreRout, new Set(routOutliers.map((o) => o.key)), titles) }
        : undefined,
      summaries
        ? params.ys!.map((n) => yCols.find((s) => s.name === n)).filter((d): d is DataSet => !!d)
        : undefined,
    );
  }

  const other = comparingSets ? yCols.find((c) => c.name === params.compareWith)?.columns[0] : undefined;
  if (comparingSets && !other) return { error: xyProblem(columns, params.compareWith)! };
  if (other && !spec.dose) return { error: "Only dose-response curves can be compared." };

  let first = prepareFit(columns, params?.y, model, fixedNames.length, spec, fitRange(params), params?.yColumn, replicates);
  if ("error" in first) return first;
  if (fixedOriginLine) {
    if (weightsScheme !== "none" || fitMethod !== "least-squares" || comparingModels || other ||
        params?.interpolate || useRout || params?.ys?.length) {
      return { error: "Evaluate the fixed line on its own with ordinary least squares." };
    }
    const slope = fixed.Slope;
    const { xs, ys } = first;
    const sse = ys.reduce((sum, y, i) => sum + (y - slope * xs[i]) ** 2, 0);
    return {
      testType: "nonlinear-regression",
      subtitle: MODEL_LABEL[model],
      stats: [{ label: "Sum of squares", value: sse }, { label: "Data points", value: xs.length }],
      coefficients: [{ term: "Slope", estimate: slope, stdError: null, t: null, p: null, low: null, high: null }],
      groups: [],
      equation: lineEquation(slope, 0),
      notes: "The line passes through the origin with the specified slope. No parameters were estimated.",
    };
  }
  // Weighting needs the fitted points (and, for 1/SD², their rows). Seq
  // 200: 1/Y^K takes its exponent; fitting means takes the fitted set's
  // own columns for the 1/SD² spread (not the whole table's).
  const firstSetCols = datasetColumns(
    yCols.flatMap((s) => s.columns),
    first.yCol.name,
  );
  const weightResult = computeWeights(
    weightsScheme,
    first,
    yCols.flatMap((s) => s.columns),
    weightExponent,
    replicates === "means" ? firstSetCols : undefined,
  );
  if ("error" in weightResult) return weightResult;
  let weights = weightResult.weights;
  let fitOpts: FitOptions = {
    ...(weights ? { weights } : {}),
    ...(fixedNames.length ? { fixed } : {}),
    ...(boundNames.length ? { bounds } : {}),
    ...(fitMethod !== "least-squares" ? { fitMethod } : {}),
    ...(difficultFitHandling !== "unstable" ? { difficultFitHandling } : {}),
    ...(params?.ciMethod === "profile" ? { ciMethod: "profile" as const } : {}),
  };
  // A table of summaries fits its means, each weighted by its N.
  let summaryE: [number, number] | undefined;
  if (summaries) {
    // Hoisted: `first` is reassigned by ROUT below, so a closure over it
    // loses the error narrowing.
    const firstName = first.yCol.name;
    const firstSet = yCols.find((s) => s.name === firstName);
    const sw = firstSet ? summaryWeights(firstSet, xCol, first.rows) : { error: `No data set “${firstName}” to fit.` };
    if ("error" in sw) return sw;
    weights = sw.w;
    summaryE = sw.e;
    fitOpts = { ...fitOpts, weights, summaryE };
  }
  let effSpec: ModelSpec;
  let extraAssignments = "";
  try {
    const applied = applyFitOptions(spec, fitOpts);
    effSpec = applied.spec;
    extraAssignments = applied.extraAssignments;
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }

  // The global fit is its own branch (one stacked nls call, not the
  // single-curve paths below) — it filters its own series, first included.
  if (global)
    return runGlobalNonlinear(columns, params, model, spec, first, xCol, useRout ? { q: qPercent, titles } : undefined);

  // Comparing two models on the same data (plan 26's `compareModel` — the
  // plan's `compareWith` name is already the other data set's column).
  if (comparingModels) return compareModels(params, model, spec, first, xCol, weights, titles, columns);

  // Parity2 curve-fitting: several candidate models on the same data,
  // compared by AICc / ΔAICc / Akaike weights in one table.
  if (comparingMany) return compareManyModels(params, model, spec, first, xCol, weights, titles, columns);

  // ROUT (upstream 1.0.9): the first set's outliers found, then left out of
  // its fit. Detection runs on the unfiltered points with the effective spec
  // (weights included), so the weights are re-subset to the kept points and
  // the effective spec rebuilt on them. Seq 200: the pre-ROUT prep is the
  // cleaned-data table's row source.
  const firstPreRout = first;
  const routOutliers: CurveOutlier[] = [];
  if (useRout) {
    const problem = spec.fitProblem?.(first.xs, first.ys, fitOpts);
    if (problem) return { error: problem };
    let det: { out: boolean[] };
    try {
      det = await detectRoutOutliers(first.xs, first.ys, effSpec, extraAssignments, qPercent);
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) };
    }
    const { kept, outliers } = excludeRoutOutliers(first, det.out, first.yCol.name, titles);
    if (kept.xs.length < effSpec.terms.length + 1)
      return {
        error:
          `ROUT (Q = ${qPercent}%) left only ${kept.xs.length} points in “${first.yCol.name}” — too few to fit this curve; try a larger Q, or fit every point.`,
      };
    first = { ...first, xs: kept.xs, ys: kept.ys, rows: kept.rows, columns: kept.columns };
    routOutliers.push(...outliers);
    if (weights) {
      weights = weights.filter((_, i) => !det.out[i]);
      fitOpts = { ...fitOpts, weights };
      try {
        const applied = applyFitOptions(spec, fitOpts);
        effSpec = applied.spec;
        extraAssignments = applied.extraAssignments;
      } catch (err) {
        return { error: err instanceof Error ? err.message : String(err) };
      }
    }
  }

  let second: { xs: number[]; ys: number[]; rows: number[]; columns: string[] } | undefined;
  let secondRangeExcluded = 0;
  let secondOmitted = NO_OMITTED;
  // Seq 200: the second set's pre-ROUT prep — the cleaned-data table's rows.
  let secondPreRout: { yCol: Column; xs: number[]; ys: number[]; rows: number[]; columns: string[] } | undefined;
  if (other) {
    const p = prepareFit(columns, params.compareWith, model, 0, undefined, fitRange(params), undefined, replicates);
    if ("error" in p) return p;
    secondRangeExcluded = p.rangeExcluded;
    secondOmitted = p.omitted;
    secondPreRout = p;
    // ROUT: the second set's outliers found on its own fit, then left out —
    // a comparison refuses weights/fixed/bounds, so the plain spec fits it.
    if (useRout) {
      let det: { out: boolean[] };
      try {
        det = await detectRoutOutliers(p.xs, p.ys, spec, "", qPercent);
      } catch (err) {
        return { error: err instanceof Error ? err.message : String(err) };
      }
      const { kept, outliers } = excludeRoutOutliers(p, det.out, params.compareWith!, titles);
      if (kept.xs.length < spec.terms.length + 1)
        return {
          error:
            `ROUT (Q = ${qPercent}%) left only ${kept.xs.length} points in “${params.compareWith}” — too few to fit this curve; try a larger Q, or fit every point.`,
        };
      second = kept;
      routOutliers.push(...outliers);
    } else {
      second = p;
    }
  }
  // The sets' names are the data sets' (prepareFit's pooled column carries
  // the set's name; a replicate column's own name would misname it).
  const sets = [
    { name: first.yCol.name, xs: first.xs, ys: first.ys },
    ...(second && other ? [{ name: params.compareWith!, xs: second.xs, ys: second.ys }] : []),
  ];
  // The fitted sets, for the groups' descriptives on a table of summaries.
  const summarySets = summaries
    ? sets.map((s) => yCols.find((d) => d.name === s.name)).filter((d): d is DataSet => !!d)
    : undefined;

  // The unknowns: the rows holding a Y but no X. A log X's is given as a concentration too.
  // The fitted data set's columns (its replicates, when it has them): an
  // unknown's Y is its row's mean across the set's replicates, as Prism
  // reads an unknown off the mean — and the groups describe the pooled set,
  // not one replicate column.
  const ySetCols = yCols.find((s) => s.name === first.yCol.name)?.columns ?? [yCol];
  const pooledY: Column = { ...yCol, name: first.yCol.name, values: ySetCols.flatMap((c) => c.values) };
  const unknowns =
    params?.interpolate && !other
      ? [...new Set(ySetCols.flatMap((c) => c.rows))].sort((a, b) => a - b).filter((r) => xCol.byRow[r] == null)
      : [];
  const unknownY = unknowns.map((r) => {
    const vals = ySetCols.flatMap((c) => (c.byRow[r] == null ? [] : [c.byRow[r]!]));
    return vals.reduce((s, v) => s + v, 0) / vals.length;
  });
  const logX = model.endsWith("-logx");
  const [lo, hi] = [minOf(first.xs), maxOf(first.xs)];
  const rout = useRout ? { outliers: routOutliers, q: qPercent } : undefined;
  // Seq 200: the cleaned-data table — the fitted sets before ROUT, with
  // ROUT's outliers blanked. The comparison path's second set joins it.
  const cleanedTable =
    cleanedData && useRout
      ? {
          table: cleanedDataTable(
            xCol,
            [firstPreRout, ...(secondPreRout ? [secondPreRout] : [])],
            new Set(routOutliers.map((o) => o.key)),
            titles,
          ),
        }
      : undefined;

  let v: RVector;
  let retried: boolean | undefined;
  let retryMethod: string | undefined;
  // A comparison's sets' summary weights (set below, read by the parse).
  let sw0: Weights | undefined;
  let sw1: Weights | undefined;
  if (other && second) {
    for (const set of sets) {
      const problem = spec.fitProblem?.(set.xs, set.ys, {});
      if (problem) return { error: `“${set.name}”: ${problem}` };
    }
    // A table of summaries compares its means, each weighted by its N.
    if (summaries) {
      const set0 = yCols.find((s) => s.name === first.yCol.name);
      const w0r = set0 ? summaryWeights(set0, xCol, first.rows) : { error: `No data set “${first.yCol.name}” to fit.` };
      if ("error" in w0r) return w0r;
      sw0 = w0r;
      const set1 = yCols.find((s) => s.name === params.compareWith);
      const w1r = set1 ? summaryWeights(set1, xCol, second.rows) : { error: `No data set “${params.compareWith}” to fit.` };
      if ("error" in w1r) return w1r;
      sw1 = w1r;
    }
    const rCode = comparisonRCode(spec, first, second, params.compare ?? "ec50", sw0, sw1);
    try {
      v = await evalNamedVector(rCode);
    } catch (err) {
      // R found no best fit (nls stops on its own terms): said plainly, with the likeliest reason.
      if (isTwoSiteCompetition(model)) return twoSiteError;
      if (String(err).includes("shared midpoint")) {
        const midpoint = spec.dose!.midpoint.replace(/^Log/, "");
        return {
          error:
            `These two curves can't be fitted with one ${midpoint}: they are too far apart, or their slopes too ` +
            `different. Ask whether one curve fits both instead, or compare them with a standard-slope (3PL) model.`,
        };
      }
      const logHint = model.endsWith("-logx")
        ? " This model takes X as log(concentration): if X holds concentrations, choose one where X is concentration."
        : "";
      return {
        error: `This curve could not be fitted to these data: they may not follow its shape.${logHint} Try another model or Y data set.`,
      };
    }
  } else if (unknowns.length) {
    const problem = spec.fitProblem?.(first.xs, first.ys, fitOpts);
    if (problem) return { error: problem };
    // The whole vectors go in, names intact: re-tagging one element
    // (`ix_0=ix[1]`) would paste R's names together ("ix_0.ix_0") and the
    // lookup below would find nothing — upstream passes `ix` whole and
    // renames the concentration vector with sub(), and the CI vectors
    // (li/hi, built unnamed by interpolationCode) are named the same way.
    const interpNames =
      `ix` +
      (logX ? `,setNames(10^ix,sub("ix","ic",names(ix)))` : "") +
      `,setNames(li,sub("ix","il",names(ix))),setNames(hi,sub("ix","ih",names(ix)))`;
    // The effective spec (fixed parameters substituted, weights) drives
    // the interpolation too, so the unknowns are read off the same fit.
    // The fit runs the spec's retry ladder (retryChain), not just the
    // primary: the single-fit path used to stall here (Pade (1,1) on
    // noiseless standards: "number of iterations exceeded maximum of
    // 200"), while the main fit path's port/tol retry converges on the
    // same data. A succeeding primary is untouched. The summary is
    // inside the chain (retryChain takes it), so a summary/vcov failure
    // on a converged retry falls through to the next retry too.
    const rCode =
      `x<-${rVec(first.xs)};y<-${rVec(first.ys)};${extraAssignments}${retryChain(effSpec, !!weights, bounds?.EC50?.[0], summaryE)};` +
      `${params?.ciMethod === "profile" ? profileCiStatements(effSpec, summaryE, boundNames.length ? bounds : undefined) : ""}${R_INTERP}\n` +
      `ix<-interp(m,${rVec(unknownY)},${lo},${hi},${spec.positiveX || spec.nonNegativeX ? "TRUE" : "FALSE"})\n` +
      `${interpolationCode(effSpec, unknownY, lo, hi, summaryE)}c(${fitEntries(effSpec, "", params?.ciMethod)},${interpNames})`;
    try {
      v = await evalNamedVector(rCode);
    } catch (err) {
      if (isTwoSiteCompetition(model)) return twoSiteError;
      return fitError(err, model);
    }
  } else {
    // Seq 200: Poisson fitting needs counts — checked on the fitted values
    // (post-ROUT), not the raw column.
    if (fitMethod === "poisson" && first.ys.some((y) => y < 0))
      return { error: "Poisson fitting needs counts — all Y values must be 0 or more." };
    // Seq 200: "don't fit" plots the initial-values curve — no nls call.
    if (dontFit) {
      const df = await dontFitParsed(model, spec, first.xs, first.ys, params);
      if ("error" in df) return df;
      return assembleResult(
        model,
        spec,
        xCol,
        pooledY,
        other,
        sets,
        [{ coefficients: df.coefficients, derived: df.derived, stats: df.stats }],
        [],
        [],
        titles,
        { ...first, rangeExcluded: first.rangeExcluded + secondRangeExcluded, omitted: addOmitted(first.omitted, secondOmitted) },
        undefined,
        undefined,
        params,
        [],
        "",
        false,
        rout,
        sets.length > 1,
        cleanedTable,
        summarySets,
      );
    }
    try {
      const fitted = await fitModelSpec(first.xs, first.ys, spec, "", labelFor(model), fitOpts);
      retried = fitted.retried;
      retryMethod = fitted.retryMethod;
      // Fixed parameters are not in the fit — report them as coefficient
      // rows with no standard error, so the result names what was held.
      for (const name of fixedNames)
        fitted.coefficients.push({
          term: labelFor(model)(name),
          estimate: fixed[name]!,
          stdError: null,
          t: null,
          p: null,
          low: null,
          high: null,
        });
      // One R call already ran; reuse its entries by re-reading them out of
      // the same shape — simplest is to keep the parsed fit and build the
      // result from it (no second R call).
      return assembleResult(model, spec, xCol, pooledY, other, sets, [fitted], [], [], titles, { ...first, rangeExcluded: first.rangeExcluded + secondRangeExcluded, omitted: addOmitted(first.omitted, secondOmitted) }, fitted.retried, fitted.retryMethod, params, [], "", false, rout, sets.length > 1, cleanedTable, summarySets);
    } catch (err) {
      if (isTwoSiteCompetition(model)) return twoSiteError;
      return fitError(err, model);
    }
  }

  // Comparison / interpolation paths: parse each set's prefixed entries.
  // Seq 323: each set's fit carries the unstable-parameter check (marked
  // before the set-prefixing below, which renames the terms).
  const prefix = other ? ["a_", "b_"] : [""];
  const parsed = sets.map((s, i) => {
    // N is the values' count: the Ns' sum on a table of summaries.
    const n = summaries ? (other ? (i === 0 ? sw0!.w : sw1!.w).reduce((a, b) => a + b, 0) : weights!.reduce((a, b) => a + b, 0)) : s.xs.length;
    const p = parseFit(v, other ? spec : effSpec, n, labelFor(model), prefix[i]);
    const { condition } = applyUnstableFlags(
      p.coefficients,
      p.hessian,
      (other ? spec : effSpec).terms,
      labelFor(model),
      params?.difficultFitHandling ?? "unstable",
      p.derived,
    );
    // Seq 387: the ambiguous-fit check (same Sy.x / least-squares rule as the comparison path).
    applyAmbiguousFlags(
      p.coefficients,
      p.hessian,
      (other ? spec : effSpec).terms,
      (params?.fitMethod ?? "least-squares") === "least-squares"
        ? (p.stats.find((s) => s.label === "Sy.x")?.value ?? null)
        : null,
      params?.difficultFitHandling ?? "unstable",
    );
    return { ...p, ...(condition != null ? { hessianCondition: condition } : {}) };
  });
  if (other) {
    // Comparison coefficients name their set ("Control — Bottom").
    parsed.forEach((p, i) => {
      p.coefficients.forEach((c) => {
        c.term = `${sets[i].name} — ${c.term}`;
      });
      // Seq 388: the derived rows' unstable sources name their set too.
      p.derived.forEach((d) => {
        if (d.unstableSources) d.unstableSources = d.unstableSources.map((s) => `${sets[i].name} — ${s}`);
      });
    });
  } else {
    // Interpolation with fixed parameters: the fixed rows belong with the fit.
    for (const name of fixedNames)
      parsed[0].coefficients.push({
        term: labelFor(model)(name),
        estimate: fixed[name]!,
        stdError: null,
        t: null,
        p: null,
        low: null,
        high: null,
      });
  }
  let invertedCI = false;
  const interpolated: InterpolatedRow[] = unknowns.map((r, i) => {
    const x = v[`ix_${i}`] ?? null;
    const low = v[`il_${i}`] ?? null;
    const high = v[`ih_${i}`] ?? null;
    // R2-m10: band inversion on a non-monotonic curve can return the bounds
    // the wrong way round (low > high) — the first band-edge crossing on a
    // limb whose slope disagrees with the curve's overall trend. Never
    // present that as a valid interval: drop the CI (the notes say so).
    const inverted = low != null && high != null && low > high;
    if (inverted) invertedCI = true;
    return {
      label: rowName(titles, r),
      y: unknownY[i],
      x,
      ...(logX ? { concentration: v[`ic_${i}`] ?? null } : {}),
      extrapolated: x != null && (x < lo || x > hi),
      low: inverted ? null : low,
      high: inverted ? null : high,
    };
  });
  return assembleResult(model, spec, xCol, pooledY, other, sets, parsed, interpolated, v, titles, { ...first, rangeExcluded: first.rangeExcluded + secondRangeExcluded, omitted: addOmitted(first.omitted, secondOmitted) }, retried, retryMethod, params, [], "", invertedCI, rout, sets.length > 1, cleanedTable, summarySets);
}

