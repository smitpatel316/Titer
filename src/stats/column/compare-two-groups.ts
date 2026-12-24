// Compare two groups — one wizard-driven test that resolves to Student's t,
// Welch's t, a paired t test, their lognormal forms, Mann-Whitney, or Wilcoxon signed-rank,
// based on `paired` / `gaussian` / `equalVariance` / `ratio` / `lognormal` / `tails`. Mirrors GraphPad Prism's
// cascade of questions instead of listing every variant as its own test.
import type { Column, CompareTwoGroupsParams, StatRow } from "../types";
import {
  JZS_DEFAULT_PRIOR_SCALE_R,
  TOST_DEFAULT_ALPHA,
  bayesFactorRows,
  bayesTostParamError,
  contrastSe,
  hasEquivalenceBounds,
  tostRows,
  tostStandardizedRows,
} from "../bayes-tost";
import { canonicalLevelOf, levelsOf } from "../../lib/dataset";
import { labelPredictorError } from "../multiple/predictors";
import {
  ciRows,
  dataGroups,
  declareGroups,
  extremeScale,
  identical,
  missingColumn,
  noDifference,
  noScatter,
  matchedRowsNote,
  pairedGroups,
  pooledTies,
  pRow,
  R_EFFECT_CI,
  R_HEDGES,
  rAlt,
  sameDifferences,
  rBool,
  type ColumnTestSpec,
  type Group,
  type Summarized,
} from "./base";
import { mannWhitneyMinP, unreachablePWarning, wilcoxonMinP } from "./rank-min-p";

const DEFAULTS: CompareTwoGroupsParams = {
  paired: false,
  gaussian: true,
  equalVariance: true,
  ratio: false,
  tails: "two-sided",
  effectSizes: true,
};

/** A partial params object (e.g. a field stripped on load) still runs —
// the missing fields fall back to the defaults instead of reaching R as
// `undefined` (BUG-REPORT #26). */
const withDefaults = (params: CompareTwoGroupsParams | undefined): CompareTwoGroupsParams => ({
  ...DEFAULTS,
  ...params,
});

/** The JZS Bayes factor exists for the pooled Student variants only (seq 938):
 *  two-sided, Gaussian, and paired (any) or unpaired with equal variances —
 *  Welch's fractional-df t and the rank tests have no standard JZS form. */
const bayesSupported = (p: CompareTwoGroupsParams) =>
  p.bayesFactor === true && p.gaussian && p.tails === "two-sided" && (p.paired || p.equalVariance);

/** BF + TOST rows (seq 938) for one contrast, on its tested scale: `estimate` is
 *  the mean difference, or the log ratio for the ratio/lognormal variants. */
function bayesTostRows(
  v: Record<string, number | null>,
  groups: { n: number }[],
  p: CompareTwoGroupsParams,
  estimate: number | null,
  ciLo: number | null,
  ciHi: number | null,
): StatRow[] {
  const rows: StatRow[] = [];
  const t = v.t ?? null;
  const df = v.df ?? null;
  if (bayesSupported(p) && t !== null && df !== null) {
    const n0 = groups[0]?.n ?? 0;
    const n1 = groups[1]?.n ?? 0;
    const effectiveN = p.paired ? n0 : (n0 * n1) / (n0 + n1);
    rows.push(
      ...bayesFactorRows({
        t,
        effectiveN,
        df,
        priorScaleR: p.bayesPriorScaleR ?? JZS_DEFAULT_PRIOR_SCALE_R,
      }),
    );
  }
  if (p.gaussian && hasEquivalenceBounds(p)) {
    if (p.equivalenceScale === "standardized") {
      // δ-scale bounds (Round 28 fallthrough): δ̂ = t·s with s from the
      // group sizes — √(1/n0 + 1/n1) unpaired, 1/√n paired — under the
      // same t/df the rows already carry (Welch df included, like the
      // d CI). The raw path below is unchanged.
      const n0 = groups[0]?.n ?? 0;
      const n1 = groups[1]?.n ?? 0;
      const deltaPerT = p.paired ? (n0 > 0 ? 1 / Math.sqrt(n0) : null) : n0 > 0 && n1 > 0 ? Math.sqrt(1 / n0 + 1 / n1) : null;
      rows.push(
        ...tostStandardizedRows({
          t,
          df,
          deltaPerT,
          lower: p.equivalenceLower,
          upper: p.equivalenceUpper,
          alpha: p.equivalenceAlpha ?? TOST_DEFAULT_ALPHA,
        }),
      );
    } else {
      rows.push(
        ...tostRows({
          estimate,
          se: contrastSe(estimate, t, df, ciLo, ciHi),
          df,
          lower: p.equivalenceLower,
          upper: p.equivalenceUpper,
          alpha: p.equivalenceAlpha ?? TOST_DEFAULT_ALPHA,
        }),
      );
    }
  }
  return rows;
}

/** The methods-text sentences for the seq-938 extras (asked for or not, they
 *  describe the rows only when the extras actually ran). */
function bayesTostNote(p: CompareTwoGroupsParams): string {
  let s = "";
  if (bayesSupported(p)) {
    const r = p.bayesPriorScaleR ?? JZS_DEFAULT_PRIOR_SCALE_R;
    s +=
      ` Bayes factor: the two-sided JZS BF10 uses a Cauchy prior-scale r = ${Number(r.toFixed(4))} ` +
      `on the standardized effect (BF10 > 1 favours the alternative; BF01 = 1/BF10 favours the null); ` +
      `BF10 across r in [0.1, 2.0] is tabled as a robustness curve.`;
  }
  if (p.gaussian && hasEquivalenceBounds(p)) {
    const alpha = p.equivalenceAlpha ?? TOST_DEFAULT_ALPHA;
    const scale = p.paired ? (p.ratio ? "log-ratio" : "difference") : p.lognormal ? "log" : "difference";
    s +=
      p.equivalenceScale === "standardized"
        ? ` Equivalence (TOST): two one-sided noncentral-t tests at alpha = ${alpha} against bounds ` +
          `[${p.equivalenceLower}, ${p.equivalenceUpper}] in standardized (Cohen's d) units on the ${scale} scale; the effect is equivalent ` +
          `when the ${Number(((1 - 2 * alpha) * 100).toFixed(2))}% CI for the standardized effect lies inside the bounds.`
        : ` Equivalence (TOST): two one-sided tests at alpha = ${alpha} against bounds ` +
          `[${p.equivalenceLower}, ${p.equivalenceUpper}] on the ${scale} scale; the effect is equivalent ` +
          `when the ${Number(((1 - 2 * alpha) * 100).toFixed(2))}% CI lies inside the bounds.`;
  }
  return s;
}

function subtitle(p: CompareTwoGroupsParams): string {
  if (!p.gaussian) return p.paired ? "Wilcoxon matched-pairs signed rank test" : "Mann-Whitney test";
  if (p.paired) return p.ratio ? "Ratio paired t test" : "Paired t test";
  if (p.lognormal) return p.equalVariance ? "Lognormal t test" : "Lognormal Welch's t test";
  return p.equalVariance ? "Unpaired t test" : "Welch's t test";
}

function notes(p: CompareTwoGroupsParams): string {
  const tail = p.tails === "two-sided" ? "Two-tailed P value." : "One-tailed P value.";
  if (!p.gaussian) {
    return p.paired
      ? `Non-parametric: no normality assumption on the paired differences. ${tail}`
      : `Non-parametric: no normality assumption. ${tail}`;
  }
  if (p.paired) {
    return p.ratio
      ? `Compares the ratio between pairs (log-transformed) instead of the difference — for data ` +
          `where a proportional change is more meaningful. Assumes the ratios are log-normally distributed. ${tail}`
      : `Assumes the paired differences are sampled from a normal distribution. ${tail}`;
  }
  if (p.lognormal) {
    return (
      `Compares the two groups' geometric means: a t test on the logarithms of the values, for data sampled ` +
      `from lognormal distributions${p.equalVariance ? " with equal variances of the logarithms" : " (Welch–Satterthwaite df)"}. ${tail}`
    );
  }
  return p.equalVariance
    ? `Assumes both groups are sampled from normal distributions with equal variances. ${tail} ` +
        `Glass's Δ standardises the mean difference by the second group's SD; the effect-size 95% CIs come from the t statistic's noncentrality parameter.`
    : `Assumes normal distributions but allows unequal variances (Welch–Satterthwaite df). ${tail} ` +
        `Glass's Δ standardises the mean difference by the second group's SD; the effect-size 95% CIs come from the t statistic's noncentrality parameter (Welch df).`;
}

function rCode(groups: Group[], p: CompareTwoGroupsParams): string {
  const decl = declareGroups(groups);
  const alt = `alternative="${rAlt(p.tails)}"`;
  if (!p.gaussian) {
    // The Hodges-Lehmann estimate and its CI come from wilcox.test's conf.int
    // (already requested); the paired matched-pairs rank-biserial correlation
    // (Kerby 1958: (V+ − V−)/(V+ + V−) over the non-zero differences' ranks)
    // is returned alongside — the unpaired AUC/rank-biserial are pure
    // transforms of W and the group sizes, computed in `rows` below.
    return (
      `${decl};w<-suppressWarnings(${p.paired ? "wilcox.test(g0,g1,paired=TRUE" : "wilcox.test(g0,g1"},${alt},conf.int=TRUE));` +
      (p.paired
        ? `d<-g0-g1;z<-d[d!=0];rk<-rank(abs(z));rb<-(sum(rk[z>0])-sum(rk[z<0]))/sum(rk);` +
          `c(W=unname(w$statistic),p=w$p.value,hl=unname(w$estimate),hlLo=w$conf.int[1],hlHi=w$conf.int[2],al=attr(w$conf.int,"conf.level"),mdn=median(g0)-median(g1),rb=rb)`
        : `ra<-rank(c(g0,g1));sa<-sum(ra[seq_along(g0)]);` +
          `c(W=unname(w$statistic),p=w$p.value,hl=unname(w$estimate),hlLo=w$conf.int[1],hlHi=w$conf.int[2],al=attr(w$conf.int,"conf.level"),mdn=median(g0)-median(g1),sa=sa,sb=sum(ra)-sa)`)
    );
  }
  if (p.paired && p.ratio) {
    // log(g0/g1) overflows when a ratio leaves double range (1e308/1e-308);
    // log(g0)−log(g1) stays finite. Only the overflowing pairs switch form.
    const ratioOverflows = groups[0].values.some((v, i) => {
      const r = v / groups[1].values[i]!;
      return !Number.isFinite(r) || r === 0;
    });
    const lrExpr = ratioOverflows ? "log(g0)-log(g1)" : "log(g0/g1)";
    return (
      `${decl};lr<-${lrExpr};tt<-t.test(lr,${alt});` +
      `c(t=unname(tt$statistic),df=unname(tt$parameter),p=tt$p.value,` +
      `gmr=exp(unname(tt$estimate)),ci_lo=exp(tt$conf.int[1]),ci_hi=exp(tt$conf.int[2]))`
    );
  }
  // Extreme magnitudes: run t.test on values scaled by a power of two (exact;
  // t, df and effect sizes are scale-invariant) and multiply the difference
  // estimates back — raw sums of squares overflow to Inf (t collapses to 0)
  // or underflow to 0 ("essentially constant") in R (L2).
  const scale = extremeScale(groups.slice(0, 2).flatMap((g) => g.values));
  const scaleStmt = scale === 1 ? "" : `g0<-g0/${scale};g1<-g1/${scale};`;
  const back = scale === 1 ? "" : `*${scale}`;
  if (p.paired) {
    return (
      // Effect size: the mean difference in SDs of the differences. Its 95%
      // CI (and Hedges' g's) by noncentral-t inversion: t = d·√n, so the
      // ncp's CI scales by 1/√n; one-tailed, the one-sided bound instead.
      `${decl};${scaleStmt}tt<-t.test(g0,g1,paired=TRUE,${alt});${R_HEDGES};${R_EFFECT_CI};d<-mean(g0-g1)/sd(g0-g1);` +
      `tc<-if("${rAlt(p.tails)}"=="two.sided")tci(tt$statistic,tt$parameter)else tci1(tt$statistic,tt$parameter,"${rAlt(p.tails)}");` +
      `s<-1/sqrt(length(g0));dLo=tc[1]*s;dHi=tc[2]*s;` +
      `c(t=unname(tt$statistic),df=unname(tt$parameter),p=tt$p.value,` +
      `md=unname(tt$estimate)${back},ci_lo=tt$conf.int[1]${back},ci_hi=tt$conf.int[2]${back},` +
      `r2=unname(tt$statistic^2/(tt$statistic^2+tt$parameter)),d=d,g=d*J(length(g0)-1),` +
      `dLo=dLo,dHi=dHi,gLo=dLo*J(length(g0)-1),gHi=dHi*J(length(g0)-1))`
    );
  }
  if (p.lognormal) {
    return (
      `${decl};tt<-t.test(log(g0),log(g1),var.equal=${rBool(p.equalVariance)},${alt});` +
      `c(t=unname(tt$statistic),df=unname(tt$parameter),p=tt$p.value,gm0=exp(mean(log(g0))),gm1=exp(mean(log(g1))),` +
      `gmr=exp(unname(tt$estimate[1]-tt$estimate[2])),ci_lo=exp(tt$conf.int[1]),ci_hi=exp(tt$conf.int[2]))`
    );
  }
  // Effect size: the mean difference in pooled SDs, whichever t test runs. The F test of
  // the variances puts the larger on top (F ≥ 1), as Prism does: the same P either way.
  // Glass's Δ (seq 161) standardises the same difference by the SECOND group's SD —
  // the control group in Prism's difference (first minus second); the label says so.
  // The 95% CIs of d, g and Δ come from the t statistic's noncentrality CI (`tci`):
  // d's scales by √(1/n0 + 1/n1), g's by Hedges' J, Δ's by the pooled-to-control SD
  // ratio (the ratio held fixed, as in R's `effectsize`); one-tailed, the one-sided
  // bound instead (`tci1`). Welch's t uses its own (fractional) df.
  return (
    `${decl};${scaleStmt}tt<-t.test(g0,g1,var.equal=${rBool(p.equalVariance)},${alt});vt<-if(var(g0)>=var(g1))var.test(g0,g1) else var.test(g1,g0);${R_HEDGES};${R_EFFECT_CI};` +
    `n0<-length(g0);n1<-length(g1);d<-(mean(g0)-mean(g1))/sqrt(((n0-1)*var(g0)+(n1-1)*var(g1))/(n0+n1-2));` +
    `sp<-sqrt(((n0-1)*var(g0)+(n1-1)*var(g1))/(n0+n1-2));sc<-sd(g1);gl<-if(sc>0)(mean(g0)-mean(g1))/sc else NA;` +
    `tc<-if("${rAlt(p.tails)}"=="two.sided")tci(tt$statistic,tt$parameter)else tci1(tt$statistic,tt$parameter,"${rAlt(p.tails)}");` +
    `s<-sqrt(1/n0+1/n1);dLo=tc[1]*s;dHi=tc[2]*s;rs<-if(sc>0)sp/sc else NA;` +
    `c(t=unname(tt$statistic),df=unname(tt$parameter),p=tt$p.value,` +
    `md=unname(tt$estimate[1]-tt$estimate[2])${back},ci_lo=tt$conf.int[1]${back},ci_hi=tt$conf.int[2]${back},` +
    `r2=unname(tt$statistic^2/(tt$statistic^2+tt$parameter)),` +
    `d=d,g=d*J(n0+n1-2),gl=gl,` +
    `dLo=dLo,dHi=dHi,gLo=dLo*J(n0+n1-2),gHi=dHi*J(n0+n1-2),glLo=dLo*rs,glHi=dHi*rs,` +
    `F=unname(vt$statistic),Fdfn=unname(vt$parameter[1]),Fdfd=unname(vt$parameter[2]),Fp=vt$p.value,Finf=if(isTRUE(is.infinite(vt$statistic)))1 else 0)`
  );
}

/** The two groups a Multiple Variables t test compares: the response variable's values
 *  split by the grouping variable's levels, in first-appearance order — or what is wrong
 *  with the assignment. Only the rows holding a response value and a level count; a row
 *  with a blank level, or a non-numeric response, is left out, as pairUp leaves such
 *  rows out of a paired test. */
function splitByGroup(columns: Column[], p: CompareTwoGroupsParams): Group[] | { error: string } {
  if (p.response === undefined)
    return { error: "Pick a response variable — run the analysis again and choose the variables." };
  if (p.groupBy === undefined)
    return { error: "Pick a grouping variable — run the analysis again and choose the variables." };
  if (p.paired)
    return {
      error:
        "A paired t test compares two variables row by row — pick the two variables instead of a grouping variable.",
    };
  const response = columns.find((c) => c.name === p.response);
  if (!response) return { error: missingColumn(p.response) };
  if (!response.values.length) return { error: `“${p.response}” holds no numbers yet.` };
  const groupBy = columns.find((c) => c.name === p.groupBy);
  if (!groupBy) return { error: missingColumn(p.groupBy) };
  // A label never groups the comparison (seq 379): refused by name, like
  // a label predictor in regression — a numeric-coded categorical still
  // works, because its type says categorical, not label.
  if (groupBy.variableType === "label")
    return { error: labelPredictorError(p.groupBy, "grouping variable") };
  const levels = levelsOf(groupBy);
  if (levels.length < 2)
    return {
      error:
        levels.length === 0
          ? `“${p.groupBy}” holds no values — a grouping variable needs exactly two levels to compare.`
          : `“${p.groupBy}” holds only “${levels[0]}” — a grouping variable needs exactly two levels to compare.`,
    };
  if (levels.length > 2)
    return {
      error: `“${p.groupBy}” has ${levels.length} levels (${levels.map((l) => `“${l}”`).join(", ")}) — a t test compares exactly two groups.`,
    };
  const at = (r: number) => groupBy.cells[r]?.trim();
  const groups = levels.map((level) => ({
    name: level,
    values: response.rows.filter((r) => canonicalLevelOf(levels, at(r)) === level).map((r) => response.byRow[r]!),
  }));
  const empty = groups.find((g) => !g.values.length);
  if (empty)
    return {
      error: `“${empty.name}” holds no “${p.response}” values — every group needs values to compare.`,
    };
  return groups;
}

export const compareTwoGroupsSpec: ColumnTestSpec<CompareTwoGroupsParams> = {
  testType: "compare-two-groups",
  minGroups: 2,
  maxGroups: 2,
  // 1, not 2: the rank tests compute exact p-values at n=1 in R (MWU 1v1 p=1);
  // checkGroups keeps the at-least-2 refusal for the Gaussian paths alone (L2).
  minValues: 1,
  matched: (params) => withDefaults(params).paired,
  // A ratio, or a logarithm, is of values above 0.
  check: (columns, params) => {
    const p = withDefaults(params);
    const bayesErr = bayesTostParamError(p);
    if (bayesErr) return bayesErr;
    if (p.groupBy !== undefined || p.response !== undefined) {
      const split = splitByGroup(columns, p);
      if ("error" in split) return split.error;
      if (!(p.gaussian && p.lognormal)) return undefined;
      for (const g of split) {
        const v = g.values.find((v) => v <= 0);
        if (v !== undefined) return `The lognormal t test needs values above 0; “${g.name}” holds ${v}.`;
      }
      return undefined;
    }
    if (!(p.gaussian && (p.paired ? p.ratio : p.lognormal))) return undefined;
    const two = dataGroups(columns).slice(0, 2);
    for (const g of p.paired ? pairedGroups(two) : two) {
      const v = g.values.find((v) => v <= 0);
      if (v !== undefined)
        return `The ${p.paired ? "ratio" : "lognormal"} t test needs values above 0; “${g.name}” holds ${v}.`;
    }
  },
  // The first two columns holding data; paired, only rows where both have a value;
  // a Multiple Variables assignment, the response split by the grouping variable.
  parseGroups: (columns, params) => {
    const p = withDefaults(params);
    if (p.groupBy !== undefined || p.response !== undefined) {
      const split = splitByGroup(columns, p);
      return "error" in split ? [] : split;
    }
    return p.paired ? pairedGroups(dataGroups(columns).slice(0, 2)) : dataGroups(columns);
  },
  checkGroups: (groups, params) => {
    const p = withDefaults(params);
    const [a, b] = groups;
    const both = `“${a.name}” and “${b.name}”`;
    // Gaussian paths need 2+ values (the runColumnTest refusal, kept verbatim);
    // the rank tests run at n=1 (L2).
    if (p.gaussian) {
      const few = groups.find((g) => g.values.length < 2);
      if (few)
        return p.paired
          ? `This test needs at least 2 rows holding a value in every group; the table has ${few.values.length}.`
          : `“${few.name}” holds ${few.values.length} value${few.values.length === 1 ? "" : "s"}; this test needs at least 2 in each group.`;
    }
    if (p.paired) {
      const [x, y] = p.gaussian && p.ratio ? [a.values.map(Math.log), b.values.map(Math.log)] : [a.values, b.values];
      if (p.gaussian && sameDifferences(x, y))
        return `Every ${p.ratio ? "ratio" : "difference"} between ${both} is the same: the paired t test needs some scatter in them.`;
      if (!p.gaussian && noDifference(x, y))
        return `${both} are equal in every pair: the Wilcoxon test has no difference to rank.`;
      return undefined;
    }
    if (!p.gaussian) return noScatter(groups, "Mann-Whitney test");
    if (identical(a.values) && identical(b.values))
      return `${both} each hold one value repeated: the t test needs some scatter in a group.`;
  },
  rCode: (groups, params) => rCode(groups, withDefaults(params)),
  // From summaries: the unpaired t tests alone, which need no more. The same
  // keys as the value path (Cohen's d, Hedges' g, Glass's Δ, each with its
  // noncentrality CI): from the means, SDs and Ns alone (`n`, `m`, `s`, as
  // `runOnSummaries` declares them).
  summaryCode: (groups, params) => {
    const p = params ?? DEFAULTS;
    if (p.paired || !p.gaussian || p.lognormal) return undefined;
    // Same extreme-magnitude scaling as the value path (L2): tsum squares the
    // typed SDs, so a 1e308-scale summary otherwise collapses t to 0. The
    // scale follows the SDs (the squared quantities): a huge mean with
    // ordinary SDs needs none — scaling by the mean crushes the SDs until
    // s² underflows to 0 and t blanks. Only when a scaled mean would
    // overflow does the combined (max) scale stand.
    const sdScale = extremeScale((groups as Summarized[]).flatMap((g) => [g.sd]));
    let scale =
      sdScale === 1 || (groups as Summarized[]).every((g) => Number.isFinite(g.mean / sdScale))
        ? sdScale
        : extremeScale((groups as Summarized[]).flatMap((g) => [g.mean, g.sd]));
    // Each scaled mean can be finite while their difference overflows in
    // tsum (`d <- m[1]-m[2]`): double the divisor once more (a power of
    // two, so the scaled SDs stay exact) until the subtraction itself is
    // finite (Low#113).
    while (
      scale > 0 &&
      Number.isFinite(scale) &&
      (groups as Summarized[]).length >= 2 &&
      !Number.isFinite(
        (groups as Summarized[])[0]!.mean / scale - (groups as Summarized[])[1]!.mean / scale,
      )
    )
      scale *= 2;
    const scaleStmt = scale === 1 ? "" : `m<-m/${scale};s<-s/${scale};`;
    const back = scale === 1 ? "" : `*${scale}`;
    return (
      `${scaleStmt}tt<-tsum(${rBool(p.equalVariance)},"${rAlt(p.tails)}");vt<-vsum();${R_HEDGES};${R_EFFECT_CI};` +
      `n0<-n[1];n1<-n[2];d<-(m[1]-m[2])/sqrt(sum((n-1)*s^2)/(sum(n)-2));` +
      `sp<-sqrt(sum((n-1)*s^2)/(sum(n)-2));sc<-s[2];gl<-if(sc>0)(m[1]-m[2])/sc else NA;` +
      `tc<-if("${rAlt(p.tails)}"=="two.sided")tci(tt$statistic,tt$parameter)else tci1(tt$statistic,tt$parameter,"${rAlt(p.tails)}");` +
      `s<-sqrt(1/n0+1/n1);dLo=tc[1]*s;dHi=tc[2]*s;rs<-if(sc>0)sp/sc else NA;` +
      `c(t=unname(tt$statistic),df=unname(tt$parameter),p=tt$p.value,` +
      `md=unname(tt$estimate[1]-tt$estimate[2])${back},ci_lo=tt$conf.int[1]${back},ci_hi=tt$conf.int[2]${back},` +
      `r2=unname(tt$statistic^2/(tt$statistic^2+tt$parameter)),` +
      `d=d,g=d*J(sum(n)-2),gl=gl,` +
      `dLo=dLo,dHi=dHi,gLo=dLo*J(sum(n)-2),gHi=dHi*J(sum(n)-2),glLo=dLo*rs,glHi=dHi*rs,` +
      `F=unname(vt$statistic),Fdfn=unname(vt$parameter[1]),Fdfd=unname(vt$parameter[2]),Fp=vt$p.value,Finf=if(isTRUE(is.infinite(vt$statistic)))1 else 0)`
    );
  },
  rows: (v, groups, params) => {
    const p = withDefaults(params);
    if (!p.gaussian) {
      const rows: StatRow[] = [
        { label: "Test statistic", value: v.W },
        pRow("P value", v.p),
        { label: "Median difference", value: v.mdn },
        { label: "Hodges-Lehmann difference", value: v.hl },
        ...ciRows(p.tails, v.hlLo ?? null, v.hlHi ?? null, "Hodges-Lehmann difference "),
        // Med#52: on small discrete samples R's exact interval may not
        // reach the requested 95% — it reports the achieved level in the
        // conf.int attribute; surface it only then, so ordinary rows are
        // unchanged.
        ...(v.al != null && v.al < 0.95
          ? [{ label: "Achieved confidence level (Hodges-Lehmann interval)", value: v.al }]
          : []),
      ];
      if (!p.paired) {
        rows.splice(
          2,
          0,
          { label: `Sum of ranks (${groups[0].name})`, value: v.sa },
          {
            label: `Sum of ranks (${groups[1].name})`,
            value: v.sb,
          },
        );
        // Probability of superiority (the AUC of the two samples,
        // W/(n0·n1): P(first > second) with ties counting half) and the
        // rank-biserial correlation 2·AUC − 1 (Cureton 1956). The 95% CI is
        // Hanley & McNeil's (1982) closed-form standard error for the AUC,
        // clamped to [0, 1]; the rank-biserial CI is the same interval
        // rescaled. At AUC 0 or 1 (complete separation) the formula's
        // variance collapses to 0 — reporting [1, 1] / [0, 0] would claim
        // a certainty the data cannot support (sweep 128), so the CI rows
        // are null there and the notes say why. No bootstrap is run.
        if (p.effectSizes !== false && v.W != null) {
          const n0 = groups[0].n;
          const n1 = groups[1].n;
          const auc = v.W / (n0 * n1);
          let lo: number | null = null;
          let hi: number | null = null;
          if (auc > 0 && auc < 1) {
            const q1 = auc / (2 - auc);
            const q2 = (2 * auc * auc) / (1 + auc);
            const se = Math.sqrt(
              Math.max(0, auc * (1 - auc) + (n0 - 1) * (q1 - auc * auc) + (n1 - 1) * (q2 - auc * auc)) /
                (n0 * n1),
            );
            lo = Math.min(1, Math.max(0, auc - 1.96 * se));
            hi = Math.min(1, Math.max(0, auc + 1.96 * se));
          }
          rows.push(
            { label: "Probability of superiority (AUC)", value: auc },
            ...ciRows("two-sided", lo, hi, "Probability of superiority "),
            { label: "Rank-biserial correlation", value: 2 * auc - 1 },
            ...ciRows(
              "two-sided",
              lo == null ? null : 2 * lo - 1,
              hi == null ? null : 2 * hi - 1,
              "Rank-biserial correlation ",
            ),
          );
        }
      } else if (p.effectSizes !== false) {
        // Kerby's matched-pairs rank-biserial correlation from R (see rCode);
        // a point value only — its CI needs a bootstrap, which is not run.
        rows.push({ label: "Matched-pairs rank-biserial correlation", value: v.rb ?? null });
      }
      return rows;
    }
    if (p.paired ? p.ratio : p.lognormal) {
      const gmr = v.gmr ?? null;
      const logEstimate = gmr !== null && gmr > 0 ? Math.log(gmr) : null;
      const logCi = (x: number | null) => (x !== null && x > 0 ? Math.log(x) : null);
      return [
        { label: "t", value: v.t },
        { label: "df", value: v.df },
        pRow("P value", v.p),
        ...(p.paired
          ? []
          : groups.slice(0, 2).map((g, i) => ({ label: `Geometric mean (${g.name})`, value: v[`gm${i}`] }))),
        { label: p.paired ? "Geometric mean ratio" : "Ratio of geometric means", value: v.gmr },
        ...ciRows(p.tails, v.ci_lo, v.ci_hi, "", true),
        ...bayesTostRows(v, groups, p, logEstimate, logCi(v.ci_lo ?? null), logCi(v.ci_hi ?? null)),
      ];
    }
    const rows: StatRow[] = [
      { label: "t", value: v.t },
      { label: "df", value: v.df },
      pRow("P value", v.p),
      { label: p.paired ? "Mean of differences" : "Mean difference", value: v.md },
      ...ciRows(p.tails, v.ci_lo, v.ci_hi),
      { label: "R squared", value: v.r2 },
      ...(p.effectSizes === false
        ? []
        : [
            { label: "Cohen's d", value: v.d },
            ...ciRows(p.tails, v.dLo, v.dHi, "Cohen's d "),
            { label: "Hedges' g", value: v.g },
            ...ciRows(p.tails, v.gLo, v.gHi, "Hedges' g "),
            ...(p.paired
              ? []
              : [
                  { label: "Glass's Δ (second group's SD)", value: v.gl },
                  ...ciRows(p.tails, v.glLo, v.glHi, "Glass's Δ "),
                ]),
          ]),
    ];
    if (!p.paired) {
      rows.push(
        // F=Inf (one group zero variance, larger-on-top 1/0) marshals to null;
        // Finf restores the ∞ the results table shows (L2).
        { label: "F (variance ratio)", value: v.F ?? (v.Finf === 1 ? Infinity : null) },
        { label: "F DFn", value: v.Fdfn },
        { label: "F DFd", value: v.Fdfd },
        pRow("F test P value", v.Fp),
      );
    }
    rows.push(...bayesTostRows(v, groups, p, v.md ?? null, v.ci_lo ?? null, v.ci_hi ?? null));
    return rows;
  },
  // The difference with its 95% CI, for an estimation plot: the mean
  // difference (unpaired) or mean of the paired differences, the difference
  // of the log means (unpaired lognormal — the R result carries the ratio
  // of geometric means, whose log is the log-difference), or the geometric
  // mean ratio (paired ratio). None for a non-parametric test (no CI
  // computed) or a one-tailed one (R's CI is one-sided: one bound null).
  difference: (v, _groups, params) => {
    const p = withDefaults(params);
    const finite = (x: number | null | undefined): x is number => typeof x === "number" && Number.isFinite(x);
    if (!p.gaussian) {
      // The Hodges-Lehmann difference with wilcox.test's CI (two-sided only:
      // a one-tailed run's interval has a null bound, and the finite check
      // refuses it).
      if (!finite(v.hl) || !finite(v.hlLo) || !finite(v.hlHi) || v.hlLo > v.hlHi) return undefined;
      return {
        mode: "difference",
        estimate: v.hl,
        low: v.hlLo,
        high: v.hlHi,
        label: "Hodges-Lehmann difference",
        // Sweep 139: a paired Wilcoxon difference must say so, or the
        // estimation plot's bootstrap resamples the groups unpaired.
        ...(p.paired ? { paired: true } : {}),
      };
    }
    // The ratio variants carry the geometric-mean ratio, the others the mean difference.
    const ratio = p.paired ? p.ratio : p.lognormal;
    const [estimate, low, high] = ratio ? [v.gmr, v.ci_lo, v.ci_hi] : [v.md, v.ci_lo, v.ci_hi];
    if (!finite(estimate) || !finite(low) || !finite(high) || low > high) return undefined;
    if (p.paired && p.ratio) {
      if (estimate <= 0 || low <= 0 || high <= 0) return undefined;
      return { mode: "ratio", estimate, low, high, label: "Geometric mean ratio" };
    }
    if (!p.paired && p.lognormal) {
      if (estimate <= 0 || low <= 0 || high <= 0) return undefined;
      return {
        mode: "log-difference",
        estimate: Math.log(estimate),
        low: Math.log(low),
        high: Math.log(high),
        label: "Difference of log means",
      };
    }
    return {
      mode: "difference",
      estimate,
      low,
      high,
      label: p.paired ? "Mean of differences" : "Difference between means",
      // Seq 940: paired only, so an unpaired result's shape is unchanged.
      ...(p.paired ? { paired: true } : {}),
    };
  },
  // Prism compares exactly two data sets: say which two, when the table has more.
  // A Multiple Variables test's groups are levels of one variable, not columns —
  // the table's other variables are not "not included" columns.
  notes: (params, groups, columns) => {
    const p = withDefaults(params);
    const rows = p.paired ? ` ${matchedRowsNote(dataGroups(columns).slice(0, 2))}` : "";
    // Rank tests state their own approximation honestly: ties (or zero
    // paired differences) keep R 4.6 on the exact conditional
    // distribution below its size thresholds and take it to the
    // normal approximation above them, and the AUC interval is
    // Hanley–McNeil's closed form, not a bootstrap.
    const rankNote = (() => {
      if (p.gaussian) return "";
      if (p.paired) {
        const diffs = groups[0].values.map((v, i) => v - groups[1].values[i]);
        const absDiffs = diffs.filter((d) => d !== 0).map(Math.abs);
        const tied = new Set(absDiffs).size !== absDiffs.length;
        const zeros = diffs.some((d) => d === 0);
        // Seq 965/970: the exact floor applies tied or not (zeros
        // are dropped, so n is the non-zero count; R 4.6 computes
        // the exact conditional P with tied |differences|).
        const unreachable = unreachablePWarning(
          wilcoxonMinP(absDiffs.length, p.tails),
          `${absDiffs.length} non-zero difference${absDiffs.length === 1 ? "" : "s"}`,
        );
        return (
          (tied || zeros
            ? absDiffs.length < 50
              ? ` Tied or zero differences present — the P value uses the exact conditional distribution (zero differences dropped), not the normal approximation.`
              : ` Tied or zero differences present — the P value uses the normal approximation (tie-corrected, zero differences dropped), not the exact distribution.`
            : "") + unreachable
        );
      }
      // Complete separation (AUC 0 or 1): Hanley–McNeil's standard error
      // collapses to 0 there, so no CI is reported rather than a
      // point interval claiming certainty (sweep 128).
      const separated =
        p.effectSizes !== false &&
        groups.length >= 2 &&
        groups[0].values.length > 0 &&
        groups[1].values.length > 0 &&
        (groups[0].values.every((a) => groups[1].values.every((b) => a > b)) ||
          groups[0].values.every((a) => groups[1].values.every((b) => a < b)));
      return (
        (separated
          ? ` The samples are completely separated, so the probability of superiority is ${groups[0].values[0] > groups[1].values[0] ? "1" : "0"} and no 95% CI is reported for it (or for the rank-biserial correlation): Hanley–McNeil's standard error collapses to 0 at complete separation, and a point interval would overstate the certainty the data support.`
          : p.effectSizes !== false
            ? ` The probability of superiority's 95% CI is Hanley–McNeil's closed-form interval (no bootstrap is run).`
            : "") +
        // Only the two compared groups count (sweep 133): a tied or
        // large third column the test ignores must not change the
        // note about the pair actually tested.
        // Seq 965: the exact floor for these group sizes (ties only
        // raise it), warned when P < 0.05 is unreachable at all.
        unreachablePWarning(
          mannWhitneyMinP(groups[0].values.length, groups[1].values.length, p.tails),
          `${groups[0].values.length} vs ${groups[1].values.length} values`,
        ) +
        (pooledTies(groups.slice(0, 2))
          ? groups.slice(0, 2).every((g) => g.values.length < 50)
            ? // Low#196: R's wilcox.test default computes the exact
              // conditional P value even with ties when EACH sample has
              // fewer than 50 finite values (sweep 132: the threshold is
              // per-group, not total n — a tied 30+30 is exact); the
              // normal approximation takes over once either group is 50+.
              // (Paired/one-sample likewise: R 4.6 computes the
              // exact conditional P with tied |differences| below
              // 50 non-zero differences — see the paired note
              // above; sweep 167 removed the stale no-ties claim.)
              ` Tied values present — the P value uses the exact conditional distribution, not the normal approximation.`
            : ` Tied values present — the P value uses the normal approximation with tie correction, not the exact distribution.`
          : "")
      );
    })();
    if (p.groupBy !== undefined || p.response !== undefined) return notes(p) + bayesTostNote(p) + rankNote + rows;
    const ignored = dataGroups(columns)
      .slice(2)
      .map((c) => c.name);
    const which = ignored.length
      ? ` Compares “${groups[0].name}” and “${groups[1].name}”, the first two columns with data; ` +
        `not included: ${ignored.map((n) => `“${n}”`).join(", ")}.`
      : "";
    return notes(p) + bayesTostNote(p) + rankNote + rows + which;
  },
  subtitle: (params) => subtitle(withDefaults(params)),
};
