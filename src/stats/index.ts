// The analyses: one entry per test (its name, the data columns it needs, how it runs)
// and the one place analyses are run from. Adding a test = its file + an entry here
// (+ a wizard in views/analyses/wizards.ts when it has options).

import type {
  AnalysisType,
  AnalysisOutcome,
  AnalysisParams,
  AreaUnderCurveParams,
  RemoveBaselineParams,
  BindingKineticsParams,
  BindingSaturationParams,
  BinomialTestParams,
  ChiSquareGofParams,
  ChiSquareParams,
  CorrelationParams,
  CoxPHParams,
  DoseResponseSpecialParams,
  EnzymeInhibitionParams,
  FrequencyDistributionParams,
  TransformDataParams,
  PruneRowsParams,
  FractionOfTotalParams,
  RowMeansTotalsParams,
  PlotFunctionParams,
  KMeansParams,
  HclustParams,
  McNemarParams,
  MixedEffectsParams,
  MultifactorAnovaParams,
  MultipleRegressionParams,
  MultipleLogisticRegressionParams,
  MultipleTTestsParams,
  NestedAnovaParams,
  NormalizeParams,
  LinearRegressionParams,
  CompareSlopesParams,
  SimpleLogisticRegressionParams,
  NonlinearRegressionParams,
  OutliersParams,
  PValueStackParams,
  SurvivalParams,
  CoxParams,
  PoissonRegressionParams,
  PrincipalComponentAnalysisParams,
  RmAnovaParams,
  RocParams,
  MetaAnalysisParams,
  NcaParams,
  DrugSynergyParams,
  ShapiroWilkParams,
  SplineLowessParams,
  SmoothDifferentiateIntegrateParams,
  ThreeWayAnovaParams,
  TransformConcentrationsParams,
  TwoWayAnovaParams,
  XYCorrelationParams,
} from "./types";
import { missingColumn, posthocShort, runColumnTest, type ColumnTestSpec } from "./column/base";
import { runDescriptiveStatistics } from "./column/descriptive-statistics";
import { runOnSummaries } from "./column/summaries";
import { compareTwoGroupsSpec } from "./column/compare-two-groups";
import { oneSampleTSpec } from "./column/one-sample-t";
import { anovaSpec } from "./column/anova";
import { kruskalWallisSpec } from "./column/kruskal-wallis";
import { rmAnovaSpec } from "./column/rm-anova";
import { runMixedModel } from "./column/mixed-model";
import { withReport } from "./report";
import { friedmanSpec } from "./column/friedman";
import { shapiroWilkSpec } from "./column/shapiro-wilk";
import { kolmogorovSmirnovSpec } from "./column/kolmogorov-smirnov";
import { oneSampleKsSpec } from "./column/one-sample-ks";
import { runOutliers } from "./column/rout";
import { runPValueStack } from "./column/p-values";
import { runXYCorrelation } from "./xy/correlation";
import { linearRegressionSpec, runLineOfSummaries, runLinearRegressions } from "./xy/linear-regression";
import { runCompareSlopes } from "./xy/compare-slopes";
import { demingRegressionSpec } from "./xy/deming-regression";
import { runSimpleLogisticRegression } from "./xy/logistic-regression";
import { runAreaUnderCurve } from "./xy/area-under-curve";
import { runRemoveBaseline } from "./xy/remove-baseline";
import { runPruneRows } from "./xy/prune-rows";
import { runFractionOfTotal } from "./xy/fraction-of-total";
import { runRowMeansTotals } from "./xy/row-means-totals";
import { runPlotFunction } from "./xy/plot-function";
import { runNonlinearRegression } from "./xy/nonlinear-regression";
import { runBindingKinetics, runBindingSaturation } from "./xy/binding";
import { runEnzymeInhibition } from "./xy/enzyme-inhibition";
import { runDoseResponseSpecial } from "./xy/dose-response-special";
import { runSplineLowess } from "./xy/spline-lowess";
import { runSmoothDifferentiateIntegrate } from "./xy/smooth-differentiate-integrate";
import { runTwoWayAnova } from "./grouped/two-way-anova";
import { runThreeWayAnova } from "./grouped/three-way-anova";
import { runMultipleTTests } from "./grouped/multiple-t-tests";
import { runNestedTTest } from "./nested/nested-t-test";
import { runNestedAnova } from "./nested/nested-anova";
import { runCorrelationMatrix } from "./multiple/correlation-matrix";
import { runMultifactorAnova } from "./multiple/multifactor-anova";
import { runMultipleRegression } from "./multiple/multiple-regression";
import { runMultipleLogisticRegression } from "./multiple/multiple-logistic-regression";
import { runPoissonRegression } from "./multiple/poisson-regression";
import { runPrincipalComponentAnalysis } from "./multiple/principal-component-analysis";
import { runKMeans } from "./multiple/k-means";
import { runHierarchicalClustering } from "./multiple/hierarchical-clustering";
import { runChiSquare } from "./contingency/chi-square";
import { runChiSquareGof } from "./contingency/chi-square-gof";
import { runBinomialTest } from "./contingency/binomial-test";
import { runSurvival } from "./survival/survival-analysis";
import { runCompetingRisks, type CompetingRisksParams } from "./survival/competing-risks";
import { runCox } from "./survival/cox-regression";
import { runMcNemar } from "./contingency/mcnemar";
import { runCoxPH } from "./survival/cox-ph";
import { runExtractRearrange } from "./multiple/extract-rearrange";
import { runSelectTransform } from "./multiple/select-transform";
import { runMixedEffects } from "./mixed/mixed-effects";
import { runBlandAltman } from "./column/bland-altman";
import { runMetaAnalysisAnalysis } from "./column/meta-analysis-run";
import { runDrugSynergyAnalysis } from "./grouped/drug-synergy-run";
import { runNcaAnalysis } from "./xy/nca-run";
import { runIcc } from "./column/icc";
import { runKappa } from "./column/kappa";
import { runRocCurve } from "./column/roc-curve";
import { runFrequencyDistribution } from "./column/frequency-distribution";
import { runTransformData } from "./column/transform-data";
import { runTransformConcentrations } from "./column/transform-concentrations";
import { runNormalize } from "./xy/normalize";
import { runTranspose } from "./column/transpose";
import { runMonteCarlo } from "./simulation/monte-carlo";
import type { ExtractRearrangeParams, MonteCarloParams, SelectTransformParams } from "./types";
import type { TableData } from "../store/types";
import { datasetColumns, readTable, setColumns, type Column } from "../lib/dataset";
import { REPLICATE_TESTS, summaryTableProblem } from "../lib/summary-format";
import { ensurePackages, packageErrorMessage, packageStatus } from "./webr";

/** How every test runs: the columns of its data sets (`sets`, all by default), the
 *  wizard's params, and the row titles, which name the rows in grouped-table results.
 *  `rowGroups` (grouped tables only) is the table's third-factor bands, for the
 *  tests that read them — the others ignore it. */
type Runner = (
  columns: Column[],
  params: AnalysisParams | undefined,
  titles: (string | null)[],
  rowGroups?: TableData["rowGroups"],
) => Promise<AnalysisOutcome>;

interface Analysis {
  label: string;
  /** The exact test these params run ("Welch's t test"), to name a new analysis. */
  name?: (params: AnalysisParams | undefined) => string;
  /** What the toolbar's pill says it is, when its params make it another kind (a mixed model). */
  kind?: (params: AnalysisParams | undefined) => string;
  /** Data columns (holding numbers) the test needs; checked before it is created. */
  minColumns: number;
  /** R packages the test needs (plan 00 registry names). `runAnalysis` installs
   *  them before the test runs and fails clearly when one is unavailable, so
   *  no analysis can start a computation it cannot finish. Absent: none.
   *  A function of params when only some variants need a package (normality
   *  tests: only Anderson–Darling needs `nortest`). */
  requiredPackages?: string[] | ((params: AnalysisParams | undefined) => string[]);
  run: Runner;
}

/** The packages `analysis` needs for these params, resolved. */
const requiredPackagesOf = (analysis: Analysis | undefined, params?: AnalysisParams): string[] =>
  !analysis
    ? []
    : typeof analysis.requiredPackages === "function"
      ? analysis.requiredPackages(params)
      : (analysis.requiredPackages ?? []);

/** A column test from its spec, on values or on a table of summaries. The params cast is
 *  confined here: each spec stays type-checked against its own params. */
const spec = <P>(
  label: string,
  s: ColumnTestSpec<P>,
  requiredPackages?: (params: P | undefined) => string[],
): Analysis => ({
  label,
  name: s.subtitle && ((params) => s.subtitle!(params as P | undefined)),
  minColumns: s.minGroups,
  requiredPackages: requiredPackages && ((params) => requiredPackages(params as P | undefined)),
  run: (columns, params) =>
    (columns.some((c) => c.spread) ? runOnSummaries : runColumnTest)(columns, s, params as P | undefined),
});

export const ANALYSES: Record<AnalysisType, Analysis> = {
  "descriptive-statistics": { label: "Descriptive statistics", minColumns: 1, run: (c) => runDescriptiveStatistics(c) },
  "compare-two-groups": spec("Compare two groups", compareTwoGroupsSpec),
  "one-sample-t": spec("Compare one group to a value", oneSampleTSpec),
  anova: spec("One-way ANOVA", anovaSpec),
  "kruskal-wallis": spec("Kruskal-Wallis test", kruskalWallisSpec),
  "rm-anova": (() => {
    // A mixed-effects model keeps the subjects missing values; else the ANOVA of complete ones.
    const anova = spec("Repeated-measures ANOVA", rmAnovaSpec);
    const mixed = (p: AnalysisParams | undefined) => (p as RmAnovaParams | undefined)?.mixed === true;
    return {
      ...anova,
      name: (p) => (mixed(p) ? "Mixed-effects model" : anova.name!(p)),
      kind: (p) => (mixed(p) ? "Mixed-effects model" : anova.label),
      run: (c, p, t) => (mixed(p) ? runMixedModel(c, p as RmAnovaParams) : anova.run(c, p, t)),
    };
  })(),
  friedman: spec("Friedman test", friedmanSpec),
  // Only Anderson–Darling needs a package (`nortest`); the other three
  // normality tests are base R (or TypeScript, for D'Agostino–Pearson) —
  // so the default Shapiro–Wilk run installs nothing.
  "shapiro-wilk": spec("Normality tests", shapiroWilkSpec, (p) =>
    (p as ShapiroWilkParams | undefined)?.test === "anderson-darling" ? ["nortest"] : [],
  ),
  "kolmogorov-smirnov": spec("Kolmogorov-Smirnov test", kolmogorovSmirnovSpec),
  "one-sample-ks": spec("One-sample Kolmogorov-Smirnov test", oneSampleKsSpec),
  outliers: { label: "Identify outliers", minColumns: 1, run: (c, p) => runOutliers(c, p as OutliersParams) },
  "p-value-stack": {
    label: "Analyze a stack of P values",
    minColumns: 1,
    run: (c, p) => runPValueStack(c, p as PValueStackParams),
  },
  correlation: { label: "Correlation", minColumns: 2, run: (c, p) => runXYCorrelation(c, p as XYCorrelationParams) },
  "linear-regression": {
    ...spec("Linear regression", linearRegressionSpec),
    // Several Y data sets: each regressed on its own, side by side; one: as the spec says.
    run: async (c, p) => {
      const params = p as LinearRegressionParams | undefined;
      // Prism's "Test whether the slopes and intercepts are significantly
      // different": the comparison, not the separate fits — the same runner
      // the standalone "compare-slopes" type uses (MCP audit seq 292: the
      // param must be in the linear-regression schema, reachable via
      // titer_run_analysis). Not forced through the origin (Prism disables
      // the option then), not on a Multiple Variables x/y pair, and
      // unweighted — each refusal is explicit, never a silent reinterpretation.
      if (params?.compareSlopes === true) {
        if (params.forceOrigin || params.fixedPoint !== undefined)
          return Promise.resolve({
            error:
              "Comparing slopes and intercepts is not available when the line is forced through the origin or a fixed point — run it without the constraint.",
          });
        if (params.x !== undefined)
          return Promise.resolve({
            error:
              "Comparing slopes and intercepts needs an XY table with two or more Y data sets — a Multiple Variables table's two named variables make one line, not lines to compare.",
          });
        if ((params.weights ?? "none") !== "none")
          return Promise.resolve({
            error:
              "Comparing slopes and intercepts uses unweighted fits (one residual variance is pooled) — run it without weighting.",
          });
        if (params.replicates === "means")
          return Promise.resolve({
            error:
              "Comparing slopes and intercepts fits each replicate as its own point — averaging replicates at each X is not available for the comparison.",
          });
        if (params.interpolateX !== undefined || params.interpolateY !== undefined || params.runsTest)
          return Promise.resolve({
            error:
              "Interpolation and the runs test report on one fit — they are not available when comparing slopes and intercepts.",
          });
        if (params.yColumn !== undefined)
          return Promise.resolve({
            error:
              "Comparing slopes and intercepts selects Y data sets by name and cannot honour a pinned Y column — fit that data set on its own.",
          });
        const ys = params.ys ?? (params.y !== undefined ? [params.y] : undefined);
        // The comparison keeps its own stats, fit and summary — but the
        // result is stored under this analysis, and a saved result only
        // loads when its testType is the analysis's own (project-file.ts),
        // so the type is this one, not "compare-slopes".
        const out = await runCompareSlopes(c, ys ? { ys } : undefined);
        return "error" in out ? out : { ...out, testType: "linear-regression" as const };
      }
      const ys = params?.ys ?? [];
      if (ys.length > 1) return runLinearRegressions(c, { ...params!, ys });
      const one = ys.length ? { ...params!, y: ys[0], ys: undefined } : params;
      return c.some((col) => col.spread) ? runLineOfSummaries(c, one) : runColumnTest(c, linearRegressionSpec, one);
    },
  },
  "deming-regression": spec("Deming regression", demingRegressionSpec),
  "compare-slopes": {
    label: "Compare slopes and intercepts",
    // X + at least two Y data sets — the runner enforces the per-set minimums.
    minColumns: 3,
    run: (c, p) => runCompareSlopes(c, p as CompareSlopesParams),
  },
  "simple-logistic-regression": {
    label: "Simple logistic regression",
    minColumns: 2,
    run: (c, p) => runSimpleLogisticRegression(c, p as SimpleLogisticRegressionParams),
  },
  "area-under-curve": {
    label: "Area under the curve",
    minColumns: 2,
    run: (c, p) => runAreaUnderCurve(c, p as AreaUnderCurveParams),
  },
  "remove-baseline": {
    label: "Remove baseline",
    minColumns: 1,
    run: (c, p, t) => runRemoveBaseline(c, p as RemoveBaselineParams, t),
  },
  "prune-rows": {
    label: "Prune rows",
    minColumns: 1,
    run: (c, p, t) => runPruneRows(c, p as PruneRowsParams, t),
  },
  "fraction-of-total": {
    label: "Fraction of total",
    minColumns: 1,
    run: (c, p, t) => runFractionOfTotal(c, p as FractionOfTotalParams, t),
  },
  "row-means-totals": {
    label: "Row means and totals",
    minColumns: 1,
    run: (c, p, t) => runRowMeansTotals(c, p as RowMeansTotalsParams, t),
  },
  // minColumns 0: the curves come from an equation + parameters, never from
  // the table — the table is only the analysis's home, so an empty table runs.
  "plot-function": {
    label: "Plot a function",
    minColumns: 0,
    run: (_c, p) => runPlotFunction(p as PlotFunctionParams | undefined),
  },
  "nonlinear-regression": {
    label: "Nonlinear regression",
    minColumns: 2,
    name: (p) =>
      (p as NonlinearRegressionParams | undefined)?.interpolate
        ? "Interpolated standard curve"
        : "Nonlinear regression",
    run: (c, p, t) => runNonlinearRegression(c, p as NonlinearRegressionParams, t),
  },
  "binding-saturation": {
    label: "Binding — Saturation",
    minColumns: 2,
    run: (c, p) => runBindingSaturation(c, p as BindingSaturationParams),
  },
  "binding-kinetics": {
    label: "Binding — Kinetics",
    minColumns: 2,
    run: (c, p) => runBindingKinetics(c, p as BindingKineticsParams),
  },
  // minColumns is a floor only: the global models need X + ≥ 2 Y series
  // (including an uninhibited one), while Morrison needs X + 1 Y series —
  // the runner enforces the per-model minimum.
  "enzyme-inhibition": {
    label: "Enzyme kinetics — Inhibition",
    minColumns: 2,
    run: (c, p) => runEnzymeInhibition(c, p as EnzymeInhibitionParams),
  },
  // minColumns is a floor only: every model needs X + ≥ 2 Y series
  // (control + ≥ 1 shifted curve; full agonist + ≥ 1 partial agonist) —
  // the runner enforces it.
  "dose-response-special": {
    label: "Dose-response — Special (EC50 shift / Schild / operational)",
    minColumns: 2,
    run: (c, p) => runDoseResponseSpecial(c, p as DoseResponseSpecialParams),
  },
  "spline-lowess": {
    label: "Spline and Lowess",
    minColumns: 2,
    run: (c, p) => runSplineLowess(c, p as SplineLowessParams),
  },
  "smooth-differentiate-integrate": {
    label: "Smooth, differentiate or integrate a curve",
    minColumns: 2,
    run: (c, p) => runSmoothDifferentiateIntegrate(c, p as SmoothDifferentiateIntegrateParams),
  },
  "two-way-anova": {
    label: "Two-way ANOVA",
    minColumns: 2,
    run: (c, p, t) => runTwoWayAnova(c, p as TwoWayAnovaParams, t),
  },
  "three-way-anova": {
    label: "Three-way ANOVA",
    minColumns: 2,
    run: (c, p, t, r) => runThreeWayAnova(c, p as ThreeWayAnovaParams, t, r),
  },
  "multiple-t-tests": {
    label: "Multiple t tests",
    minColumns: 2,
    run: (c, p, t) => runMultipleTTests(c, p as MultipleTTestsParams, t),
  },
  // minColumns is a floor only: the runners validate the group and subgroup
  // counts themselves (a nested t test needs exactly 2 groups, a nested
  // ANOVA 3+, each with subcolumns holding values).
  "nested-t-test": {
    label: "Nested t test",
    minColumns: 2,
    requiredPackages: ["lme4"],
    run: (c, p) => runNestedTTest(c, p),
  },
  "nested-anova": {
    label: "Nested one-way ANOVA",
    minColumns: 3,
    requiredPackages: ["lme4"],
    run: (c, p) => runNestedAnova(c, p as NestedAnovaParams),
  },
  "correlation-matrix": {
    label: "Correlation matrix",
    minColumns: 2,
    run: (c, p) => runCorrelationMatrix(c, p as CorrelationParams),
  },
  "multiple-regression": {
    label: "Multiple regression",
    minColumns: 2,
    // The residual diagnostics' Anderson–Darling test needs `nortest`
    // (the other three normality tests are base R or TypeScript).
    requiredPackages: ["nortest"],
    run: (c, p) => runMultipleRegression(c, p as MultipleRegressionParams),
  },
  "multifactor-anova": {
    label: "Multifactor ANOVA",
    // minColumns is a floor only: the response is the one numeric column a
    // table can hold (the factors may be text), so a 2-column table runs —
    // the runner validates the response and the factors itself.
    minColumns: 1,
    run: (c, p) => runMultifactorAnova(c, p as MultifactorAnovaParams),
  },
  "multiple-logistic-regression": {
    label: "Multiple logistic regression",
    minColumns: 2,
    run: (c, p) => runMultipleLogisticRegression(c, p as MultipleLogisticRegressionParams),
  },
  "poisson-regression": {
    label: "Poisson regression",
    minColumns: 2,
    run: (c, p) => runPoissonRegression(c, p as PoissonRegressionParams),
  },
  "principal-component-analysis": {
    label: "Principal component analysis",
    minColumns: 2,
    run: (c, p, t) => runPrincipalComponentAnalysis(c, p as PrincipalComponentAnalysisParams, t),
  },
  "k-means": {
    label: "K-means clustering",
    minColumns: 2,
    run: (c, p, t) => runKMeans(c, p as KMeansParams, t),
  },
  "hierarchical-clustering": {
    label: "Hierarchical clustering",
    minColumns: 2,
    run: (c, p, t) => runHierarchicalClustering(c, p as HclustParams, t),
  },
  "chi-square": {
    label: "Chi-square or Fisher's exact test",
    minColumns: 2,
    run: (c, p) => runChiSquare(c, p as ChiSquareParams),
  },
  "chi-square-gof": {
    label: "Chi-square goodness of fit",
    minColumns: 1,
    run: (c, p, t) => runChiSquareGof(c, p as ChiSquareGofParams, t),
  },
  "binomial-test": {
    label: "Binomial test",
    minColumns: 1,
    run: (c, p, t) => runBinomialTest(c, p as BinomialTestParams, t),
  },
  mcnemar: { label: "McNemar's test", minColumns: 2, run: (c, p) => runMcNemar(c, p as McNemarParams) },
  survival: {
    label: "Survival analysis",
    minColumns: 3,
    requiredPackages: ["survival"],
    run: (c, p) => runSurvival(c, p as SurvivalParams),
  },
  // Competing risks (plane2 lane G): registered, in the MCP params schema
  // and the wizard; a stacked-step graph is the scoped remainder. No
  // requiredPackages — pure arithmetic (competing-risks.ts).
  "competing-risks": {
    label: "Cumulative incidence (competing risks)",
    minColumns: 2,
    run: async (c, p) => runCompetingRisks(c, p as CompetingRisksParams),
  },
  cox: {
    label: "Cox proportional hazards regression",
    minColumns: 3,
    requiredPackages: ["survival"],
    run: (c, p) => runCox(c, p as CoxParams),
  },
  "cox-proportional-hazards": {
    label: "Cox proportional-hazards regression",
    minColumns: 3,
    requiredPackages: ["survival"],
    run: (c, p) => runCoxPH(c, p as CoxPHParams),
  },
  "mixed-effects": {
    label: "Mixed-effects model",
    minColumns: 3,
    requiredPackages: ["lme4", "lmerTest"],
    run: (c, p) => runMixedEffects(c, p as MixedEffectsParams),
  },
  "bland-altman": { label: "Bland-Altman method comparison", minColumns: 2, run: (c) => runBlandAltman(c) },
  "meta-analysis": {
    label: "Meta-analysis (pool studies)",
    minColumns: 2,
    run: (c, p, t) => runMetaAnalysisAnalysis(c, p as MetaAnalysisParams, t),
  },
  "nca-pk": {
    label: "NCA pharmacokinetics (AUC, half-life, clearance)",
    minColumns: 2,
    run: (c, p) => runNcaAnalysis(c, p as NcaParams),
  },
  "drug-synergy": {
    label: "Drug combination synergy (Bliss / HSA / Loewe / ZIP)",
    minColumns: 2,
    run: (c, p, t) => runDrugSynergyAnalysis(c, p as DrugSynergyParams, t),
  },
  icc: { label: "Intraclass correlation (ICC)", minColumns: 2, run: (c) => runIcc(c) },
  kappa: { label: "Kappa (categorical agreement)", minColumns: 2, run: (c) => runKappa(c) },
  // minColumns 1: the truth column may be text ("Diseased"/"Healthy"), so a
  // table can hold only one numeric column (the score) — the runner checks
  // the truth column and the pairing itself.
  "roc-curve": { label: "ROC curve", minColumns: 1, run: (c, p) => runRocCurve(c, p as RocParams) },
  "frequency-distribution": {
    label: "Frequency distribution",
    minColumns: 1,
    run: (c, p) => runFrequencyDistribution(c, p as FrequencyDistributionParams),
  },
  "transform-data": {
    label: "Transform data",
    minColumns: 1,
    run: (c, p) => runTransformData(c, p as TransformDataParams),
  },
  "transform-concentrations": {
    label: "Transform concentrations",
    minColumns: 1,
    run: (c, p) => runTransformConcentrations(c, p as TransformConcentrationsParams),
  },
  "normalize": {
    label: "Normalize",
    minColumns: 1,
    run: (c, p, t) => runNormalize(c, p as NormalizeParams, t),
  },
  // minColumns is a floor only: compare-two-groups needs 2 data sets, the
  // others 1 — the runner validates per target (as enzyme-inhibition does
  // for its per-model minimum).
  "monte-carlo": {
    label: "Monte Carlo simulation",
    minColumns: 1,
    run: (c, p, t) => runMonteCarlo(c, p as MonteCarloParams, t),
  },
  "transpose": {
    label: "Transpose rows/columns",
    minColumns: 1,
    run: (c, _p, t) => runTranspose(c, t),
  },
  "extract-rearrange": {
    label: "Extract and rearrange",
    // minColumns is a floor only: a Column extract needs just one numeric
    // column (the response), XY needs two — the wizard offers only what
    // the table holds, and the runner validates per target.
    minColumns: 1,
    run: (c, p, t) => runExtractRearrange(c, p as ExtractRearrangeParams, t),
  },
  "select-transform": {
    label: "Select and transform",
    // minColumns is a floor only: the runner validates each named variable
    // (a transform needs numbers) — the wizard offers only what the table holds.
    minColumns: 1,
    run: (c, p, t) => runSelectTransform(c, p as SelectTransformParams, t),
  },
};

/** The name an analysis node carries, from its type + params — ONE derivation
 *  for creation (createAnalysis) and for Change Parameters (Apply): the test's
 *  subtitle plus the post-hoc short label ("One-way ANOVA + Dunnett (vs. vehicle)").
 *  Types whose params carry no post-hoc read as their plain label/subtitle, so a
 *  fresh node and an edited node agree. A post-hoc the short labels don't cover
 *  leaves the title bare rather than inventing a name. */
export const analysisTitle = (type: AnalysisType, params: AnalysisParams | undefined): string => {
  const base = ANALYSES[type].name?.(params) ?? ANALYSES[type].label;
  const short = posthocShort(params as { posthoc?: string; control?: string } | undefined);
  return short ? `${base} + ${short}` : base;
};

/** The title Apply should set, or null to leave it alone: rename only while the
 *  title is still the derived one for the old params — a hand-renamed (or legacy
 *  rich) title keeps its name, and an unchanged derivation is a no-op. */
export const titleAfterApply = (
  type: AnalysisType,
  oldParams: AnalysisParams | undefined,
  oldName: string,
  newParams: AnalysisParams | undefined,
): string | null => {
  if (oldName !== analysisTitle(type, oldParams)) return null;
  const next = analysisTitle(type, newParams);
  return next === oldName ? null : next;
};

/** Whether the wizard for `type` may run: `blocked` when a required package
 *  already failed to install (the Run button stays disabled and the dialog
 *  shows `message` plus Retry); a `not-loaded` package does not block — the
 *  analysis installs it on first run. */
export function packageGate(type: AnalysisType, params?: AnalysisParams): {
  blocked: boolean;
  message: string | null;
  packages: string[];
} {
  const required = requiredPackagesOf(ANALYSES[type], params);
  const failed = required.filter((n) => packageStatus(n).status === "failed");
  if (!failed.length) return { blocked: false, message: null, packages: required };
  const detail = failed.map((n) => packageStatus(n).error ?? `The R package “${n}” could not be installed.`).join(" ");
  return {
    blocked: true,
    message: `${failed.map((n) => `“${n}”`).join(", ")} ${failed.length > 1 ? "are" : "is"} unavailable — ${detail}`,
    packages: failed,
  };
}

// One result per test, params and the exact column readings it ran on, shared
// by everyone who asks: the analysis view and the graphs' overlays read the
// same run, so R works once. The key is built from the identities of the
// Column objects the runner received, the row titles and the row groups,
// plus a fingerprint of everything the report (`withReport`) reads from the
// whole table — its data-set names and which hold numbers, and the first
// two rows holding any value (the chi-square conclusion names them). The
// dataset reader shares unchanged Column objects across table versions and
// gives a changed reading a new object (dataset.ts incremental path), so an
// edit to a column this analysis does not read reuses the earlier result
// instead of re-running R on identical inputs — at 500k rows that re-run
// (marshal + compute, serially queued behind every other linked analysis)
// is seconds per keystroke. An edit to a read column, a title, the row
// groups, or anything the fingerprint covers still re-runs, and a full
// (non-incremental) read rebuilds every column object, so reuse simply
// misses there. The cache is capped oldest-first by entry count AND by
// retained output size (Med#47): outcomes are not always small — a
// 500k-row analysis retains residuals/curves per row, so 256 entries can
// pin hundreds of millions of numbers. Each settled outcome's retained
// size is estimated once (see `estimateOutcomeSize`) and counted against
// a total budget; the oldest entries are evicted until both caps hold.
const resultCache = new Map<string, Promise<AnalysisOutcome>>();
const RESULT_CACHE_CAP = 256;
/** Total retained scalar/string slots across all cached outcomes. */
export const RESULT_CACHE_SIZE_CAP = 4_000_000;
const resultSizes = new Map<string, number>();
let resultSizeTotal = 0;

/** Estimated retained size of an outcome: one unit per scalar slot, plus
 *  string lengths, plus one per object key — a monotone proxy for the
 *  heap the cached promise keeps alive. Traversal is capped so measuring
 *  a huge outcome stays cheaper than retaining it was. Exported for the
 *  lane pin (tests/plane12/a.ts). */
export function estimateOutcomeSize(outcome: unknown, budget = 1_000_000): number {
  let size = 0;
  const seen = new Set<object>();
  const visit = (v: unknown): void => {
    if (size >= budget || v == null) return;
    if (typeof v === "number" || typeof v === "boolean") {
      size += 1;
    } else if (typeof v === "string") {
      size += 1 + v.length;
    } else if (typeof v === "object") {
      if (seen.has(v)) return;
      seen.add(v);
      if (Array.isArray(v)) {
        for (const item of v) visit(item);
      } else {
        for (const [k, val] of Object.entries(v)) {
          size += 1 + k.length;
          visit(val);
          if (size >= budget) return;
        }
      }
    }
  };
  visit(outcome);
  return size;
}

/** Evict oldest-first until both cache caps hold (never evicting `keep`
 *  unless it alone exceeds the size budget). */
function pruneResultCache(keep: string): void {
  while (resultCache.size > RESULT_CACHE_CAP || resultSizeTotal > RESULT_CACHE_SIZE_CAP) {
    const oldest = resultCache.keys().next().value;
    if (oldest === undefined || (oldest === keep && resultCache.size <= 1)) break;
    resultCache.delete(oldest);
    resultSizeTotal -= resultSizes.get(oldest) ?? 0;
    resultSizes.delete(oldest);
    if (oldest === keep) break;
  }
}
// Which cache keys each table version asked for, so evictAnalysisResults
// can drop exactly that version's runs (L8) from the identity-keyed cache.
const resultKeysByData = new WeakMap<TableData, Set<string>>();
const objectIds = new WeakMap<object, number>();
let nextObjectId = 1;
const objectId = (o: object): number => {
  const found = objectIds.get(o);
  if (found !== undefined) return found;
  const id = nextObjectId++;
  objectIds.set(o, id);
  return id;
};

/** The first two rows (ascending) holding a value in any of `columns` —
 *  what the chi-square conclusion names. `Infinity` where fewer than two
 *  rows hold values. Each column's `rows` is ascending, so the scan stops
 *  at the second candidate. */
function firstValueRows(columns: Column[]): [number, number] {
  let first = Infinity;
  let second = Infinity;
  for (const c of columns) {
    for (const r of c.rows) {
      if (r >= second) break;
      if (r < first) {
        second = first;
        first = r;
      } else if (r > first && r < second) second = r;
    }
  }
  return [first, second];
}

/** Drop a version's cached runs (undo-window / tab-close eviction, L8):
 *  a WeakMap alone still pins every run's outcome — residuals and all —
 *  for as long as undo history retains the version. Eviction only drops
 *  the memoized promise; the next ask recomputes identically. */
export function evictAnalysisResults(data: TableData): void {
  const keys = resultKeysByData.get(data);
  if (!keys) return;
  for (const key of keys) {
    resultCache.delete(key);
    resultSizeTotal -= resultSizes.get(key) ?? 0;
    resultSizes.delete(key);
  }
  resultKeysByData.delete(data);
}

// A P value that came back empty, on data no check foresaw, is said, never left a bare "—".
function sayBlanks(outcome: AnalysisOutcome): AnalysisOutcome {
  if ("error" in outcome) return outcome;
  const blank =
    outcome.stats.some((s) => s.p && s.value == null) || (outcome.comparisons ?? []).some((c) => c.p == null);
  return blank
    ? { ...outcome, notes: `${outcome.notes ?? ""} A P value shown “—” can't be computed on these data.`.trim() }
    : outcome;
}

export function runAnalysis(
  testType: AnalysisType,
  data: TableData,
  params?: AnalysisParams,
): Promise<AnalysisOutcome> {
  const analysis = Object.hasOwn(ANALYSES, testType) ? ANALYSES[testType] : undefined;
  if (!analysis) return Promise.resolve({ error: `Unknown analysis type: ${String(testType)}` });
  const table = readTable(data);
  // A test that needs raw replicates cannot run on a summary table — the
  // launcher blocks it first, but a stale node (or a graph overlay) still
  // lands here, so the run itself refuses with the same message.
  if ((REPLICATE_TESTS as readonly string[]).includes(testType)) {
    const problem = summaryTableProblem(data, analysis.label);
    if (problem) return Promise.resolve({ error: problem });
  }
  // A data set or a column the analysis names (a regression's Y…) must still be there.
  // Enzyme inhibition names several Y series (its `y` is a string[]), so an
  // array `y` is spread — a bare array here would stringify to one bogus
  // comma-joined column name and every wizard-created inhibition fit would
  // fail the check below (found in the plan-17 GUI pass: the wizard always
  // sets `y`, so its fits hit this path while the `y`-less fixtures did not).
  // prettier-ignore
  const named = params as
    { x?: string; y?: string | string[]; ys?: string[]; y2?: string; column?: string; controls?: string[]; dependent?: string; reference?: string; control?: string; compareWith?: string; predictors?: string[]; datasets?: string[]; time?: string; status?: string; covariates?: string[]; stratifyBy?: string } | undefined;
  // `control` is a column name only where a runner reads it as one — the
  // two/three-way and multifactor ANOVAs' control is a group, row, cell or
  // term-level label ("A (Day 1)"), never a column, and their runners
  // validate it themselves with a clear error (runPosthoc: "The control
  // cell … holds no data"). Gating it here would refuse every Dunnett run
  // with a control.
  const control =
    testType === "two-way-anova" || testType === "three-way-anova" || testType === "multifactor-anova"
      ? undefined
      : named?.control;
  // prettier-ignore
  const chosen = [
    ...(Array.isArray(named?.y) ? named.y : named?.y !== undefined ? [named.y] : []),
    ...(named?.ys ?? []),
    named?.x, named?.y2, named?.column, ...(named?.controls ?? []), named?.dependent, named?.reference, control, named?.compareWith, ...(named?.predictors ?? []), ...(named?.datasets ?? []), named?.time, named?.status, ...(named?.covariates ?? []),
  ];
  // (FF-F17) `stratifyBy` is NOT in the gate: no runner reads it — only the
  // survival-curves graph overlay, which draws unstratified when the column
  // is gone — so a renamed or deleted stratify column used to error the
  // whole Cox analysis at this gate.
  const gone =
    params?.sets?.find((name) => !table.sets.some((s) => s.name === name)) ??
    chosen.find(
      (name) =>
        name !== undefined &&
        // A Y data set's replicates pool (see datasetColumns): "Control"
        // names "Control_1..3", so it counts as present — as does a set's
        // own name ("A" for an XY table's "A:Y1" replicates), which is how
        // the runners address a data set.
        !table.columns.some((c) => c.name === name) &&
        !table.sets.some((s) => s.name === name) &&
        datasetColumns(table.columns, name).length === 0,
    );
  if (gone) return Promise.resolve({ error: missingColumn(gone) });
  const columns = params?.sets ? setColumns(table, params.sets) : table.columns;
  // The cache key (see the cache comment above): the runner's exact inputs
  // by identity, plus the whole-table fingerprint the report reads.
  const fingerprint = `${table.sets.map((s) => `${s.name}${s.columns.some((c) => c.values.length > 0) ? 1 : 0}`).join(",")}#${firstValueRows(table.columns).join(",")}`;
  const key = `${testType} ${JSON.stringify(params ?? null)} #${columns.map((c) => objectId(c)).join(",")} #${objectId(table.titles)} #${JSON.stringify(data.rowGroups ?? null)} #${fingerprint}`;
  let keys = resultKeysByData.get(data);
  if (!keys) resultKeysByData.set(data, (keys = new Set()));
  keys.add(key);
  let result = resultCache.get(key);
  if (!result) {
    const drop = () => {
      if (resultCache.get(key) === result) {
        resultCache.delete(key);
        resultSizeTotal -= resultSizes.get(key) ?? 0;
        resultSizes.delete(key);
      }
    };
    result = (async () => {
      // A package-dependent test installs its packages first; a failure is a
      // user-facing error, never a raw R error — and the run is not cached,
      // so asking again retries the install.
      const required = requiredPackagesOf(analysis, params);
      if (required.length) {
        try {
          await ensurePackages(required);
        } catch (err) {
          drop();
          return { error: packageErrorMessage(err) };
        }
      }
      try {
        const outcome = await analysis.run(columns, params, table.titles, data.rowGroups);
        // A failed run is not cached — whether the runner threw (below) or
        // returned an error outcome (a bad fit, a timeout, a cancel): asking
        // again runs it for real instead of replaying the stale error.
        // Without this, the Retry button after a timeout/cancel was a no-op.
        if ("error" in outcome) {
          drop();
          return outcome;
        }
        // Every result opens with a report (data analyzed, plain-words
        // summary, assumption checks); a report part that fails is left
        // out, never the result — so a report failure falls back to the
        // bare result instead of failing the run.
        const reported = await withReport(testType, params, data, columns, outcome).catch(() => outcome);
        return sayBlanks(reported);
      } catch (err: unknown) {
        // A failure (an R error, R not starting) is shown, not kept: asking again retries.
        drop();
        return { error: `Could not run the test: ${err instanceof Error ? err.message : String(err)}` };
      }
    })();
    resultCache.set(key, result);
    // Retained-size accounting (Med#47): once the outcome settles, charge
    // its estimated size against the budget and prune oldest-first. A
    // settled entry evicted meanwhile (drop/prune) charges nothing.
    void result.then((outcome) => {
      if (resultCache.get(key) !== result || "error" in outcome) return;
      const size = estimateOutcomeSize(outcome);
      resultSizeTotal += size - (resultSizes.get(key) ?? 0);
      resultSizes.set(key, size);
      pruneResultCache(key);
    }, () => undefined);
    pruneResultCache(key);
  }
  return result;
}
