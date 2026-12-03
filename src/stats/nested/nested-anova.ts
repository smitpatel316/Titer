// Nested one-way ANOVA — compares three or more groups by running a one-way
// ANOVA on the subcolumn means (one value per animal/subject), as Prism does.
// Post-hoc comparisons reuse the ANOVA computations on those subgroup means.
import { FDR_METHODS, NESTED_ANOVA_POSTHOCS, fdrQError } from "../types";
import type { AnalysisOutcome, Column, ComparisonRow, NestedAnovaParams } from "../types";
import {
  adjustComparisonRows,
  adjustFdrComparisonRows,
  adjustFdrPValues,
  comparedPairs,
  describe,
  groupsSetup,
  pairIndices,
  pairwisePosthocStatements,
  posthocOf,
  pRow,
  tukeyPosthocStatements,
} from "../column/base";
import { evalNamedVector } from "../webr";
import { droppedStatement, meansStatement, nestedMeans } from "./base";

const DEFAULTS: NestedAnovaParams = { posthoc: "none" };

/** Invert the two-stage step-up test to compute each comparison's q
 *  value. The first-stage rejection count changes at the BH thresholds as
 *  t = Q/(1+Q) grows. Within a stage where r hypotheses were rejected, the
 *  rank-k comparison clears the second stage at p[k] * (m-r) / k.
 */
function adjustNestedBky(rows: ComparisonRow[]): ComparisonRow[] {
  const sorted = rows
    .flatMap(({ p }, index) => p === null ? [] : [{ p, index }])
    .sort((first, second) => first.p - second.p);
  const count = sorted.length;
  const stageStarts = [0, ...adjustFdrPValues(sorted.map(({ p }) => p), "bh").map((p) => p ?? 1)];
  const adjusted = rows.map((row) => ({ ...row }));
  let smallest = 1;
  // Step up over the ranks. A rank clears whenever it or a higher rank does.
  for (let index = count - 1; index >= 0; index--) {
    const { p, index: rowIndex } = sorted[index];
    const perRank = p / (index + 1);
    // Invert the two stages directly: with r stage-1 rejections the second
    // stage is BH with m0 = max(m - r, 1) at level q* = q*m/((1+q)*m̂0), and
    // stage 1 rejects r only once Q reaches s_r / (1 - s_r), where s_r is
    // the BH-adjusted p at rank r. Both stages' thresholds start in
    // t = Q/(1+Q) units, so BOTH terms need the /(1 - .) conversion to Q
    // units: the stage-2 term is a/(1 - a) with a = perRank * max(m - r, 1),
    // exactly like the stage-1 term. The q value is the smallest Q over
    // r >= 1 that clears both stages.
    let threshold = 1;
    for (let r = 1; r <= count; r++) {
      const stageStart = stageStarts[r];
      const stage1Q = stageStart < 1 ? stageStart / (1 - stageStart) : Infinity;
      const stage2A = perRank * Math.max(count - r, 1);
      const stage2Q = stage2A < 1 ? stage2A / (1 - stage2A) : Infinity;
      threshold = Math.min(threshold, Math.max(stage1Q, stage2Q));
    }
    smallest = Math.min(smallest, threshold);
    adjusted[rowIndex].p = smallest;
  }
  return adjusted;
}

export async function runNestedAnova(
  columns: Column[],
  params: NestedAnovaParams | undefined,
): Promise<AnalysisOutcome> {
  const method = params?.posthoc ?? DEFAULTS.posthoc;
  if (!NESTED_ANOVA_POSTHOCS.includes(method)) {
    return { error: `“${method}” multiple comparisons are not available for nested one-way ANOVA.` };
  }
  const scope = params?.comparisonScope ?? "all";
  if (!["all", "control", "selected"].includes(scope)) return { error: "Unknown comparison scope." };
  if (method === "tukey" && scope !== "all") return { error: "Tukey requires all pairs of groups." };
  const fdrMethod = params?.fdrMethod ?? "bky";
  const fdrQ = params?.fdrQ ?? 5;
  if (method === "fdr") {
    if (!FDR_METHODS.includes(fdrMethod)) return { error: "Unknown false-discovery-rate method." };
    const error = fdrQError(fdrQ);
    if (error) return { error };
  }
  const { groups, dropped } = nestedMeans(columns);
  if (groups.length < 3) {
    return {
      error: `Nested one-way ANOVA needs three or more groups — this table has ${groups.length}.`,
    };
  }
  const empty = groups.filter((g) => g.means.length === 0);
  if (empty.length) {
    return {
      error: `Group “${empty[0].name}” has no subcolumns with values. Enter data into at least one subcolumn and try again.`,
    };
  }
  const total = groups.reduce((sum, g) => sum + g.means.length, 0);
  if (total <= groups.length) {
    return {
      error:
        `Nested one-way ANOVA needs at least one group with two or more subcolumns with values — with one ` +
        `subcolumn per group there is no variation within groups to compare against.`,
    };
  }
  const asGroups = groups.map((g) => ({ name: g.name, values: g.means }));
  let pairs = pairIndices(groups.length);
  if (method !== "none" && scope === "control") {
    const control = groups.findIndex((group) => group.name === params?.control);
    if (control < 0) return { error: "Choose a control group included in the analysis." };
    pairs = pairs.filter(([i, j]) => i === control || j === control);
  }
  if (method !== "none" && scope === "selected") {
    if (!params?.compared?.length) return { error: "Choose at least one pair to compare." };
    pairs = comparedPairs(groups, params.compared);
    if (pairs.length !== new Set(params.compared).size) {
      return { error: "Each selected comparison must identify a distinct pair of included groups." };
    }
  }
  // Centered first: aov's QR on values alike in their first digits (1000000000000.4…)
  // loses the differences between groups — at 1e13 scale the uncentered F reads
  // 69.119 against the exact 68.981. The centered fit is the same ANOVA
  // (translation-invariant sums of squares); `grand` stays the plain mean,
  // which is exact to 1e-16 relative at this scale. Same pattern as the
  // one-way ANOVA's aov(I(v-mean(v))~gr).
  const setup = `${groupsSetup(asGroups)};a<-summary(aov(I(v-mean(v))~gr))[[1]]`;
  const mainNames =
    `F=a$"F value"[1],dfn=a$Df[1],dfd=a$Df[2],p=a$"Pr(>F)"[1],` + `ssb=a$"Sum Sq"[1],ssw=a$"Sum Sq"[2],grand=mean(v)`;
  let code: string;
  if (method === "none") {
    code = `${setup};c(${mainNames})`;
  } else {
    // The post-hocs run on the centered values too: TukeyHSD refits its own
    // aov (its group differences and MSE are translation-invariant), and the
    // pairwise t tests' mean differences are exact on centered values — on
    // the raw ~1e13 values the two ~1e13 means each carry ~1e-3 of rounding
    // and the Tukey p-values come out up to 5.9e-3 off.
    const ph =
      method === "tukey"
        ? tukeyPosthocStatements(groups.length, "aov(I(v-mean(v))~gr)")
        : pairwisePosthocStatements(groups.length, `pairwise.t.test(I(v-mean(v)),gr,p.adjust.method="none")$p.value`);
    code = `${setup};${ph.setup};c(${mainNames},${ph.assign})`;
  }
  const v = await evalNamedVector(code);
  // The post-hoc diffs take the centered difference too: the raw
  // `mean(A) - mean(B)` loses the difference past the 13th digit at 1e13
  // scale (~6.5e-4 off on nestedBig), while describe()'s diff(i, j) —
  // the difference of the grand-mean-centered means — is exact
  // (BUG-REPORT #114).
  const { groups: described, diff } = await describe(asGroups, pairs);
  const fdrNames = {
    bh: "Benjamini-Hochberg",
    bky: "Benjamini-Krieger-Yekutieli (two-stage)",
    by: "Benjamini-Yekutieli",
  };
  const label = method === "fdr" ? `FDR approach (${fdrNames[fdrMethod]}, Q = ${fdrQ}%)` : posthocOf({ posthoc: method });
  let comparisons: ComparisonRow[] | undefined = label
    ? pairs.map(([i, j]) => ({
        group1: described[i].name,
        group2: described[j].name,
        diff: diff(i, j),
        p: v[`p_${i}_${j}`] ?? null,
      }))
    : undefined;
  if (comparisons) {
    if (method === "sidak" || method === "holm-sidak") comparisons = adjustComparisonRows(comparisons, method);
    if (method === "fdr") {
      const raw = comparisons;
      const corrected = fdrMethod === "bky" ? adjustNestedBky(raw) : adjustFdrComparisonRows(raw, fdrMethod);
      comparisons = corrected.map((row, index) => ({
        ...row,
        rawP: raw[index].p,
        significant: row.p !== null && row.p < fdrQ / 100,
      }));
    }
    if (method === "bonferroni") {
      const count = comparisons.filter(({ p }) => p !== null).length;
      comparisons = comparisons.map((row) => ({ ...row, p: row.p === null ? null : Math.min(1, count * row.p) }));
    }
  }
  return {
    testType: "nested-anova",
    stats: [
      { label: "F", value: v.F },
      { label: "DFn", value: v.dfn },
      { label: "DFd", value: v.dfd },
      pRow("P value", v.p),
      { label: "SS between groups", value: v.ssb },
      { label: "SS within groups", value: v.ssw },
      { label: "Grand mean", value: v.grand },
      { label: "Subcolumns", value: total },
      { label: "Groups", value: groups.length },
    ],
    groups: described,
    notes:
      meansStatement(groups) +
      droppedStatement(dropped) +
      ` One-way ANOVA on the subcolumn means, assuming normal distributions with equal variances` +
      (label ? `, followed by ${label}.` : `.`),
    comparisons,
    comparisonsLabel: label,
    ...(method === "fdr" ? { comparisonsQValues: true } : {}),
  };
}
