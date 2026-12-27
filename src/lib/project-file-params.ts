// Analysis parameter schemas, file sanitization, and strict MCP parameter validation.
import { clamp, type Limits } from "../store/types";
import {
  type AnalysisParams,
  ANOVA_POSTHOCS,
  BINDING_KINETICS_MODELS,
  BINDING_SATURATION_MODELS,
  BIN_MODES,
  CONCENTRATION_UNITS,
  CONTINGENCY_TESTS,
  CORRECTIONS,
  CURVE_COMPARISONS,
  CORRELATION_METHODS,
  CORRELATION_MODES,
  CURVE_TESTS,
  DOSE_RESPONSE_SPECIAL_MODELS,
  EC_ANYTHING,
  ENZYME_INHIBITION_MODELS,
  EXTRACT_REARRANGE_TARGETS,
  FDR_METHODS,
  FDR_Q,
  FRACTION_OF_TOTAL_CIS,
  FRACTION_OF_TOTAL_FORMATS,
  FRACTION_OF_TOTAL_TOTALS,
  GOF_EXPECTED_MODES,
  KS_DISTRIBUTIONS,
  MONTE_CARLO_ANOVA_EFFECTS,
  MONTE_CARLO_SIMULATION_DISTRIBUTIONS,
  MONTE_CARLO_STATISTICS,
  COLUMN_MATH_OPERATIONS,
  MONTE_CARLO_TARGETS,
  MULTIPLE_T_TEST_CORRECTIONS,
  NONLINEAR_MODELS,
  NORMALIZE_HUNDRED_DEFS,
  NORMALIZE_METHODS,
  NORMALIZE_ZERO_DEFS,
  ODDS_RATIO_METHODS,
  PLOT_FUNCTION_DISTRIBUTIONS,
  POSTHOC_FAMILIES,
  POSTHOC_TARGETS,
  PRUNE_ROWS_CONDITIONS,
  P_VALUE_STACK_METHODS,
  RANK_POSTHOCS,
  REMOVE_BASELINE_METHODS,
  ROUT_Q,
  ROW_MEANS_SCOPES,
  SELECT_TRANSFORM_KINDS,
  SELECT_TRANSFORM_OPERATORS,
  SMOOTH_DIFF_INT_OPERATIONS,
  TAILS,
  THREE_WAY_POSTHOC_SCOPES,
  THREE_WAY_TERMS,
  TRANSFORM_ERROR_MODES,
  TRANSFORM_FUNCTIONS,
  TWO_WAY_DESIGNS,
} from "../stats/types";
import { PARAM_CHOICES } from "./param-choices";

export type Obj = Record<string, unknown>;
export const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
export const lower = (v: unknown) => (typeof v === "string" ? v.toLowerCase() : v);
export const isFiniteNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
export const isIn = (list: object, key: unknown) => typeof key === "string" && Object.hasOwn(list, key);
export const oneOf = <T extends string>(choices: readonly T[], v: unknown) =>
  choices.find((c) => c.toLowerCase() === lower(v));
export const within = (v: unknown, limits: Limits) => (isFiniteNumber(v) ? clamp(v, limits) : undefined);

// What each analysis param holds: a choice from its list, yes/no, a number (within its
// limits), or the user's names (of columns). The R code is written with them: anything
// else is left out (the test takes its default), so a file can't slip R code into it.
export type ParamKey = AnalysisParams extends infer P ? (P extends unknown ? keyof P : never) : never;
export type ParamKind =
  | "yes/no"
  | "number"
  | "name"
  | "names"
  | "numbers"
  | "name-or-names"
  | "name-or-number"
  | "name-and-names"
  | "numbers-by-name"
  | "number-pairs-by-name"
  | "plot-curves"
  | "texts-by-name"
  | "text-pairs-by-name"
  | "transforms"
  | "equations"
  | "row-range"
  | "row-filter"
  | "column-filter"
  | readonly string[]
  | Limits;
// prettier-ignore
export const PARAMS = {
  paired: "yes/no", gaussian: "yes/no", equalVariance: "yes/no", ratio: "yes/no", forceOrigin: "yes/no", compareSlopes: "yes/no", pooledSd: "yes/no", quasi: "yes/no", fixHillSlope: "yes/no", trendOrdered: "yes/no", continuityCorrection: "yes/no", effectSizes: "yes/no", bayesFactor: "yes/no",
  bayesPriorScaleR: "number", equivalenceLower: "number", equivalenceUpper: "number", equivalenceAlpha: "number",
  equivalenceScale: ["raw", "standardized"],
  equalSd: "yes/no", sphericity: "yes/no", interpolate: "yes/no", tails: TAILS, posthoc: [...ANOVA_POSTHOCS, ...RANK_POSTHOCS, "fdr"], mixed: "yes/no", trend: "yes/no",
  // `model` is shared by nonlinear-regression and the binding runners:
  // the reader only sanitizes, each runner validates its own.
  model: [...NONLINEAR_MODELS, ...BINDING_SATURATION_MODELS, ...BINDING_KINETICS_MODELS, ...ENZYME_INHIBITION_MODELS, ...DOSE_RESPONSE_SPECIAL_MODELS],
  // Parity2 curve-fitting: candidate models for the multi-model AICc comparison (each entry validated by the runner).
  compareModels: "names",
  // `method` is shared by correlation ("pearson"/"spearman") and Spline/Lowess
  // ("spline"/"lowess") — and now outliers ("rout"/"grubbs") and the stack of
  // P values (the seven corrections): the reader only sanitizes, each runner
  // validates its own. The stack runner refuses a cross-family value with a
  // clean error (the spline-lowess precedent), so it needs no PARAM_CHOICES
  // narrowing.
  method: [...CORRELATION_METHODS, "spline", "lowess", "rout", "grubbs", "fixed", "dl", "reml", ...P_VALUE_STACK_METHODS],
  mode: CORRELATION_MODES, design: TWO_WAY_DESIGNS, posthocTarget: POSTHOC_TARGETS, posthocFamily: POSTHOC_FAMILIES, correction: [...CORRECTIONS, ...MULTIPLE_T_TEST_CORRECTIONS], curveTest: CURVE_TESTS, compare: CURVE_COMPARISONS,
  // Nonlinear regression framework (plan 26): weighting, model comparison,
  // global fitting, fixed parameters and bounds.
  weights: ["none", "1/y", "1/y2", "1/x", "1/x2", "1/sd2", "1/yk"],
  // Seq 201: centered polynomials (fit powers of X − mean X).
  centered: "yes/no",
  // Seq 200: the nonlinear fitting method (least squares / robust / Poisson).
  fitMethod: ["least-squares", "robust", "poisson"],
  // Seq 200: general 1/Y^K weighting, convergence criteria, max iterations,
  // fitting replicate means, the cleaned-data table, and don't-fit.
  weightExponent: "number",
  maxIterations: { min: 1, max: 100000 },
  convergence: ["quick", "medium", "strict"],
  replicates: ["each", "means"],
  cleanedData: "yes/no",
  dontFit: "yes/no",
  // Seq 323: difficult-fit handling (identify unstable parameters / neither).
  // Seq 387: a third mode, identify ambiguous fits — and the Diagnostics
  // option that reports each parameter's dependency.
  difficultFitHandling: ["unstable", "ambiguous", "none"],
  reportDependency: "yes/no",
  compareModel: [...NONLINEAR_MODELS],
  globalY: "names",
  sharedParams: "names",
  fixed: "numbers-by-name",
  bounds: "number-pairs-by-name",
  // Info-constant hooks (v2): the constant's name per fixed parameter, and
  // per bound side a plain number or a constant name — resolved live before
  // the run, never passed to R as text.
  fixedConstants: "texts-by-name",
  boundsConstants: "text-pairs-by-name",
  ligandConcentrationConstant: "name",
  ligandKdConstant: "name",
  constantHook: "name",
  zeroConstantHook: "name",
  hundredConstantHook: "name",
  // v2 item 23: the user-defined equation (a free string, read as a name) and its
  // parameters' starting values (numbers by name).
  customEquation: "name",
  customParameters: "numbers-by-name",
  hypotheticalValue: "number", baseline: "number", interpolateX: "number", interpolateY: "number", runsTest: "yes/no", fixedPoint: "numbers-by-name", ciMethod: ["wald", "profile"], q: ROUT_Q, lambda: "number", ecx: EC_ANYTHING,
  // Seq 166 (Prism Range tab): the X-range bounds for nonlinear regression.
  fitXMin: "number", fitXMax: "number",
  // Area under the curve (seq 202): ignore peaks smaller than a % of the Y range.
  ignorePeaksBelow: { min: 0, max: 100 }, peaksAboveBaselineOnly: "yes/no",
  // Remove baseline (v2): how the baseline is defined, and the values it needs.
  // Seq 206: column math — the operation and the two columns it combines.
  baselineMethod: REMOVE_BASELINE_METHODS, firstN: "number", controls: "names", constant: "number",
  columnMathOperation: COLUMN_MATH_OPERATIONS, columnMathA: "name", columnMathB: "name",
  // Normalize (v2): how each value is rescaled, and the values it needs.
  normalizeMethod: NORMALIZE_METHODS, asPercent: "yes/no", zeroDef: NORMALIZE_ZERO_DEFS, hundredDef: NORMALIZE_HUNDRED_DEFS,
  zeroConstant: "number", hundredConstant: "number",
  // Prune rows (v2): the condition, and the threshold/range it needs.
  condition: PRUNE_ROWS_CONDITIONS, threshold: "number", low: "number", high: "number",
  // Fraction of total (v2): which total each value is divided by, whether
  // the result is a fraction or a percent, and which 95% CI of each
  // proportion it carries (seq 196).
  totalBy: FRACTION_OF_TOTAL_TOTALS, format: FRACTION_OF_TOTAL_FORMATS, ci: FRACTION_OF_TOTAL_CIS,
  // Row means and totals (1.8, seq 194): whether each row is summarised
  // across all the chosen data sets together, or within each one.
  rowScope: ROW_MEANS_SCOPES,
  alpha: { min: 0.001, max: 0.5 }, iterate: "yes/no",
  f: "number", spar: "number", df: "number",
  // Smooth, differentiate or integrate a curve (v2): the operation is a
  // choice; window/order are numbers the runner validates (5/9/13, 2/3);
  // `baseline` already has an entry above.
  operation: SMOOTH_DIFF_INT_OPERATIONS, window: "number", order: "number", smoothResults: "yes/no", startValue: "number",
  y: "name-or-names", yColumn: "number", yReplicates: "number", y2: "name", ys: "names", dependent: "name", reference: "name", control: "name", compareWith: "name", datasets: "names", predictors: "names", sets: "names", compared: "names", factors: "names",
  // Transform concentrations (v2): the column to convert, and the units
  // it is in now vs. the units it is converted to.
  column: "name", fromUnit: CONCENTRATION_UNITS, toUnit: CONCENTRATION_UNITS,
  ligandConcentration: "number", ligandKd: "number", fitKi: "yes/no", koff: "number", hotNM: "number", time0: "number",
  enzymeConcentration: "number", substrateConcentration: "number", kmForMorrison: "number",
  inhibitorConcentrations: "numbers-by-name",
  antagonistConcentrations: "numbers-by-name",
  bUnits: ["M", "nM", "µM"],
  binMode: BIN_MODES, binWidth: "number", binCount: { min: 2, max: 100 }, startAt: "number",
  posthocTerm: THREE_WAY_TERMS,
  // The FDR approach after an ANOVA (seq 192): which method, and at which Q
  // (%) a comparison counts as a discovery — same 0.01–50 range as ROUT's Q.
  // `posthocScope` splits a three-way interaction term into simple effects.
  comparisonScope: ["all", "control", "selected"],
  fdrMethod: FDR_METHODS, fdrQ: FDR_Q, posthocScope: THREE_WAY_POSTHOC_SCOPES,
  truth: "name", score: "name", positive: "name-or-number",
  time: "name", status: "name", covariates: "names", stratifyBy: "name", ties: ["efron", "breslow", "exact"], interval: ["wald", "profile"],
  // A Multiple Variables t test's response split, and a survival analysis's groups.
  groupBy: "name",
  // Normality tests (plan 23): which of the four tests, and whether to
  // also test the log-transformed values. `test` is shared with chi-square's
  // test choice (fisher/yates/chi-square/trend): the reader only sanitizes,
  // each runner validates its own.
  // One-sample Kolmogorov–Smirnov test (seq 170): the theoretical
  // distribution, where its parameters come from, and the parameters
  // themselves — the reader only sanitizes, the runner validates its own.
  distribution: KS_DISTRIBUTIONS,
  paramsFrom: ["specified", "estimated"],
  mean: "number", sd: "number", meanlog: "number", sdlog: "number", rate: "number", min: "number", max: "number",
  test: ["shapiro-wilk", "dagostino-pearson", "anderson-darling", "kolmogorov-smirnov", ...CONTINGENCY_TESTS],
  oddsRatio: ODDS_RATIO_METHODS,
  lognormal: "yes/no",
  // Chi-square goodness of fit + binomial test (seq 195): how the expected
  // distribution is given, the per-category values (counts or percentages,
  // in row order), and the binomial's expected proportion for the first
  // category (0–1).
  expectedMode: GOF_EXPECTED_MODES,
  expectedValues: "numbers",
  expectedProportion: { min: 0, max: 1 },
  // Principal component analysis (plan 21): the matrix, and how many
  // components to report (0 = all).
  scale: ["correlation", "covariance"], components: "number",
  // K-means clustering (plan 30): how many clusters, and whether to
  // standardise the variables first. Seq 592 adds the consensus option:
  // determineClusters asks for the 17-index evaluation over
  // minClusters..maxClusters (at least 3 values).
  clusters: "number", standardise: "yes/no", determineClusters: "yes/no", minClusters: "number",
  maxClusters: "number",
  // Hierarchical clustering (seq 160): how clusters merge, and how rows
  // are measured apart.
  linkage: ["complete", "average", "single", "ward.D2"],
  distance: ["euclidean", "manhattan"],
  // Mixed-effects model (plan 20): the random structure and the subject
  // identity are choices; `subjectFactor` is one name + its per-row levels.
  // (FF-F18) `slopeVariable` was dropped in v1.5.0: a dead param, accepted
  // and stored but never read — the runner errors on randomStructure
  // "slope" before any slope could be fit, and the wizard never sets it.
  // Wiring it to the compare-slopes feature (#46) is a design decision,
  // not a bug fix. An old file carrying it keeps the value verbatim as an
  // unknown param (FF-F12 carry-through).
  randomStructure: ["intercept", "slope"], subjectId: ["row", "replicate"], interaction: "yes/no",
  fixedFactors: "names", subjectFactor: "name-and-names",
  // Denominator DF behind the mixed-effects P values (seq 181): which of
  // Prism's three methods — Legacy, Satterthwaite, Kenward-Roger — or
  // "auto" (seq 181 remainder: Kenward-Roger when it can be computed,
  // else Satterthwaite, else Legacy; the result notes say which ran).
  dfMethod: ["legacy", "satterthwaite", "kenward-roger", "auto"],
  repeatedFactor: ["continuous", "categorical"],
  // Monte Carlo simulation (plan 22): the target analysis + statistic are
  // choices; repeats/seed are numbers; the per-column simulated means/SDs
  // are numbers-by-name (the target's own options — equalVariance,
  // hypotheticalValue, y, method — already have entries above). Seq 204:
  // the simulation distribution (gaussian/t) + its df, the P-value tails,
  // and the paired-t difference mean/SD.
  targetAnalysis: MONTE_CARLO_TARGETS,
  summaryStatistic: MONTE_CARLO_STATISTICS,
  repeats: "number",
  seed: "number",
  groupMeans: "numbers-by-name",
  groupSds: "numbers-by-name",
  simulationDistribution: MONTE_CARLO_SIMULATION_DISTRIBUTIONS,
  simulationDf: "number",
  differenceMean: "number",
  differenceSd: "number",
  // Seq 204: the nonlinear target's curve + fitted parameter, and the
  // two-way ANOVA target's effect. The parameter is a free name (the
  // runner checks it against the model's terms, like multifactor-anova's
  // posthocTerm against its factors); the model and effect are choices.
  nonlinearModel: NONLINEAR_MODELS,
  nonlinearParameter: "name",
  anovaEffect: MONTE_CARLO_ANOVA_EFFECTS,
  rout: "yes/no", x: "name",
  // Transform data (v2): which function to apply.
  function: TRANSFORM_FUNCTIONS,
  // Transform data (seq 341): a constant K per data set; the X column's
  // function; whether X and Y are interchanged first; how error bars on a
  // mean±SD/SEM table are handled; the user-defined formula (a free string,
  // like nonlinear regression's customEquation — NOT the plot-function
  // `equation`, which is a model name).
  constants: "numbers-by-name",
  xFunction: TRANSFORM_FUNCTIONS,
  interchange: "yes/no",
  errorMode: TRANSFORM_ERROR_MODES,
  formula: "name",
  // Hill plot (seq 383): the maximum response, and whether X was entered
  // as log(concentration) (a yes/no boolean in the schema).
  ymax: "number",
  xIsLog: "yes/no",
  // Plot a function (v2): the equation, the X range, how many line segments
  // draw each curve, the extra series, and the curves themselves (each a
  // label + its parameter values, read by the "plot-curves" kind below).
  equation: [...NONLINEAR_MODELS, ...PLOT_FUNCTION_DISTRIBUTIONS],
  xMin: "number",
  xMax: "number",
  segments: { min: 10, max: 1000 },
  extra: ["none", "first-derivative", "second-derivative", "integral"],
  curves: "plot-curves",
  // Extract and rearrange (v2, item 10): the target table type, the
  // variables that fill it, and the two format options.
  target: EXTRACT_REARRANGE_TARGETS,
  response: "name", grouping: "name", subject: "name", rowTitles: "name",
  rowFactor: "name", columnFactor: "name", rowVariable: "name", outcome: "name", count: "name",
  prefixNames: "yes/no", completeRows: "yes/no",
  // Select and transform (seq 177): which variables the new table keeps, the
  // per-variable transforms and equations that add columns, and the row
  // selection (a range, a value comparison, a column comparison).
  columns: "names",
  transforms: "transforms",
  equations: "equations",
  rowRange: "row-range",
  rowFilter: "row-filter",
  columnFilter: "column-filter",
  dose: "number",
  route: ["extravascular", "iv-bolus"],
  aucMethod: ["linear-up-log-down", "linear"],
  responseType: ["inhibition", "viability"],
} satisfies Record<ParamKey, ParamKind>;

export const PARAM_DEFAULTS: Record<string, Record<string, unknown>> = {
  "compare-two-groups": { paired: false, gaussian: true, equalVariance: true, ratio: false, tails: "two-sided" },
  "kruskal-wallis": { posthoc: "none" },
  friedman: { posthoc: "none" },
  "nested-anova": { posthoc: "none" },
  "deming-regression": { lambda: 1 },
  "multiple-t-tests": { paired: false, gaussian: true, pooledSd: false, correction: "holm-sidak" },
  survival: { curveTest: "logrank", correction: "holm" },
  // M7 fallbacks: a cross-family choice left out below lands on these.
  anova: { posthoc: "none" },
  correlation: { method: "pearson" },
  "correlation-matrix": { method: "pearson" },
  outliers: { method: "rout" },
};


/** Narrowings the file reader does NOT enforce (see PARAM_CHOICES): each of
 *  these runners refuses a cross-family value with a clean error of its own,
 *  so keeping the value lets that error reach the user instead of a fallback
 *  to the default. The MCP validator still rejects them. */
export const LOAD_KEPT_CHOICES: Record<string, readonly string[]> = {
  "nonlinear-regression": ["model"],
  "binding-saturation": ["model"],
  "binding-kinetics": ["model"],
  "enzyme-inhibition": ["model"],
  "dose-response-special": ["model"],
  "plot-function": ["equation", "extra"],
  "p-value-stack": ["method"],
  "meta-analysis": ["method"],
  "spline-lowess": ["method"],
  "transform-data": ["xFunction"],
  "two-way-anova": ["posthoc"],
  "three-way-anova": ["posthoc"],
  "nested-anova": ["posthoc"],
  "multifactor-anova": ["posthoc"],
};

/** A collection param, keeping its usable entries: one bad entry used to
 *  drop the whole value (M6) — the analysis then silently ran on all columns
 *  instead of the chosen subset, or lost every wizard-entered concentration
 *  at once. `report` hears how many entries were left out, so the reader
 *  can warn about them. */
export function readParam(kind: ParamKind, v: unknown, report?: (dropped: number) => void): unknown {
  if (kind === "yes/no") return typeof v === "boolean" ? v : undefined;
  if (kind === "number") return isFiniteNumber(v) ? v : undefined;
  if (kind === "name") return typeof v === "string" ? v : undefined;
  if (kind === "name-or-number") return typeof v === "string" || isFiniteNumber(v) ? v : undefined;
  if (kind === "name-or-names") {
    if (typeof v === "string") return v;
    if (!Array.isArray(v)) return undefined;
    const kept = v.filter((s): s is string => typeof s === "string");
    if (kept.length !== v.length) report?.(v.length - kept.length);
    return kept.length ? kept : undefined;
  }
  if (kind === "numbers-by-name") {
    if (!isObj(v)) return undefined;
    const kept = Object.fromEntries(Object.entries(v).filter(([, n]) => isFiniteNumber(n)));
    const dropped = Object.keys(v).length - Object.keys(kept).length;
    if (dropped) report?.(dropped);
    return Object.keys(kept).length ? kept : undefined;
  }
  if (kind === "number-pairs-by-name") {
    if (!isObj(v)) return undefined;
    const kept = Object.fromEntries(
      Object.entries(v).filter(([, p]) =>
        Array.isArray(p) && p.length === 2 && p.some(isFiniteNumber) && p.every((n) => n === null || isFiniteNumber(n))),
    );
    const dropped = Object.keys(v).length - Object.keys(kept).length;
    if (dropped) report?.(dropped);
    return Object.keys(kept).length ? kept : undefined;
  }
  if (kind === "texts-by-name") {
    if (!isObj(v)) return undefined;
    const kept = Object.fromEntries(Object.entries(v).filter(([, s]) => typeof s === "string"));
    const dropped = Object.keys(v).length - Object.keys(kept).length;
    if (dropped) report?.(dropped);
    return Object.keys(kept).length ? kept : undefined;
  }
  if (kind === "text-pairs-by-name") {
    if (!isObj(v)) return undefined;
    const kept = Object.fromEntries(
      Object.entries(v).filter(
        ([, p]) => Array.isArray(p) && p.length === 2 && p.every((s) => typeof s === "string"),
      ),
    );
    const dropped = Object.keys(v).length - Object.keys(kept).length;
    if (dropped) report?.(dropped);
    return Object.keys(kept).length ? kept : undefined;
  }
  if (kind === "name-and-names") {
    if (!isObj(v) || typeof v.name !== "string" || !Array.isArray(v.levels)) return undefined;
    const levels = v.levels.filter((s): s is string => typeof s === "string");
    if (levels.length !== v.levels.length) report?.(v.levels.length - levels.length);
    return levels.length ? { ...v, levels } : undefined;
  }
  if (kind === "plot-curves") {
    // One curve per entry: a label + its parameter values (each a finite
    // number). A curve with a non-numeric value is left out whole — a half
    // curve would run on the wrong parameters — and reported, like the other
    // collection kinds (M6).
    if (!Array.isArray(v)) return undefined;
    const kept = v.filter(
      (c): c is { label: string; params: Record<string, number> } =>
        isObj(c) &&
        typeof c.label === "string" &&
        isObj(c.params) &&
        Object.values(c.params).every(isFiniteNumber),
    );
    if (kept.length !== v.length) report?.(v.length - kept.length);
    return kept.length ? kept : undefined;
  }
  if (kind === "transforms") {
    // One transform per entry: a variable, a kind from the offered list, and
    // the constant K / title when given. An entry naming an unknown kind, or
    // with a non-numeric K, is left out whole and reported (M6).
    if (!Array.isArray(v)) return undefined;
    const kept = v.filter(
      (t): t is { variable: string; kind: string; k?: number; title?: string } =>
        isObj(t) &&
        typeof t.variable === "string" &&
        typeof t.kind === "string" &&
        (SELECT_TRANSFORM_KINDS as readonly string[]).includes(t.kind) &&
        (t.k === undefined || isFiniteNumber(t.k)) &&
        (t.title === undefined || typeof t.title === "string"),
    );
    if (kept.length !== v.length) report?.(v.length - kept.length);
    return kept.length ? kept : undefined;
  }
  if (kind === "equations") {
    // One equation per entry: a name and its formula, both strings. A
    // nameless or formula-less entry is left out whole and reported (M6).
    if (!Array.isArray(v)) return undefined;
    const kept = v.filter(
      (e): e is { name: string; formula: string } =>
        isObj(e) && typeof e.name === "string" && e.name.trim() !== "" && typeof e.formula === "string",
    );
    if (kept.length !== v.length) report?.(v.length - kept.length);
    return kept.length ? kept : undefined;
  }
  if (kind === "row-range") {
    // A 1-based inclusive row range: both ends finite numbers (the runner
    // checks they are whole rows inside the table).
    if (!isObj(v) || !isFiniteNumber(v.first) || !isFiniteNumber(v.last)) return undefined;
    return { first: v.first, last: v.last };
  }
  if (kind === "row-filter") {
    // A variable, a comparison from the offered list, and the value to
    // compare against when the comparison needs one ("is-not-missing" does not).
    if (
      !isObj(v) ||
      typeof v.variable !== "string" ||
      typeof v.operator !== "string" ||
      !(SELECT_TRANSFORM_OPERATORS as readonly string[]).includes(v.operator) ||
      (v.operator !== "is-not-missing" && v.value !== undefined && !isFiniteNumber(v.value))
    )
      return undefined;
    return {
      variable: v.variable,
      operator: v.operator,
      ...(v.value !== undefined ? { value: v.value } : {}),
    };
  }
  if (kind === "column-filter") {
    // Two different variables and a comparison between them ("is-not-missing"
    // compares a variable to a value, not to another variable).
    if (
      !isObj(v) ||
      typeof v.variable !== "string" ||
      typeof v.otherVariable !== "string" ||
      typeof v.operator !== "string" ||
      v.operator === "is-not-missing" ||
      !(SELECT_TRANSFORM_OPERATORS as readonly string[]).includes(v.operator)
    )
      return undefined;
    return { variable: v.variable, operator: v.operator, otherVariable: v.otherVariable };
  }
  if (kind === "names") {
    if (!Array.isArray(v)) return undefined;
    const kept = v.filter((s): s is string => typeof s === "string");
    if (kept.length !== v.length) report?.(v.length - kept.length);
    return kept.length ? kept : undefined;
  }
  if (kind === "numbers") {
    if (!Array.isArray(v)) return undefined;
    const kept = v.filter(isFiniteNumber);
    if (kept.length !== v.length) report?.(v.length - kept.length);
    return kept.length ? kept : undefined;
  }
  return Array.isArray(kind) ? oneOf(kind, v) : within(v, kind as Limits);
}

/** The parameters one analysis takes, by type — derived from the `*Params`
 *  interfaces in `src/stats/types.ts` (plus `sets`, which every analysis
 *  takes through the `DataSetsParam` base). Used only for error messages:
 *  an unknown key is rejected naming these, so a caller learns what the
 *  analysis actually takes. Keep in step with the interfaces; each key is
 *  compiler-checked as a `ParamKey`, the per-type grouping is not — a key
 *  listed under the wrong type is caught by the runner, not here.
 *  `correlation` takes `XYCorrelationParams`, `correlation-matrix` takes
 *  `CorrelationParams` (method only) — see `src/stats/index.ts`.
 *  Exported: tests/checks.ts pins the generated MCP params schema
 *  (src-tauri/src/analysis-params-schema.json) against this list. */
export const PARAM_KEYS_BY_ANALYSIS: Record<string, readonly ParamKey[]> = {
  "descriptive-statistics": ["sets"],
  "frequency-distribution": ["binMode", "binWidth", "binCount", "startAt", "sets"],
  "fraction-of-total": ["ys", "x", "totalBy", "format", "ci", "sets"],
  "transform-data": ["function", "constant", "constants", "x", "xFunction", "interchange", "errorMode", "formula", "ymax", "xIsLog", "sets"],
  "transform-concentrations": ["column", "fromUnit", "toUnit", "sets"],
  "remove-baseline": ["ys", "x", "baselineMethod", "firstN", "controls", "constant", "constantHook", "columnMathOperation", "columnMathA", "columnMathB", "sets"],
  normalize: [
    "ys", "x", "normalizeMethod", "asPercent", "controls", "constant", "constantHook", "zeroDef", "zeroConstant",
    "zeroConstantHook", "hundredDef", "hundredConstant", "hundredConstantHook", "sets",
  ],
  transpose: ["sets"],
  "prune-rows": ["ys", "x", "condition", "threshold", "low", "high", "sets"],
  "compare-two-groups": ["paired", "gaussian", "equalVariance", "ratio", "lognormal", "tails", "response", "groupBy", "effectSizes", "sets", "bayesFactor", "bayesPriorScaleR", "equivalenceLower", "equivalenceUpper", "equivalenceAlpha", "equivalenceScale"],
  "one-sample-t": ["hypotheticalValue", "tails", "gaussian", "lognormal", "effectSizes", "sets", "bayesFactor", "bayesPriorScaleR", "equivalenceLower", "equivalenceUpper", "equivalenceAlpha", "equivalenceScale"],
  anova: ["posthoc", "equalSd", "control", "compared", "lognormal", "effectSizes", "trend", "sets"],
  "kruskal-wallis": ["posthoc", "effectSizes", "sets"],
  "rm-anova": ["posthoc", "sphericity", "compared", "mixed", "dfMethod", "effectSizes", "sets"],
  friedman: ["posthoc", "effectSizes", "sets"],
  "mixed-effects": ["fixedFactors", "randomStructure", "subjectId", "subjectFactor", "interaction", "dfMethod", "sets"],
  "shapiro-wilk": ["test", "lognormal", "sets"],
  "kolmogorov-smirnov": ["sets"],
  "one-sample-ks": ["distribution", "paramsFrom", "mean", "sd", "meanlog", "sdlog", "rate", "min", "max", "tails", "sets"],
  outliers: ["q", "method", "alpha", "iterate", "sets"],
  "p-value-stack": ["method", "q", "alpha", "sets"],
  "monte-carlo": [
    "targetAnalysis", "summaryStatistic", "repeats", "seed", "groupMeans", "groupSds", "equalVariance",
    "hypotheticalValue", "y", "method", "tails", "simulationDistribution", "simulationDf", "differenceMean",
    "differenceSd", "nonlinearModel", "nonlinearParameter", "anovaEffect", "sets",
  ],
  "bland-altman": ["sets"],
  "meta-analysis": ["method", "sets"],
  "nca-pk": ["dose", "route", "aucMethod", "sets"],
  "drug-synergy": ["responseType", "sets"],
  icc: ["sets"],
  kappa: ["sets"],
  "roc-curve": ["truth", "score", "positive", "sets"],
  "plot-function": ["equation", "customEquation", "xMin", "xMax", "segments", "curves", "extra", "ligandConcentration", "sets"],
  correlation: ["method", "mode", "datasets", "effectSizes", "sets"],
  "linear-regression": ["x", "y", "yColumn", "ys", "forceOrigin", "compareSlopes", "weights", "fixedPoint", "interpolateX", "interpolateY", "runsTest", "replicates", "sets"],
  "compare-slopes": ["ys", "sets"],
  "deming-regression": ["y", "lambda", "sets"],
  "simple-logistic-regression": ["y", "ciMethod", "sets"],
  "area-under-curve": ["baseline", "ignorePeaksBelow", "peaksAboveBaselineOnly", "sets"],
  "row-means-totals": ["ys", "x", "rowScope", "sets"],
  "nonlinear-regression": [
    "x", "y", "yColumn", "ys", "model", "centered", "fitMethod", "difficultFitHandling", "reportDependency", "compareWith", "compare", "interpolate", "weights", "weightExponent", "maxIterations", "convergence", "replicates", "cleanedData", "dontFit", "fitXMin", "fitXMax", "fixed", "bounds", "fixedConstants",
    "boundsConstants", "compareModel", "compareModels", "globalY", "sharedParams", "ligandConcentration", "ligandKd", "ciMethod",
    "ligandConcentrationConstant", "ligandKdConstant", "fitKi", "rout", "q", "ecx", "customEquation", "customParameters",
    "sets",
  ],
  "dose-response-special": ["ys", "model", "antagonistConcentrations", "bUnits", "fixHillSlope", "sets"],
  "binding-saturation": ["y", "model", "y2", "sets"],
  "binding-kinetics": ["y", "model", "ligandConcentration", "koff", "hotNM", "time0", "sets"],
  "enzyme-inhibition": [
    "y", "model", "inhibitorConcentrations", "enzymeConcentration", "substrateConcentration", "kmForMorrison", "sets",
  ],
  "spline-lowess": ["y", "method", "f", "spar", "df", "sets"],
  "smooth-differentiate-integrate": ["ys", "x", "operation", "window", "order", "smoothResults", "baseline", "startValue", "sets"],
  "two-way-anova": ["design", "posthoc", "posthocTarget", "posthocFamily", "sphericity", "effectSizes", "control", "fdrMethod", "fdrQ", "sets"],
  "three-way-anova": ["posthoc", "posthocTerm", "effectSizes", "posthocScope", "control", "fdrMethod", "fdrQ", "sets"],
  "multiple-t-tests": ["paired", "gaussian", "pooledSd", "correction", "q", "sets"],
  "nested-t-test": ["sets"],
  "nested-anova": ["posthoc", "sets", "comparisonScope", "control", "compared", "fdrMethod", "fdrQ", "effectSizes"],
  "correlation-matrix": ["method", "effectSizes", "sets"],
  "multiple-regression": ["dependent", "predictors", "sets"],
  "multifactor-anova": ["response", "factors", "posthoc", "posthocTerm", "control", "fdrMethod", "fdrQ", "effectSizes", "sets"],
  "multiple-logistic-regression": ["dependent", "predictors", "ciMethod", "sets"],
  "poisson-regression": ["dependent", "predictors", "quasi", "ciMethod", "sets"],
  "principal-component-analysis": ["scale", "components", "sets"],
  "k-means": ["clusters", "standardise", "determineClusters", "minClusters", "maxClusters", "sets"],
  "hierarchical-clustering": ["clusters", "linkage", "distance", "standardise", "sets"],
  "cox-proportional-hazards": ["time", "status", "covariates", "ties", "interval", "stratifyBy", "sets"],
  "extract-rearrange": [
    "target", "x", "response", "grouping", "subject", "rowTitles", "rowFactor", "columnFactor", "rowVariable",
    "outcome", "count", "prefixNames", "completeRows", "sets",
  ],
  "select-transform": ["columns", "transforms", "equations", "rowRange", "rowFilter", "columnFilter", "sets"],
  survival: ["curveTest", "correction", "time", "status", "groupBy", "sets"],
  "competing-risks": ["time", "status", "groupBy", "sets"],
  cox: ["reference", "sets"],
  "chi-square": ["test", "trendOrdered", "effectSizes", "oddsRatio", "sets"],
  "chi-square-gof": ["expectedMode", "expectedValues", "sets"],
  "binomial-test": ["expectedProportion", "sets"],
  mcnemar: ["continuityCorrection", "sets"],
};

/** A value as an error message shows it — short, never a whole table. */
const shortValue = (v: unknown) => {
  const s = typeof v === "string" ? `“${v}”` : (JSON.stringify(v) ?? String(v));
  return s.length > 60 ? `${s.slice(0, 57)}…` : s;
};

/** One param value, checked strictly against its kind (the mirror of
 *  `readParam`, which forgives: this one rejects). A choice value matches
 *  case-insensitively and comes back canonical, as the file reader does —
 *  `tails: "Two-Sided"` becomes `"two-sided"`, never a silent default. */
function checkParamValue(kind: ParamKind, key: string, v: unknown): { value: unknown } | { error: string } {
  const bad = (want: string): { error: string } => ({ error: `“${key}” must be ${want} — got ${shortValue(v)}.` });
  if (kind === "yes/no") return typeof v === "boolean" ? { value: v } : bad("true or false");
  if (kind === "number") {
    // `spar`/`df: null` is an explicit "choose automatically" (spline-lowess),
    // not a missing value — same as the file reader.
    if ((key === "spar" || key === "df") && v === null) return { value: null };
    return isFiniteNumber(v) ? { value: v } : bad("a number");
  }
  if (isObj(kind) && isFiniteNumber(kind.min) && isFiniteNumber(kind.max)) {
    if (!isFiniteNumber(v)) return bad("a number");
    if (v < kind.min || v > kind.max)
      return { error: `“${key}” must be between ${kind.min} and ${kind.max} — got ${v}.` };
    return { value: v };
  }
  if (kind === "name") return typeof v === "string" ? { value: v } : bad("a column name (a string)");
  if (kind === "name-or-number")
    return typeof v === "string" || isFiniteNumber(v) ? { value: v } : bad("a column name or a number");
  if (kind === "name-or-names") {
    if (typeof v === "string") return { value: v };
    if (Array.isArray(v) && v.length && v.every((s) => typeof s === "string")) return { value: v };
    return bad("a column name, or a list of column names");
  }
  if (kind === "names") {
    if (Array.isArray(v) && v.length && v.every((s) => typeof s === "string")) return { value: v };
    return bad("a list of column names");
  }
  if (kind === "numbers") {
    if (Array.isArray(v) && v.length && v.every(isFiniteNumber)) return { value: v };
    return bad("a list of numbers");
  }
  if (kind === "name-and-names") {
    if (
      isObj(v) &&
      typeof v.name === "string" &&
      Array.isArray(v.levels) &&
      v.levels.length &&
      v.levels.every((s) => typeof s === "string")
    )
      return { value: v };
    return bad("an object with a name and a list of levels, e.g. { name: \"Subject\", levels: [\"S1\", \"S2\"] }");
  }
  if (kind === "numbers-by-name") {
    if (isObj(v) && Object.keys(v).length && Object.values(v).every(isFiniteNumber)) return { value: v };
    return bad("an object of numbers by name, e.g. { \"A\": 10 }");
  }
  if (kind === "number-pairs-by-name") {
    if (
      isObj(v) &&
      Object.keys(v).length &&
      Object.values(v).every((p) =>
        Array.isArray(p) && p.length === 2 && p.some(isFiniteNumber) && p.every((n) => n === null || isFiniteNumber(n)))
    )
      return { value: v };
    return bad("an object of [low, high] bounds by name, with null for an open endpoint");
  }
  if (kind === "texts-by-name") {
    if (isObj(v) && Object.keys(v).length && Object.values(v).every((s) => typeof s === "string")) return { value: v };
    return bad("an object of text by name");
  }
  if (kind === "text-pairs-by-name") {
    if (
      isObj(v) &&
      Object.keys(v).length &&
      Object.values(v).every((p) => Array.isArray(p) && p.length === 2 && p.every((s) => typeof s === "string"))
    )
      return { value: v };
    return bad("an object of [first, second] text pairs by name");
  }
  if (kind === "plot-curves") {
    if (
      Array.isArray(v) &&
      v.length &&
      v.every(
        (c) =>
          isObj(c) &&
          typeof c.label === "string" &&
          isObj(c.params) &&
          Object.values(c.params).every(isFiniteNumber),
      )
    )
      return { value: v };
    return bad("a list of curves, each { label, params } with numeric parameter values");
  }
  if (kind === "transforms") {
    if (
      Array.isArray(v) &&
      v.length &&
      v.every(
        (t) =>
          isObj(t) &&
          typeof t.variable === "string" &&
          typeof t.kind === "string" &&
          (SELECT_TRANSFORM_KINDS as readonly string[]).includes(t.kind) &&
          (t.k === undefined || isFiniteNumber(t.k)) &&
          (t.title === undefined || typeof t.title === "string"),
      )
    )
      return { value: v };
    return bad(
      `a list of transforms, each { variable, kind } with kind one of: ${SELECT_TRANSFORM_KINDS.join(", ")}`,
    );
  }
  if (kind === "equations") {
    if (
      Array.isArray(v) &&
      v.length &&
      v.every((e) => isObj(e) && typeof e.name === "string" && e.name.trim() !== "" && typeof e.formula === "string")
    )
      return { value: v };
    return bad('a list of equations, each { name, formula }, e.g. { name: "BMI", formula: "Weight / Height^2" }');
  }
  if (kind === "row-range") {
    if (isObj(v) && isFiniteNumber(v.first) && isFiniteNumber(v.last)) return { value: v };
    return bad("a row range { first, last }, e.g. { first: 2, last: 5 }");
  }
  if (kind === "row-filter") {
    if (
      isObj(v) &&
      typeof v.variable === "string" &&
      typeof v.operator === "string" &&
      (SELECT_TRANSFORM_OPERATORS as readonly string[]).includes(v.operator) &&
      (v.operator === "is-not-missing" || v.value === undefined || isFiniteNumber(v.value))
    )
      return { value: v };
    return bad(
      `a row filter { variable, operator, value? } with operator one of: ${SELECT_TRANSFORM_OPERATORS.join(", ")}`,
    );
  }
  if (kind === "column-filter") {
    if (
      isObj(v) &&
      typeof v.variable === "string" &&
      typeof v.otherVariable === "string" &&
      typeof v.operator === "string" &&
      v.operator !== "is-not-missing" &&
      (SELECT_TRANSFORM_OPERATORS as readonly string[]).includes(v.operator)
    )
      return { value: v };
    return bad("a column filter { variable, operator, otherVariable } with operator one of: >, <, =, >=, <=, !=");
  }
  if (Array.isArray(kind)) {
    const found = oneOf(kind, v);
    return found !== undefined
      ? { value: found }
      : { error: `“${key}” must be one of: ${kind.join(", ")} — got ${shortValue(v)}.` };
  }
  return bad("a usable value");
}

/** Validate MCP-supplied analysis params strictly: unknown or out-of-range
 *  params are rejected with the valid choices, never silently defaulted.
 *  Returns the errors (empty when valid) and the canonicalised params
 *  (choice values in their canonical case; absent when nothing was passed).
 *  What is NOT checked here, the runners validate themselves and the run
 *  job reports their error: required params (e.g. a binding `model`),
 *  named columns (`y` / `sets` / … — `runAnalysis` rejects a missing one),
 *  and data-dependent gates (three-way ANOVA row bands, nested group
 *  counts). A param this version doesn't know is an error here — unlike the
 *  file reader, which keeps it (FF-F12): an agent's typo must not sail
 *  through as a silently ignored param. */
export function validateAnalysisParams(
  analysisType: string,
  params: unknown,
): { errors: string[]; params?: AnalysisParams } {
  const validKeys = PARAM_KEYS_BY_ANALYSIS[analysisType];
  if (!validKeys) return { errors: [`Unknown analysis type “${analysisType}”.`] };
  if (params === undefined || params === null) return { errors: [] };
  if (!isObj(params))
    return { errors: [`“params” must be an object of named parameters, not ${shortValue(params)}.`] };
  const errors: string[] = [];
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(params)) {
    if (!isIn(PARAMS, key) || !validKeys.includes(key as ParamKey)) {
      errors.push(
        `Unknown parameter “${key}” for “${analysisType}”. “${analysisType}” takes: ${validKeys.join(", ")}.`,
      );
      continue;
    }
    const checked = checkParamValue(
      // A multifactor ANOVA's post-hoc term names its own factors
      // ("Treatment:Time") — a free name, like the file reader's.
      analysisType === "multifactor-anova" && key === "posthocTerm" ? "name" : PARAMS[key as ParamKey],
      key,
      value,
    );
    if ("error" in checked) {
      errors.push(checked.error);
      continue;
    }
    out[key] = checked.value;
  }
  // Per-type choice restrictions (M7): the merged PARAMS lists admit every
  // family's values; each analysis only offers its own.
  const choices = PARAM_CHOICES[analysisType] ?? {};
  for (const [key, allowed] of Object.entries(choices)) {
    const value = out[key];
    if (value !== undefined && typeof value === "string" && !allowed.includes(value)) {
      errors.push(`“${key}” for “${analysisType}” must be one of: ${allowed.join(", ")} — got “${value}”.`);
      delete out[key];
    }
  }
  if (errors.length) return { errors };
  return { errors: [], params: (Object.keys(out).length ? out : undefined) as unknown as AnalysisParams | undefined };
}
