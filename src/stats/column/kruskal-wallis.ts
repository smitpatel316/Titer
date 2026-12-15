// Kruskal-Wallis test — non-parametric one-way comparison of three or more
// groups. Optionally follows up with Dunn's test between every pair of
// groups (pairwise z-tests on global mean ranks, tie-corrected, Bonferroni-corrected).
import type { KruskalWallisParams } from "../types";
import {
  adjustComparisonRows,
  dunnPosthocStatements,
  groupsSetup,
  noScatter,
  pooledTies,
  posthocOf,
  pRow,
  type ColumnTestSpec,
} from "./base";

const DEFAULTS: KruskalWallisParams = { posthoc: "none", effectSizes: true };

/** Which Dunn correction a posthoc value asks for: Bonferroni in R, the Šídák
 *  family raw in R + adjusted in TS (see adjustComparisons below). */
const dunnAdjustment = (method: KruskalWallisParams["posthoc"]) =>
  method === "dunn-sidak" ? "sidak" : method === "dunn-holm-sidak" ? "holm-sidak" : "bonferroni";

export const kruskalWallisSpec: ColumnTestSpec<KruskalWallisParams> = {
  testType: "kruskal-wallis",
  minGroups: 3,
  checkGroups: (groups) => noScatter(groups, "Kruskal-Wallis test"),
  rCode: (groups, params) => {
    const method = (params ?? DEFAULTS).posthoc;
    const setup = `${groupsSetup(groups)};k<-kruskal.test(v,gr)`;
    const mainNames = "H=unname(k$statistic),df=unname(k$parameter),p=k$p.value";
    if (method === "none") return `${setup};c(${mainNames})`;
    const rbarSetup = `${setup};r<-rank(v);Rbar<-tapply(r,gr,mean);N<-length(v);tab<-table(v);tiecorr<-sum(tab^3-tab)/(12*(N-1))`;
    const ph = dunnPosthocStatements(
      groups.length,
      rbarSetup,
      (i, j) => `sqrt((N*(N+1)/12-tiecorr)*(1/${groups[i].values.length}+1/${groups[j].values.length}))`,
      dunnAdjustment(method),
    );
    return `${ph.setup};c(${mainNames},${ph.assign})`;
  },
  rows: (v, groups, params) => {
    // Epsilon-squared (Tomczak & Tomczak 2014): ε² = H/(N − 1), the share of
    // rank variance the grouping accounts for, clamped to [0, 1]. A point
    // value only — no CI is reported (stated in the notes).
    const n = groups.reduce((s, g) => s + g.n, 0);
    const eps = v.H != null && n > 1 ? Math.min(1, Math.max(0, v.H / (n - 1))) : null;
    return [
      { label: "Kruskal-Wallis H", value: v.H },
      { label: "df", value: v.df },
      pRow("P value", v.p),
      ...(params?.effectSizes === false ? [] : [{ label: "Epsilon squared", value: eps }]),
    ];
  },
  posthoc: posthocOf,
  adjustComparisons: (rows, params) =>
    params?.posthoc === "dunn-sidak"
      ? adjustComparisonRows(rows, "sidak")
      : params?.posthoc === "dunn-holm-sidak"
        ? adjustComparisonRows(rows, "holm-sidak")
        : rows,
  notes: (_params, groups) =>
    `Non-parametric alternative to one-way ANOVA; no normality assumption. Epsilon-squared is H/(N − 1), reported without a confidence interval.` +
    (pooledTies(groups)
      ? ` Tied values present — H is tie-corrected and the P value uses the chi-square approximation.`
      : ""),
};
