// Multiple t tests (Prism-style): a t test (or Wilcoxon/Mann-Whitney) at every
// row position between a Grouped table's exactly-2 column-groups, corrected for
// multiplicity across rows. Reuses the comparisons table (group1 = row label,
// group2 left blank — the fixed group pair is stated once in comparisonsLabel).
// Multiple t tests (Prism-style): a t test (or Wilcoxon/Mann-Whitney) at every
// row position between a Grouped table's exactly-2 column-groups, corrected for
// multiplicity across rows. `paired` pairs replicate columns by position between the 2 groups (needs
// column-identity alignment, unlike the independent per-row filtering `groupRows`
// does for the unpaired case). `pooledSd` (parametric only) assumes one shared SD
// across every row (pooled residual variance, like a single-error-term ANOVA)
// instead of each row estimating its own. R computes each row's raw P value;
// the multiplicity correction across rows is TypeScript (`adjustMultipleTTestPValues`,
// pure — the step-down / two-stage methods need the whole family sorted, and
// R's `p.adjust` has no Holm–Šídák or BKY method).
// Unpaired t tests read each row's cells (`cellRows`: mean, variance and n, of its values or
// a table of summaries' mean, SD and N), Welch's or on one SD pooled across every row
// (`pooledSd`, a single error term) — the summary path, where there are no values to test.
import type { AnalysisOutcome, Column, ComparedCell, GroupDescriptives, MultipleTTestsParams } from "../types";
import { MULTIPLE_T_TEST_CORRECTIONS } from "../types";
import {
  adjustBkyQValues,
  adjustPValues,
  describe,
  rBool,
  rVec,
} from "../column/base";
import { pooledGroups } from "../column/summaries";
import { evalNamedVector } from "../webr";
import { cellRows, groupRows, pairedGroupRows, R_CELL, rowName } from "./base";

/** What the tests at each row found, as a result. */
interface Tested {
  name1: string;
  name2: string;
  /** The rows tested, and those holding values left untested. */
  testable: number[];
  untested: number[];
  /** R's `p_i` (raw), `d_i` (difference of means) per row tested — and, for a
   *  Gaussian test on values, `t_i` / `df_i`. The correction across rows is
   *  TypeScript (`adjustMultipleTTestPValues`); R's `p.adjust` has no
   *  Holm–Šídák or BKY method. */
  v: Record<string, number | null>;
  groups: GroupDescriptives[];
}

/** R: each row's raw P value (`pr`) and difference of means (`diff(i)`, R of the
 *  i-th row tested), as `p_i` / `d_i`. */
const rawResults = (count: number, diff: (i: number) => string) =>
  `c(${Array.from({ length: count }, (_, i) => `p_${i}=pr[${i + 1}],d_${i}=${diff(i)}`).join(",")})`;

type MultipleTTestCorrection = (typeof MULTIPLE_T_TEST_CORRECTIONS)[number];

/** The FDR corrections — their significance threshold is Q, not 0.05. */
export const isFdrCorrection = (correction: MultipleTTestCorrection): boolean =>
  correction === "fdr" || correction === "fdr-bky" || correction === "fdr-by";

/** The desired false discovery rate (percent) actually used: FDR methods
 *  only; anything outside 0.01–50 (ROUT's Q range, shared by the wizard
 *  question) falls back to Prism's 5%. */
export const fdrQ = (q: number | undefined): number =>
  typeof q === "number" && q >= 0.01 && q <= 50 ? q : 5;

/** The P threshold a corrected value must clear to count as significant:
 *  Q for the FDR methods, 0.05 for the family-wise methods and none. */
export const significanceThreshold = (correction: MultipleTTestCorrection, q: number | undefined): number =>
  isFdrCorrection(correction) ? fdrQ(q) / 100 : 0.05;

const CORRECTION_LABEL: Record<MultipleTTestCorrection, string> = {
  "holm-sidak": "Holm–Šídák-corrected",
  holm: "Holm-corrected",
  sidak: "Šídák-corrected",
  bonferroni: "Bonferroni-corrected",
  fdr: "FDR-corrected (Benjamini-Hochberg)",
  "fdr-bky": "FDR-corrected (Benjamini-Krieger-Yekutieli two-stage)",
  "fdr-by": "FDR-corrected (Benjamini-Yekutieli)",
  none: "uncorrected",
};

/** Wizard defaults (first/recommended choices): unpaired, Gaussian, no
 *  pooled SD, Holm–Šídák correction (Prism's recommended method), Q = 5%. */
const DEFAULTS: MultipleTTestsParams = {
  paired: false,
  gaussian: true,
  pooledSd: false,
  correction: "holm-sidak",
  q: 5,
};

/** Adjust a family's raw P values for multiplicity. `m` is the family size
 *  — the count of non-null P values only: R's `p.adjust` drops NAs before
 *  adjusting, so a constant row has no P and does not count as a
 *  comparison. Nulls pass through unadjusted; the non-null values are
 *  adjusted over m. Pure arithmetic — no R, so the checks pin it against
 *  `p.adjust` directly.
 *
 *  - holm-sidak / sidak: the shared step-down / single-step Šídák
 *    (`adjustPValues`); bonferroni: `min(1, m·p)`; holm: step-down
 *    `max over j ≤ i of (m−j+1)·p_(j)`; fdr (BH): `min over k ≥ i of
 *    p_(k)·m/k`; fdr-by: BH times the harmonic number H_m.
 *  - fdr-bky (Benjamini–Krieger–Yekutieli two-stage): the q-value is the
 *    smallest level Q at which the two-stage procedure rejects the row —
 *    the shared inversion (stage 1 rejects r at Q ≥ s_r/(1−s_r), where
 *    s_r is the BH-adjusted P at rank r; stage 2 then needs p_(i)/i scaled
 *    by max(m−r, 1), also converted to Q units) — so flagging by q ≤ Q is
 *    exactly the stage-2 rejection at every Q, and the value does not
 *    depend on the Q it is compared against. (The old form scaled the BH
 *    values by (m−r1)/m and claimed flagging by adjusted P ≤ α was exactly
 *    the stage-2 rejection — false: e.g. p = [0.01, 0.0325, 0.5, 0.5] at
 *    Q = 5% was flagged a discovery, but stage 2 needs p_(2) ≤ 0.03175.) */
export function adjustMultipleTTestPValues(
  ps: (number | null)[],
  correction: MultipleTTestCorrection,
  // Unused: a BKY q-value is defined without a level (see the docstring
  // above) — kept in the signature for the callers that pass the analysis Q.
  _q?: number,
): (number | null)[] {
  // NaN reads as null (R's p.adjust drops NA; NaN is NA in R).
  ps = ps.map((p) => (p != null && Number.isNaN(p) ? null : p));
  // m is the count of non-null P values (R's p.adjust drops NAs).
  const m = ps.filter((p) => p != null).length;
  if (correction === "none") return [...ps];
  if (correction === "holm-sidak" || correction === "sidak") {
    return adjustPValues(ps, correction);
  }
  if (correction === "bonferroni") {
    return ps.map((p) => (p == null ? null : Math.min(1, m * p)));
  }
  const indexed = ps.map((p, i) => [p, i] as const).filter(([p]) => p != null);
  const sorted = [...indexed].sort((a, b) => a[0]! - b[0]!);
  const adjusted = new Map<number, number>();
  if (correction === "fdr-bky") {
    // BKY q-values: the shared inversion of the two-stage procedure — a
    // q-value, not a BH value scaled by the stage-1 outcome.
    adjustBkyQValues(ps).forEach((v, i) => {
      if (v != null) adjusted.set(i, v);
    });
  } else if (correction === "holm") {
    // Step-down: the i-th smallest P (i = 1…m) takes the max over j ≤ i.
    let runningMax = 0;
    sorted.forEach(([p, i], rank) => {
      runningMax = Math.max(runningMax, Math.min(1, (m - rank) * p!));
      adjusted.set(i, runningMax);
    });
  } else {
    // BH first (fdr, fdr-by start here): the i-th smallest P
    // takes the min over k ≥ i of p_(k)·m/k — walk down from the largest.
    const bh = new Map<number, number>();
    let runningMin = 1;
    for (let rank = sorted.length - 1; rank >= 0; rank--) {
      const [p, i] = sorted[rank];
      runningMin = Math.min(runningMin, Math.min(1, (p! * m) / (rank + 1)));
      bh.set(i, runningMin);
    }
    if (correction === "fdr") {
      for (const [i, v] of bh) adjusted.set(i, v);
    } else if (correction === "fdr-by") {
      const harmonic = Array.from({ length: m }, (_, i) => 1 / (i + 1)).reduce((a, b) => a + b, 0);
      for (const [i, v] of bh) adjusted.set(i, Math.min(1, v * harmonic));
    }
  }
  return ps.map((p, i) => (p == null ? null : adjusted.get(i) ?? null));
}

export async function runMultipleTTests(
  columns: Column[],
  params: MultipleTTestsParams,
  titles: (string | null)[],
): Promise<AnalysisOutcome> {
  // A partial params object still runs with the missing fields defaulted
  // (BUG-REPORT #26): without this, `{}` sent `p.adjust(pr,"undefined")`
  // to R and the whole analysis failed.
  params = { ...DEFAULTS, ...params };
  if (!MULTIPLE_T_TEST_CORRECTIONS.includes(params.correction)) {
    return { error: `Unknown multiple-t-tests correction "${params.correction}".` };
  }
  const summaries = columns.some((c) => c.spread);
  if (summaries && (params.paired || !params.gaussian))
    return { error: "This test needs the values themselves: a table of summaries holds each cell's mean, SD and N." };
  const tested = summaries ? await onCells(columns, params, titles) : await onValues(columns, params);
  if ("error" in tested) return tested;
  const { name1, name2, testable, untested, v, groups } = tested;
  const pooled = params.gaussian && params.pooledSd;

  const rawP = testable.map((_, i) => v[`p_${i}`] ?? null);
  const adjustedP = adjustMultipleTTestPValues(rawP, params.correction, params.q);
  const threshold = significanceThreshold(params.correction, params.q);
  const significant = adjustedP.map((p) => p != null && p < threshold);
  const comparisons = testable.map((r, i) => ({
    group1: rowName(titles, r),
    group2: "",
    cells: [
      { group: name1, row: r },
      { group: name2, row: r },
    ] as [ComparedCell, ComparedCell],
    diff: v[`d_${i}`] ?? null,
    // The uncorrected P beside the corrected one in `p` — the results view
    // shows both when they differ (a correction was applied).
    rawP: rawP[i],
    // A t test's statistic and degrees of freedom — Welch's df differs row
    // to row, the pooled path shares one df across rows; the rank tests
    // have neither, so they leave both keys off.
    ...(params.gaussian ? { t: v[`t_${i}`] ?? null, df: v[`df_${i}`] ?? null } : {}),
    p: adjustedP[i],
    significant: significant[i],
  }));
  const testLabel = params.gaussian
    ? params.paired
      ? `Paired t test${params.pooledSd ? " (pooled SD across rows)" : ""}`
      : params.pooledSd
        ? "Unpaired t test (pooled SD across rows)"
        : "Welch's t test (no equal-SD assumption)"
    : `${params.paired ? "Wilcoxon signed-rank" : "Mann-Whitney"} test`;
  const correctionLabel =
    CORRECTION_LABEL[params.correction] +
    (isFdrCorrection(params.correction) ? `, Q = ${fdrQ(params.q)}%` : "");
  // One unified untested note: rows left out for too few replicates, and rows
  // whose test returned no p-value (no variation to test — a t test needs it).
  const noPValueRows = params.gaussian && !pooled ? testable.filter((_, i) => comparisons[i].p == null) : [];
  const untestedRows = [...untested, ...noPValueRows];
  return {
    testType: "multiple-t-tests",
    subtitle: params.gaussian
      ? "Multiple t tests"
      : `Multiple ${params.paired ? "Wilcoxon signed-rank" : "Mann-Whitney"} tests`,
    stats: [
      { label: "Rows compared", value: testable.length },
      {
        label: isFdrCorrection(params.correction)
          ? `Significant rows (adjusted P < ${fdrQ(params.q)}%)`
          : "Significant rows (P < 0.05)",
        value: significant.filter(Boolean).length,
      },
    ],
    groups,
    notes:
      `${testLabel} at each row, ${correctionLabel} across rows.` +
      (untestedRows.length
        ? ` Not tested: ${untestedRows.map((r) => `“${rowName(titles, r)}”`).join(", ")} (fewer than 2 values in a group, or values that don't vary).`
        : "") +
      (summaries ? " Computed from each cell's mean, SD and N as typed." : ""),
    comparisons,
    comparisonsLabel: `Per-row comparisons (${name1} vs. ${name2})`,
  };
}

/** Unpaired t tests from each row's two cells, `c(mean, variance, n)` in R: Welch's, as
 *  t.test computes it, or each row's t on one SD pooled across the rows. */
async function onCells(
  columns: Column[],
  params: MultipleTTestsParams,
  titles: (string | null)[],
): Promise<Tested | { error: string }> {
  const cells = cellRows(columns, titles);
  if (typeof cells === "string") return { error: cells };
  if (cells.size !== 2) return { error: "Multiple t tests need exactly 2 column groups." };
  const [[name1, rowsA], [name2, rowsB]] = [...cells];
  const all = rowsA.map((_, r) => r);
  const filled = all.filter((r) => rowsA[r] && rowsB[r] && rowsA[r].n > 1 && rowsB[r].n > 1);
  if (filled.length === 0) return { error: "Each row needs at least 2 replicate values in both groups." };
  // A row whose values don't vary can't be tested on its own scatter (pooled, the rows
  // share theirs: it is the whole table's that must vary).
  const varies = (r: number) => !(rowsA[r]!.flat && rowsB[r]!.flat);
  if (params.pooledSd && !filled.some(varies))
    return { error: "No row's values vary: there is no scatter to pool into a shared SD." };
  const testable = params.pooledSd ? filled : filled.filter(varies);
  if (testable.length === 0) return { error: "No row's values vary: there is no scatter to test." };
  const untested = all.filter((r) => !testable.includes(r) && (rowsA[r] || rowsB[r]));
  const v = await evalNamedVector(
    `${R_CELL};A<-list(${testable.map((r) => rowsA[r]!.r).join(",")});B<-list(${testable.map((r) => rowsB[r]!.r).join(",")})\n` +
      (params.pooledSd
        ? "ss<-sum(mapply(function(a,b)(a[3]-1)*a[2]+(b[3]-1)*b[2],A,B));dfp<-sum(mapply(function(a,b)a[3]+b[3]-2,A,B))\n" +
          "pr<-mapply(function(a,b)2*pt(-abs(a[1]-b[1])/sqrt(ss/dfp*(1/a[3]+1/b[3])),dfp),A,B)\n"
        : "pr<-mapply(function(a,b){e<-a[2]/a[3]+b[2]/b[3];df<-e^2/((a[2]/a[3])^2/(a[3]-1)+(b[2]/b[3])^2/(b[3]-1))\n" +
          "2*pt(-abs(a[1]-b[1])/sqrt(e),df)},A,B)\n") +
      rawResults(testable.length, (i) => `A[[${i + 1}]][1]-B[[${i + 1}]][1]`),
  );
  const groupOf = (name: string, rows: typeof rowsA) => ({ name, cells: rows.flatMap((c) => (c ? [c.r] : [])) });
  const groups = columns.some((c) => c.spread)
    ? await pooledGroups([groupOf(name1, rowsA), groupOf(name2, rowsB)])
    : (await describe([...groupRows(columns)].map(([name, rows]) => ({ name, values: rows.flat() })))).groups;
  return { name1, name2, testable, untested, v, groups };
}

/** Paired t tests and the rank tests, and the unpaired Gaussian tests, on each
 *  row's values: Titer's path (per-row t.test / wilcox.test in R, the correction
 *  across rows in TypeScript). */
async function onValues(
  columns: Column[],
  params: MultipleTTestsParams,
): Promise<Tested | { error: string }> {
  let name1: string;
  let name2: string;
  let rowsA: number[][];
  let rowsB: number[][];
  if (params.paired) {
    const paired = pairedGroupRows(columns);
    if (!paired) return { error: "Multiple t tests need exactly 2 column groups." };
    ({ name1, name2, rowsA, rowsB } = paired);
  } else {
    const rows = groupRows(columns);
    if (rows.size !== 2) return { error: "Multiple t tests need exactly 2 column groups." };
    [[name1, rowsA], [name2, rowsB]] = [...rows];
  }
  const testable = Array.from({ length: Math.min(rowsA.length, rowsB.length) }, (_, r) => r).filter(
    (r) => rowsA[r].length > 1 && rowsB[r].length > 1,
  );
  // The rows the ≥2-replicates rule excluded, named in the notes — the
  // "Rows compared" count alone never said which rows never got a test.
  const droppedRows = Array.from({ length: Math.min(rowsA.length, rowsB.length) }, (_, r) => r).filter(
    (r) => !testable.includes(r),
  );
  if (testable.length === 0) {
    return { error: `Each row needs at least 2 ${params.paired ? "paired " : ""}replicate values in both groups.` };
  }

  // Each row's test and its difference of means in R; the raw P values come
  // back and the correction across rows is TypeScript (see above). A Gaussian
  // row returns its P, t statistic and df together (one tryCatch per row — a
  // constant row gives NA for all three instead of aborting the analysis);
  // the rank tests have no t or df, so they return P only. Pooled: one SD
  // across every row (a single error term), each row's t on it.
  const a = (r: number) => rVec(rowsA[r]);
  const b = (r: number) => rVec(rowsB[r]);
  const test = (r: number) =>
    params.gaussian
      ? // A row constant in both groups (say [5,5,5] vs [5,5,5]) makes t.test
        // error "data are essentially constant" and abort the whole multi-row
        // analysis: that row's P is open instead, the other rows complete.
        `tryCatch({tt<-t.test(${a(r)},${b(r)},paired=${rBool(params.paired)});c(tt$p.value,unname(tt$statistic),unname(tt$parameter))},error=function(e)c(NA_real_,NA_real_,NA_real_))`
      : // wilcox.test warns of ties: the warning is the call's, so it wraps the call.
        `suppressWarnings(wilcox.test(${a(r)},${b(r)},paired=${rBool(params.paired)}))$p.value`;
  const pooled = params.gaussian && params.pooledSd;
  const rowsR = `A<-list(${testable.map(a).join(",")});B<-list(${testable.map(b).join(",")})`;
  const raw = pooled
    ? `${rowsR};D<-if(${rBool(params.paired)})mapply(function(x,y)x-y,A,B,SIMPLIFY=FALSE) else NULL
ss<-if(is.null(D))sum(mapply(function(x,y)sum((x-mean(x))^2)+sum((y-mean(y))^2),A,B)) else sum(sapply(D,function(d)sum((d-mean(d))^2)))
dfp<-if(is.null(D))sum(lengths(A)+lengths(B)-2) else sum(lengths(D)-1)
se2<-if(is.null(D))1/lengths(A)+1/lengths(B) else 1/lengths(D)
pr<-2*pt(-abs(mapply(function(x,y)mean(x)-mean(y),A,B)/sqrt(ss/dfp*se2)),dfp)
tv<-mapply(function(x,y)mean(x)-mean(y),A,B)/sqrt(ss/dfp*se2);dfv<-rep(dfp,length(A))`
    : params.gaussian
      ? `M<-cbind(${testable.map(test).join(",")});pr<-M[1,];tv<-M[2,];dfv<-M[3,]`
      : `pr<-c(${testable.map(test).join(",")})`;
  const v = await evalNamedVector(
    `${raw}\n` +
      `c(${testable
        .map((r, i) =>
          params.gaussian
            ? `p_${i}=pr[${i + 1}],t_${i}=tv[${i + 1}],df_${i}=dfv[${i + 1}],d_${i}=mean(${a(r)})-mean(${b(r)})`
            : `p_${i}=pr[${i + 1}],d_${i}=mean(${a(r)})-mean(${b(r)})`,
        )
        .join(",")})`,
  );
  if (pooled && v.p_0 == null && testable.length) {
    return { error: "Not enough replicate values to pool a shared SD across rows." };
  }
  const groups = (
    await describe([
      { name: name1, values: rowsA.flat() },
      { name: name2, values: rowsB.flat() },
    ])
  ).groups;
  return { name1, name2, testable, untested: droppedRows, v, groups };
}
