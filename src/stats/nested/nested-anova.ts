// Nested one-way ANOVA — compares three or more groups by running a one-way
// ANOVA on the subcolumn means (one value per animal/subject), as Prism does.
// Post-hoc comparisons reuse the ANOVA computations on those subgroup means.
import { FDR_METHODS, NESTED_ANOVA_POSTHOCS, fdrQError } from "../types";
import type { AnalysisOutcome, Column, ComparisonRow, NestedAnovaParams } from "../types";
import {
  adjustBkyQValues,
  adjustComparisonRows,
  adjustFdrComparisonRows,
  comparedPairs,
  describe,
  effectSizeRow,
  groupsSetup,
  pairIndices,
  pairwisePosthocStatements,
  posthocOf,
  pRow,
  R_EFFECT_CI,
  tukeyPosthocStatements,
} from "../column/base";
import { evalNamedVector } from "../webr";
import { droppedStatement, meansStatement, nestedMeans } from "./base";

const DEFAULTS: NestedAnovaParams = { posthoc: "none" };

/** The nested ANOVA's BKY q-values: the shared two-stage inversion
 *  (`adjustBkyQValues` in `../column/base`) — null P values pass through,
 *  the rest come back in row order. */
function adjustNestedBky(rows: ComparisonRow[]): ComparisonRow[] {
  const adjusted = adjustBkyQValues(rows.map((row) => row.p));
  return rows.map((row, i) => ({ ...row, p: adjusted[i] }));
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
  // Extreme magnitudes only: the centered subcolumn means are divided by
  // their max magnitude (sc=1 at ordinary magnitudes) so aov's sums of
  // squares neither overflow nor underflow; ssb/ssw below are multiplied
  // back, and F/P are unchanged by the scaling.
  // The effect-size CI (etaCI, N = total subcolumn means) rides along with
  // the table, as in the sibling ANOVAs; the scaled SS copies keep the
  // effect-size ratios finite where sc² itself is unrepresentable.
  const setup =
    `${R_EFFECT_CI};${groupsSetup(asGroups)};sc<-max(abs(v-mean(v)));if(!(sc>1e100||(sc>0&&sc<1e-100)))sc<-1;` +
    `a<-summary(aov(I((v-mean(v))/sc)~gr))[[1]];ec<-etaCI(a$"F value"[1],a$Df[1],a$Df[2],length(v))`;
  // Low#117: restore SS by (ss*sc)*sc sequentially — sc² alone overflows
  // (sc ~1e154) while the restored SS (~1e306) is representable; blank
  // (NA) only when the restored SS itself is not finite.
  const mainNames =
    `F=a$"F value"[1],dfn=a$Df[1],dfd=a$Df[2],p=a$"Pr(>F)"[1],` +
    `ssb=if(a$"Sum Sq"[1]==0)0 else if(is.finite(a$"Sum Sq"[1]*sc*sc)&&a$"Sum Sq"[1]*sc*sc!=0)a$"Sum Sq"[1]*sc*sc else NA,ssw=if(a$"Sum Sq"[2]==0)0 else if(is.finite(a$"Sum Sq"[2]*sc*sc)&&a$"Sum Sq"[2]*sc*sc!=0)a$"Sum Sq"[2]*sc*sc else NA,ssbSc=a$"Sum Sq"[1],sswSc=a$"Sum Sq"[2],grand=mean(v),pLo=ec[1],pHi=ec[2]`;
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
        ? tukeyPosthocStatements(groups.length, "aov(I((v-mean(v))/sc)~gr)")
        : pairwisePosthocStatements(groups.length, `pairwise.t.test(I((v-mean(v))/sc),gr,p.adjust.method="none")$p.value`);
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
  // One factor (on the subcolumn means), so eta squared = partial eta
  // squared and omega squared = partial omega squared, as in the one-way
  // ANOVA. `effectSizes` false omits the table.
  const effectSizes =
    params?.effectSizes === false
      ? undefined
      : [
          effectSizeRow(
            "Between groups",
            v.ssbSc ?? v.ssb,
            v.sswSc ?? v.ssw,
            (v.ssbSc ?? v.ssb ?? 0) + (v.sswSc ?? v.ssw ?? 0),
            v.pLo,
            v.pHi,
            { dfEffect: v.dfn, dfError: v.dfd, totalEqualsPartial: true },
          ),
        ];
  return {
    testType: "nested-anova",
    effectSizes,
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
