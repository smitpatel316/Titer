// Friedman test — non-parametric alternative to repeated-measures ANOVA for
// ≥3 matched groups. Unlike Prism (which refuses the test on any missing value), Titer
// leaves incomplete rows out and says how many. Optionally follows up with Dunn's test
// between every pair of groups (pairwise z-tests on within-block ranks, Bonferroni-corrected).
import type { FriedmanParams } from "../types";
import {
  adjustComparisonRows,
  declareGroups,
  dunnPosthocStatements,
  identical,
  matchedRowsNote,
  pairedGroups,
  posthocOf,
  pRow,
  type ColumnTestSpec,
} from "./base";

const DEFAULTS: FriedmanParams = { posthoc: "none", effectSizes: true };

/** Which Dunn correction a posthoc value asks for (same mapping as Kruskal-Wallis). */
const dunnAdjustment = (method: FriedmanParams["posthoc"]) =>
  method === "dunn-sidak" ? "sidak" : method === "dunn-holm-sidak" ? "holm-sidak" : "bonferroni";

export const friedmanSpec: ColumnTestSpec<FriedmanParams> = {
  testType: "friedman",
  minGroups: 3,
  minValues: 2,
  matched: () => true,
  parseGroups: (columns) => pairedGroups(columns),
  // Each row is ranked on its own: a row of identical values ranks nothing.
  checkGroups: (groups) =>
    groups[0].values.every((_, r) => identical(groups.map((g) => g.values[r])))
      ? "Each row's values are identical: the Friedman test has nothing to rank."
      : undefined,
  rCode: (groups, params) => {
    const k = groups.length;
    const n = groups[0]?.values.length ?? 0;
    // Kendall's W (concordance of the within-block ranks, 0–1) with the
    // standard tie correction, computed here from the same rank matrix the
    // Dunn follow-up uses: W = 12·S / (n²(k³−k) − n·Σ(t³−t)), S the squared
    // deviations of the rank sums. Dunn's own standard error below is
    // deliberately untouched (earlier audit decision); W is reported
    // alongside Q, which without ties equals n(k−1)·W exactly.
    const setup =
      `${declareGroups(groups)};M<-cbind(${groups.map((_, i) => `g${i}`).join(",")});f<-friedman.test(M);` +
      `Rw<-t(apply(M,1,rank));Rs<-colSums(Rw);Sb<-sum((Rs-mean(Rs))^2);` +
      `Tw<-sum(apply(M,1,function(r)sum(table(r)^3-table(r))));` +
      `Wd<-12*Sb/(${n}^2*(${k}^3-${k})-${n}*Tw);Wv<-if(is.finite(Wd))min(1,max(0,Wd)) else NA`;
    const mainNames = "Q=unname(f$statistic),df=unname(f$parameter),p=f$p.value,W=Wv";
    if ((params ?? DEFAULTS).posthoc === "none") return `${setup};c(${mainNames})`;
    // Dunn's test on within-block (row) ranks — constant SE since every block has the same k groups.
    const rbarSetup = `${setup};Rm<-t(apply(M,1,rank));Rbar<-colMeans(Rm);names(Rbar)<-paste0("G",1:${k})`;
    const ph = dunnPosthocStatements(k, rbarSetup, () => `sqrt(${k}*(${k}+1)/(6*${n}))`, dunnAdjustment((params ?? DEFAULTS).posthoc));
    return `${ph.setup};c(${mainNames},${ph.assign})`;
  },
  rows: (v, _groups, params) => [
    { label: "Friedman statistic (Q)", value: v.Q },
    { label: "df", value: v.df },
    pRow("P value", v.p),
    ...(params?.effectSizes === false ? [] : [{ label: "Kendall's W", value: v.W ?? null }]),
  ],
  posthoc: posthocOf,
  adjustComparisons: (rows, params) =>
    params?.posthoc === "dunn-sidak"
      ? adjustComparisonRows(rows, "sidak")
      : params?.posthoc === "dunn-holm-sidak"
        ? adjustComparisonRows(rows, "holm-sidak")
        : rows,
  notes: (_params, groups, columns) => {
    const tied = groups[0]?.values.some((_, r) => new Set(groups.map((g) => g.values[r])).size < groups.length);
    return (
      `Non-parametric alternative to repeated-measures ANOVA for ≥3 matched groups; no normality assumption. ` +
      `Kendall's W is the concordance of the within-block ranks (0–1), reported without a confidence interval.` +
      (tied ? ` Tied values within a block present — Q and W are tie-corrected and the P value uses the chi-square approximation.` : "") +
      ` ${matchedRowsNote(columns)}`
    );
  },
  subtitle: () => "Friedman test",
};
