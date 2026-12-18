// Check-in-R (seq 941): export an analysis result as a commented R script plus a
// companion CSV of the analysed data, recompute the headline quantities in R
// (base R wherever possible), and compare them with the values Titer reported —
// per-quantity PASS/FAIL verdicts under per-quantity tolerances. The same
// recomputation runs in-app through webR (`src/stats/checkin-r.ts`), so the
// script a user opens in RStudio is the check that already passed inside Titer.
//
// The pair format (BOM CSV + commented script with a comparison table) adapts
// the design of Variance's `variance-rexport` crate (maximedeprince/variance
// @ 880a45f342d5facd24ee2bc08427fcdd26785c01, GPL-3.0); this implementation is
// written for Titer and shares no code with it. See THIRD-PARTY-NOTICES.md.
//
// Slices 1–2 cover: t tests (unpaired/paired/one-sample, Gaussian — Student
// and Welch), the non-parametric rank tests on the same tables (Mann–Whitney,
// Wilcoxon matched-pairs and one-sample signed-rank), one-way ANOVA (ordinary
// and Welch's, omnibus quantities only), correlation (Pearson/Spearman/Kendall,
// two-datasets, X-vs-every-Y and the correlation matrix), simple linear
// regression (unweighted and weighted, one Y data set), the log-rank survival
// comparison, and contingency tests (Pearson's chi-square, Yates', Fisher's
// exact on a 2×2 — with the Baptista–Pike sample odds ratio when that interval
// method was chosen). Anything else — including variants whose Titer numbers
// come from Titer-specific R helpers rather than a standard R call
// (Gehan–Breslow, trend tests, Baptista–Pike and effect-size intervals,
// multi-Y fits…) — is refused with a reason, never silently checked against a
// different computation. The verification is presentation/export only: it
// never changes a reported number.
import type {
  AnalysisResult,
  AnovaParams,
  ChiSquareParams,
  CompareTwoGroupsParams,
  LinearRegressionParams,
  OneSampleTParams,
  SurvivalParams,
  XYCorrelationParams,
} from "../stats/types";
import { pairUp, splitXY, xyDataSetAt, xyPoints, type Column } from "./dataset";

/** The analyses Check-in-R slices 1–2 can recompute (seq 941). */
export const CHECKIN_R_TEST_TYPES = [
  "compare-two-groups",
  "one-sample-t",
  "anova",
  "correlation",
  "correlation-matrix",
  "linear-regression",
  "survival",
  "chi-square",
] as const;
export type CheckInRTestType = (typeof CHECKIN_R_TEST_TYPES)[number];
export const isCheckInRTestType = (t: string): t is CheckInRTestType =>
  (CHECKIN_R_TEST_TYPES as readonly string[]).includes(t);

/** Per-quantity tolerance kinds. A recomputed value passes when
 *  |actual − expected| ≤ abs + rel·|expected|. The table is pinned exactly
 *  by tests/plane27/checkin-r.ts. */
export const CHECKIN_R_TOLERANCES = {
  statistic: { abs: 1e-9, rel: 1e-6 },
  pvalue: { abs: 1e-9, rel: 1e-6 },
  df: { abs: 1e-9, rel: 1e-9 },
  estimate: { abs: 1e-8, rel: 1e-6 },
} as const;
export type CheckInRToleranceKind = keyof typeof CHECKIN_R_TOLERANCES;

export interface CheckInRQuantity {
  /** The R name the recomputation returns this quantity under. */
  key: string;
  /** The result-table label it came from (shown in the comparison). */
  label: string;
  kind: CheckInRToleranceKind;
  /** Titer's reported value; null when the result showed none (blank P…). */
  expected: number | null;
}

export interface CheckInRBundle {
  testType: CheckInRTestType;
  /** What the results sheet calls this analysis (subtitle, else the type). */
  title: string;
  scriptName: string;
  csvName: string;
  /** The commented R script (LF newlines, ends with a newline). */
  script: string;
  /** The companion CSV, UTF-8 with BOM (Variance's `.csv` convention). */
  csv: string;
  quantities: CheckInRQuantity[];
  /** The in-app (webR) twin of the script's recomputation: builds the same
   *  data frame from inline vectors and returns `c(<key>=…, …)`. */
  webRCode: string;
  /** R packages the recomputation needs (survival for the log-rank test). */
  requiredPackages: string[];
}

export type CheckInRVerdict = "PASS" | "FAIL" | "NOT CHECKED";

export interface CheckInRRow {
  key: string;
  label: string;
  expected: number | null;
  actual: number | null;
  /** |actual − expected|, or null when either side is missing. */
  difference: number | null;
  verdict: CheckInRVerdict;
}

export interface CheckInRReport {
  rows: CheckInRRow[];
  /** PASS when nothing failed and at least one quantity was checked. */
  overall: "PASS" | "FAIL";
}

/** Compare R-recomputed values (by quantity key) with Titer's, per tolerance. */
export function compareCheckInR(bundle: CheckInRBundle, rValues: Record<string, number | null>): CheckInRReport {
  const rows = bundle.quantities.map((q) => {
    const tol = CHECKIN_R_TOLERANCES[q.kind];
    const raw = rValues[q.key];
    const actual = typeof raw === "number" && !Number.isNaN(raw) ? raw : null;
    if (q.expected == null) return { key: q.key, label: q.label, expected: null, actual, difference: null, verdict: "NOT CHECKED" as const };
    if (actual == null)
      return { key: q.key, label: q.label, expected: q.expected, actual: null, difference: null, verdict: "FAIL" as const };
    const difference = actual === q.expected ? 0 : Math.abs(actual - q.expected);
    const verdict = difference <= tol.abs + tol.rel * Math.abs(q.expected) ? "PASS" : "FAIL";
    return { key: q.key, label: q.label, expected: q.expected, actual, difference, verdict: verdict as CheckInRVerdict };
  });
  const overall = rows.some((r) => r.verdict === "FAIL") || !rows.some((r) => r.verdict === "PASS") ? "FAIL" : "PASS";
  return { rows, overall };
}

// ── Small helpers (mirroring how the runners read a table) ──────────────────

/** A data column holding at least one number (`dataGroups` in column/base). */
const dataColumns = (columns: Column[]): Column[] => columns.filter((c) => c.values.length > 0);

const statValue = (result: AnalysisResult, label: string): number | null =>
  result.stats.find((s) => s.label === label)?.value ?? null;
const hasStat = (result: AnalysisResult, label: string): boolean => result.stats.some((s) => s.label === label);

/** A number as R/CSV text: the shortest round-trip decimal, `NA` when absent. */
const rNum = (v: number | null | undefined): string =>
  v == null || Number.isNaN(v) ? "NA" : String(v);

/** An R double-quoted string literal for a label. */
const rStr = (s: string): string =>
  `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r?\n/g, " ")}"`;

/** A CSV cell: quoted when it holds a comma, quote or newline. */
const csvCell = (v: string | number): string => {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** A CSV-safe, unique, R-valid column name derived from a column's title. */
const sanitizeName = (name: string, used: Set<string>): string => {
  let base = name.replace(/[^A-Za-z0-9_.]/g, "_").replace(/^(\d)/, "x_$1");
  if (base === "" || base === ".") base = "x";
  // A name R cannot take unquoted as a data.frame argument (`.5_dose`
  // lexes as a number; TRUE/FALSE/NA/NULL/Inf/NaN are literals) would
  // make the webR twin unparseable even though read.csv renames it.
  if (/^\.\d/.test(base) || ["TRUE", "FALSE", "NA", "NULL", "Inf", "NaN"].includes(base)) base = `x_${base}`;
  if (/^\.$/.test(base)) base = "x";
  // R reserved words and non-syntactic starts: a column titled "function",
  // "in", "_dose" or "..." cannot be a data.frame argument name unquoted
  // (the webR twin would not parse), and read.csv's make.names would rename
  // it so dat[["function"]] misses in the exported script. Prefix those
  // (and the NA_* typed-missing constants, which make.names also renames).
  if (
    /^_/.test(base) ||
    base === "..." ||
    ["if", "else", "repeat", "while", "function", "for", "in", "next", "break",
     "NA_integer_", "NA_real_", "NA_complex_", "NA_character_"].includes(base)
  )
    base = `x_${base}`;
  let candidate = base;
  let n = 2;
  while (used.has(candidate)) candidate = `${base}_${n++}`;
  used.add(candidate);
  return candidate;
};

/** A file-name slug from a title: lowercase ASCII words joined by `-`. */
const slugOf = (title: string, fallback: string): string => {
  const slug = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
  return slug || fallback;
};

const rVec = (values: readonly number[]): string => `c(${values.map((v) => rNum(v)).join(",")})`;
/** Text safe to splice into an R comment: a newline in a title or group
 *  name must not end the comment and become executable R in the script. */
const rComment = (s: string): string => s.replace(/[\r\n]+/g, " ");
const rVecStr = (values: readonly string[]): string => `c(${values.map(rStr).join(",")})`;

const rAlt = (tails: string | undefined): string =>
  tails === "less" ? "less" : tails === "greater" ? "greater" : "two.sided";
const rBool = (b: boolean): string => (b ? "TRUE" : "FALSE");

/** Long-format exports key groups by name, so two columns sharing a title
 *  would silently merge into one group in R (`unique(dat$group)`). Refuse
 *  with the reason instead of checking a merged-group computation. */
const duplicateName = (names: string[]): string | undefined => {
  const seen = new Set<string>();
  for (const n of names) {
    if (seen.has(n)) return n;
    seen.add(n);
  }
  return undefined;
};
const duplicateGroupError = (name: string): { error: string } =>
  unsupported(
    `Two data columns are both titled “${name}”: Check-in-R keys groups by title in the CSV, so they would merge into one group in R. Rename one column, then check again.`,
  );

interface FamilyBuild {
  /** Sanitized CSV header names, in order. */
  header: string[];
  /** CSV data rows (without the header). */
  rows: (string | number)[][];
  /** R lines building `dat` from inline vectors (the webR twin's data load). */
  webRDataLines: string[];
  /** R lines computing `r_values` from `dat` — shared verbatim by the script
   *  (where `dat` came from the CSV) and the webR twin. */
  computeLines: string[];
  quantities: CheckInRQuantity[];
  requiredPackages: string[];
  /** Scope notes, as script comments (what is and is not verified). */
  notes: string[];
  /** CSV columns that must stay character in R (group/dataset labels):
   *  read.csv would otherwise turn a group titled "NA" into a missing
   *  value and merge groups titled "01" and "1" into one numeric level,
   *  while the webR twin keeps them distinct strings. */
  characterColumns?: string[];
}

const q = (
  key: string,
  label: string,
  kind: CheckInRToleranceKind,
  expected: number | null,
): CheckInRQuantity => ({ key, label, kind, expected });

const unsupported = (reason: string): { error: string } => ({ error: reason });

// ── t tests ──────────────────────────────────────────────────────────────────

function buildTwoGroups(result: AnalysisResult, columns: Column[], params: unknown): FamilyBuild | { error: string } {
  const p = (params as CompareTwoGroupsParams | undefined) ?? {
    paired: false,
    gaussian: true,
    equalVariance: true,
    ratio: false,
    tails: "two-sided",
  };
  if (p.response !== undefined || p.groupBy !== undefined)
    return unsupported("Check-in-R covers two data columns, not a Multiple Variables response/grouping assignment yet.");
  // The runner resolves the ratio/lognormal forms only on the Gaussian path;
  // a non-parametric run ignores those flags, exactly as mirrored here.
  if (p.gaussian && p.paired && p.ratio)
    return unsupported("Check-in-R does not cover the ratio paired t test (a t test on log-ratios) yet.");
  if (p.gaussian && !p.paired && p.lognormal)
    return unsupported("Check-in-R does not cover the lognormal t test (a t test on logarithms) yet.");
  const cols = dataColumns(columns);
  if (cols.length < 2) return unsupported("This result needs two data columns holding numbers.");
  const alt = rAlt(p.tails);
  if (!p.gaussian) {
    // Mann–Whitney (unpaired) / Wilcoxon matched-pairs (paired): the runner's
    // own call is wilcox.test(..., conf.int=TRUE) with R defaults for the
    // exact/asymptotic choice, so the check mirrors it verbatim — same data,
    // same call, same P. The Hodges–Lehmann estimate is wilcox.test's; the
    // median difference is the difference of the (paired) medians, as the
    // runner reports it. Rank-biserial/AUC effect sizes and the interval are
    // not part of this check.
    const npQuantities: CheckInRQuantity[] = [
      q("test_statistic", "Test statistic", "statistic", statValue(result, "Test statistic")),
      q("p_value", "P value", "pvalue", statValue(result, "P value")),
      q("hodges_lehmann", "Hodges-Lehmann difference", "estimate", statValue(result, "Hodges-Lehmann difference")),
      q("median_difference", "Median difference", "estimate", statValue(result, "Median difference")),
    ];
    if (p.paired) {
      const [a, b] = [cols[0], cols[1]];
      const { x, y } = pairUp(a, b);
      return {
        header: ["x", "y"],
        rows: x.map((v, i) => [v, y[i]]),
        webRDataLines: [`dat <- data.frame(x=${rVec(x)}, y=${rVec(y)})`],
        computeLines: [
          `wt <- suppressWarnings(wilcox.test(dat$x, dat$y, paired=TRUE, alternative=${rStr(alt)}, conf.int=TRUE))`,
          `r_values <- c(test_statistic=unname(wt$statistic), p_value=wt$p.value, hodges_lehmann=unname(wt$estimate), median_difference=median(dat$x) - median(dat$y))`,
        ],
        quantities: npQuantities,
        requiredPackages: [],
        notes: [
          "Wilcoxon matched-pairs signed-rank test on the complete pairs (rows holding a value in both columns), with the Hodges–Lehmann pseudo-median difference and the median difference.",
          `R: wilcox.test(x, y, paired=TRUE, alternative="${alt}", conf.int=TRUE). The interval and rank-biserial effect size Titer reports are not part of this check.`,
        ],
      };
    }
    const [a, b] = [cols[0], cols[1]];
    if (a.name === b.name) return duplicateGroupError(a.name);
    const groups = [a, b];
    return {
      header: ["value", "group"],
      characterColumns: ["group"],
      rows: groups.flatMap((g) => g.values.map((v) => [v, g.name])),
      webRDataLines: [
        `dat <- data.frame(value=${rVec(groups.flatMap((g) => g.values))}, group=${rVecStr(groups.flatMap((g) => g.values.map(() => g.name)))})`,
      ],
      computeLines: [
        `lvl <- unique(dat$group)`,
        `wt <- suppressWarnings(wilcox.test(dat$value[dat$group == lvl[1]], dat$value[dat$group == lvl[2]], alternative=${rStr(alt)}, conf.int=TRUE))`,
        `r_values <- c(test_statistic=unname(wt$statistic), p_value=wt$p.value, hodges_lehmann=unname(wt$estimate), median_difference=median(dat$value[dat$group == lvl[1]]) - median(dat$value[dat$group == lvl[2]]))`,
      ],
      quantities: npQuantities,
      requiredPackages: [],
      notes: [
        "Mann–Whitney test of the first two data columns, with the Hodges–Lehmann difference and the median difference.",
        `R: wilcox.test(g0, g1, alternative="${alt}", conf.int=TRUE). The interval and AUC/rank-biserial effect sizes Titer reports are not part of this check.`,
      ],
    };
  }
  const quantities: CheckInRQuantity[] = [
    q("t_statistic", "t", "statistic", statValue(result, "t")),
    q("df", "df", "df", statValue(result, "df")),
    q("p_value", "P value", "pvalue", statValue(result, "P value")),
    q("mean_difference", p.paired ? "Mean of differences" : "Mean difference", "estimate", statValue(result, p.paired ? "Mean of differences" : "Mean difference")),
  ];
  if (p.paired) {
    const [a, b] = [cols[0], cols[1]];
    const { x, y } = pairUp(a, b);
    return {
      header: ["x", "y"],
      rows: x.map((v, i) => [v, y[i]]),
      webRDataLines: [`dat <- data.frame(x=${rVec(x)}, y=${rVec(y)})`],
      computeLines: [
        `tt <- t.test(dat$x, dat$y, paired=TRUE, alternative=${rStr(alt)})`,
        `r_values <- c(t_statistic=unname(tt$statistic), df=unname(tt$parameter), p_value=tt$p.value, mean_difference=unname(tt$estimate))`,
      ],
      quantities,
      requiredPackages: [],
      notes: [
        "Paired t test on the complete pairs (rows holding a value in both columns).",
        `R: t.test(x, y, paired=TRUE, alternative="${alt}").`,
      ],
    };
  }
  const [a, b] = [cols[0], cols[1]];
  if (a.name === b.name) return duplicateGroupError(a.name);
  const groups = [a, b];
  return {
    header: ["value", "group"],
    characterColumns: ["group"],
    rows: groups.flatMap((g) => g.values.map((v) => [v, g.name])),
    webRDataLines: [
      `dat <- data.frame(value=${rVec(groups.flatMap((g) => g.values))}, group=${rVecStr(groups.flatMap((g) => g.values.map(() => g.name)))})`,
    ],
    computeLines: [
      `lvl <- unique(dat$group)`,
      `tt <- t.test(dat$value[dat$group == lvl[1]], dat$value[dat$group == lvl[2]], var.equal=${rBool(p.equalVariance !== false)}, alternative=${rStr(alt)})`,
      `r_values <- c(t_statistic=unname(tt$statistic), df=unname(tt$parameter), p_value=tt$p.value, mean_difference=unname(tt$estimate[1] - tt$estimate[2]))`,
    ],
    quantities,
    requiredPackages: [],
    notes: [
      `Unpaired t test (${p.equalVariance === false ? "Welch, unequal variances" : "Student, equal variances"}) of the first two data columns.`,
      `R: t.test(g0, g1, var.equal=${p.equalVariance === false ? "FALSE" : "TRUE"}, alternative="${alt}").`,
    ],
  };
}

function buildOneSampleT(result: AnalysisResult, columns: Column[], params: unknown): FamilyBuild | { error: string } {
  const p = (params as OneSampleTParams | undefined) ?? { hypotheticalValue: 0, tails: "two-sided", gaussian: true };
  if (p.gaussian && p.lognormal)
    return unsupported("Check-in-R does not cover the lognormal one-sample t test yet.");
  const cols = dataColumns(columns);
  if (!cols.length) return unsupported("This result needs a data column holding numbers.");
  const dupOneSample = duplicateName(cols.map((c) => c.name));
  if (dupOneSample !== undefined) return duplicateGroupError(dupOneSample);
  const alt = rAlt(p.tails);
  if (!p.gaussian) {
    // Wilcoxon signed-rank against the hypothetical value: the runner's call
    // is wilcox.test(g, mu=..., conf.int=TRUE) with R defaults (exact, or the
    // tie-corrected normal approximation), mirrored verbatim. The median vs.
    // hypothetical is median(g) − μ as reported; the Hodges–Lehmann
    // pseudo-median vs. hypothetical is wilcox.test's estimate − μ, included
    // only when the result reports it (effect sizes on).
    const npQuantities: CheckInRQuantity[] = [];
    cols.forEach((g, i) => {
      npQuantities.push(
        q(`g${i}_statistic`, `${g.name} — Test statistic (V)`, "statistic", statValue(result, `${g.name} — Test statistic (V)`)),
        q(`g${i}_p_value`, `${g.name} — P value`, "pvalue", statValue(result, `${g.name} — P value`)),
        q(`g${i}_median_difference`, `${g.name} — Median vs. hypothetical`, "estimate", statValue(result, `${g.name} — Median vs. hypothetical`)),
      );
      if (hasStat(result, `${g.name} — Hodges-Lehmann pseudo-median vs. hypothetical`))
        npQuantities.push(
          q(`g${i}_hodges_lehmann`, `${g.name} — Hodges-Lehmann pseudo-median vs. hypothetical`, "estimate", statValue(result, `${g.name} — Hodges-Lehmann pseudo-median vs. hypothetical`)),
        );
    });
    const npCompute: string[] = [`lvl <- unique(dat$group)`];
    cols.forEach((_, i) => {
      npCompute.push(
        `wt${i} <- suppressWarnings(wilcox.test(dat$value[dat$group == lvl[${i + 1}]], mu=${rNum(p.hypotheticalValue)}, alternative=${rStr(alt)}, conf.int=TRUE))`,
      );
    });
    const npParts: string[] = [];
    cols.forEach((g, i) => {
      npParts.push(
        `g${i}_statistic=unname(wt${i}$statistic)`,
        `g${i}_p_value=wt${i}$p.value`,
        `g${i}_median_difference=median(dat$value[dat$group == lvl[${i + 1}]]) - ${rNum(p.hypotheticalValue)}`,
      );
      if (hasStat(result, `${g.name} — Hodges-Lehmann pseudo-median vs. hypothetical`))
        npParts.push(`g${i}_hodges_lehmann=unname(wt${i}$estimate) - ${rNum(p.hypotheticalValue)}`);
    });
    npCompute.push(`r_values <- c(${npParts.join(", ")})`);
    return {
      header: ["value", "group"],
      characterColumns: ["group"],
      rows: cols.flatMap((g) => g.values.map((v) => [v, g.name])),
      webRDataLines: [
        `dat <- data.frame(value=${rVec(cols.flatMap((g) => g.values))}, group=${rVecStr(cols.flatMap((g) => g.values.map(() => g.name)))})`,
      ],
      computeLines: npCompute,
      quantities: npQuantities,
      requiredPackages: [],
      notes: [
        `Wilcoxon signed-rank test of each data column against ${p.hypotheticalValue} (alternative="${alt}"), with the median and Hodges–Lehmann pseudo-median vs. the hypothetical value.`,
        "R: wilcox.test(x, mu=<value>, conf.int=TRUE). The interval and rank-biserial effect size Titer reports are not part of this check.",
      ],
    };
  }
  const quantities: CheckInRQuantity[] = [];
  cols.forEach((g, i) => {
    quantities.push(
      q(`g${i}_t`, `${g.name} — t`, "statistic", statValue(result, `${g.name} — t`)),
      q(`g${i}_df`, `${g.name} — df`, "df", statValue(result, `${g.name} — df`)),
      q(`g${i}_p_value`, `${g.name} — P value`, "pvalue", statValue(result, `${g.name} — P value`)),
      q(`g${i}_mean_difference`, `${g.name} — Mean vs. hypothetical`, "estimate", statValue(result, `${g.name} — Mean vs. hypothetical`)),
    );
  });
  const computeLines: string[] = [`lvl <- unique(dat$group)`];
  cols.forEach((_, i) => {
    computeLines.push(
      `tt${i} <- t.test(dat$value[dat$group == lvl[${i + 1}]], mu=${rNum(p.hypotheticalValue)}, alternative=${rStr(alt)})`,
    );
  });
  computeLines.push(
    `r_values <- c(${cols.map((_, i) => `g${i}_t=unname(tt${i}$statistic), g${i}_df=unname(tt${i}$parameter), g${i}_p_value=tt${i}$p.value, g${i}_mean_difference=unname(tt${i}$estimate) - ${rNum(p.hypotheticalValue)}`).join(", ")})`,
  );
  return {
    header: ["value", "group"],
    characterColumns: ["group"],
    rows: cols.flatMap((g) => g.values.map((v) => [v, g.name])),
    webRDataLines: [
      `dat <- data.frame(value=${rVec(cols.flatMap((g) => g.values))}, group=${rVecStr(cols.flatMap((g) => g.values.map(() => g.name)))})`,
    ],
    computeLines,
    quantities,
    requiredPackages: [],
    notes: [
      `One-sample t test of each data column against ${p.hypotheticalValue} (alternative="${alt}").`,
      "R: t.test(x, mu=<value>).",
    ],
  };
}

// ── One-way ANOVA (ordinary, equal SDs) ──────────────────────────────────────

function buildAnova(result: AnalysisResult, columns: Column[], params: unknown): FamilyBuild | { error: string } {
  const p = params as AnovaParams | undefined;
  if (p?.lognormal)
    return unsupported("Check-in-R does not cover the lognormal ANOVA (on logarithms) yet.");
  if (p?.trend)
    return unsupported("Check-in-R verifies the omnibus ANOVA quantities, not the linear-trend test; rerun without the trend test to check this analysis in R.");
  const cols = dataColumns(columns);
  if (cols.length < 2) return unsupported("This result needs at least two data columns holding numbers.");
  const dupAnova = duplicateName(cols.map((c) => c.name));
  if (dupAnova !== undefined) return duplicateGroupError(dupAnova);
  if (p?.equalSd === false) {
    // Welch's ANOVA: the runner's F is oneway.test's (var.equal=FALSE), its
    // parameter the two Welch dfs. The Brown–Forsythe F Titer reports beside
    // it is Titer's own closed form, and post-hocs are not checked — only the
    // Welch omnibus quantities oneway.test returns.
    if (!hasStat(result, "F (Welch)"))
      return unsupported("This result's F is not Welch's ANOVA F (oneway.test); it cannot be checked in R yet.");
    return {
      header: ["value", "group"],
      characterColumns: ["group"],
      rows: cols.flatMap((g) => g.values.map((v) => [v, g.name])),
      webRDataLines: [
        `dat <- data.frame(value=${rVec(cols.flatMap((g) => g.values))}, group=${rVecStr(cols.flatMap((g) => g.values.map(() => g.name)))})`,
      ],
      computeLines: [
        // Centered (and scaled at extreme magnitudes) exactly as the
        // runner does: raw values alike in their first digits, or past
        // ~1e100, lose the group differences / overflow the variances in
        // oneway.test, while F, df and P are affine-invariant.
        `gm <- mean(dat$value); sc <- max(abs(dat$value - gm)); if (!(sc > 1e100 || (sc > 0 && sc < 1e-100))) sc <- 1; dat$value <- (dat$value - gm) / sc`,
        `ot <- oneway.test(value ~ group, data=dat, var.equal=FALSE)`,
        `r_values <- c(f_statistic=unname(ot$statistic), df_numerator=unname(ot$parameter[1]), df_denominator=unname(ot$parameter[2]), p_value=ot$p.value)`,
      ],
      quantities: [
        q("f_statistic", "F (Welch)", "statistic", statValue(result, "F (Welch)")),
        q("df_numerator", "DFn", "df", statValue(result, "DFn")),
        q("df_denominator", "DFd", "df", statValue(result, "DFd")),
        q("p_value", "P value", "pvalue", statValue(result, "P value")),
      ],
      requiredPackages: [],
      notes: [
        "Welch's one-way ANOVA (unequal SDs): the omnibus F, its degrees of freedom and P value.",
        "The Brown–Forsythe F and any post-hoc comparisons in Titer's result are not part of this check.",
        "R: oneway.test(value ~ group, var.equal=FALSE).",
      ],
    };
  }
  if (!hasStat(result, "F"))
    return unsupported("This result's F is not the ordinary ANOVA's F; it cannot be checked in R yet.");
  const quantities: CheckInRQuantity[] = [
    q("f_statistic", "F", "statistic", statValue(result, "F")),
    q("df_numerator", "DFn", "df", statValue(result, "DFn")),
    q("df_denominator", "DFd", "df", statValue(result, "DFd")),
    q("p_value", "P value", "pvalue", statValue(result, "P value")),
    q("r_squared", "R squared (eta squared)", "estimate", statValue(result, "R squared (eta squared)")),
  ];
  return {
    header: ["value", "group"],
    characterColumns: ["group"],
    rows: cols.flatMap((g) => g.values.map((v) => [v, g.name])),
    webRDataLines: [
      `dat <- data.frame(value=${rVec(cols.flatMap((g) => g.values))}, group=${rVecStr(cols.flatMap((g) => g.values.map(() => g.name)))})`,
    ],
    computeLines: [
      `gm <- mean(dat$value); sc <- max(abs(dat$value - gm)); if (!(sc > 1e100 || (sc > 0 && sc < 1e-100))) sc <- 1; dat$value <- (dat$value - gm) / sc`,
      `fit <- aov(value ~ group, data=dat)`,
      `s <- summary(fit)[[1]]`,
      `r_values <- c(f_statistic=s[1, "F value"], df_numerator=s[1, "Df"], df_denominator=s[2, "Df"], p_value=s[1, "Pr(>F)"], r_squared=s[1, "Sum Sq"] / sum(s[, "Sum Sq"]))`,
    ],
    quantities,
    requiredPackages: [],
    notes: [
      "Ordinary one-way ANOVA (equal SDs): the omnibus F, its degrees of freedom, P value and eta squared.",
      "Any post-hoc comparisons in Titer's result are not part of this check.",
      "R: aov(value ~ group).",
    ],
  };
}

// ── Correlation ──────────────────────────────────────────────────────────────

/** The correlation matrix (XY mode among the Y sets, or a Multiple Variables
 *  correlation-matrix result): one cor.test per pair on pairwise-complete
 *  rows, exactly as both runners compute it. Only the reported upper-triangle
 *  entries are quantities (blank cells and the diagonal are not); the 95% CIs
 *  are not part of this check. */
function buildCorrelationMatrix(
  result: AnalysisResult,
  vars: Column[],
  methodRaw: string | undefined,
): FamilyBuild | { error: string } {
  const method = methodRaw === "spearman" ? "spearman" : methodRaw === "kendall" ? "kendall" : "pearson";
  const methodLabel = method === "spearman" ? "Spearman" : method === "kendall" ? "Kendall's tau" : "Pearson";
  const rWord = method === "kendall" ? "tau" : "r";
  if (vars.some((c) => c.spread))
    return unsupported("Check-in-R needs the values themselves; this correlation matrix ran on a table of summaries.");
  if (vars.length < 2) return unsupported("A correlation matrix needs at least two variables holding numbers.");
  const matrix = result.matrix;
  if (!matrix || matrix.variables.length !== vars.length)
    return unsupported("This result's correlation matrix could not be read back for a check.");
  const quantities: CheckInRQuantity[] = [];
  const pairs: [number, number][] = [];
  for (let i = 0; i < vars.length; i++) {
    for (let j = i + 1; j < vars.length; j++) {
      const r = matrix.r[i]?.[j] ?? null;
      if (r == null) continue;
      pairs.push([i, j]);
      quantities.push(
        q(`r_${i}_${j}`, `${vars[i].name} × ${vars[j].name} — ${rWord}`, "estimate", r),
        q(`p_${i}_${j}`, `${vars[i].name} × ${vars[j].name} — P value`, "pvalue", matrix.p[i]?.[j] ?? null),
      );
    }
  }
  if (!quantities.length)
    return unsupported("Titer computed no correlation-matrix entry to check (too few complete pairs, or a constant variable).");
  const used = new Set<string>();
  const header = vars.map((v) => sanitizeName(v.name, used));
  const rowIdx = [...new Set(vars.flatMap((v) => v.rows))].sort((a, b) => a - b);
  const rows: (string | number)[][] = rowIdx.map((r) => vars.map((v) => v.byRow[r] ?? ""));
  const colVec = (v: Column): string => `c(${rowIdx.map((r) => rNum(v.byRow[r])).join(",")})`;
  const computeLines: string[] = [];
  for (const [i, j] of pairs) {
    computeLines.push(
      `ok_${i}_${j} <- complete.cases(dat[[${rStr(header[i])}]], dat[[${rStr(header[j])}]])`,
      // Pearson only, magnitude-scaled as the runner scales (scaledForR):
      // raw values past ~1e140 overflow cor.test's sums of squares to
      // Inf/NaN (and underflow below ~1e-140), while r and P are
      // scale-invariant. Spearman/Kendall read ranks and stay raw —
      // scaling at extreme spreads would invent ties. The
      // .Machine$double.xmin floor keeps a constant-zero column at 0
      // (cor.test then answers NA under suppressWarnings) instead of
      // 0/0 = NaN, which errors and kills the whole script.
      method === "pearson"
        ? `a_${i}_${j} <- dat[[${rStr(header[i])}]][ok_${i}_${j}]; b_${i}_${j} <- dat[[${rStr(header[j])}]][ok_${i}_${j}]; ct_${i}_${j} <- suppressWarnings(cor.test(a_${i}_${j} / max(abs(a_${i}_${j}), .Machine$double.xmin), b_${i}_${j} / max(abs(b_${i}_${j}), .Machine$double.xmin), method=${rStr(method)}))`
        : `ct_${i}_${j} <- suppressWarnings(cor.test(dat[[${rStr(header[i])}]][ok_${i}_${j}], dat[[${rStr(header[j])}]][ok_${i}_${j}], method=${rStr(method)}))`,
    );
  }
  computeLines.push(
    `r_values <- c(${pairs.map(([i, j]) => `r_${i}_${j}=unname(ct_${i}_${j}$estimate), p_${i}_${j}=ct_${i}_${j}$p.value`).join(", ")})`,
  );
  return {
    header,
    rows,
    webRDataLines: [`dat <- data.frame(${vars.map((v, k) => `${header[k]}=${colVec(v)}`).join(", ")})`],
    computeLines,
    quantities,
    requiredPackages: [],
    notes: [
      `${methodLabel} correlation between every pair of variables, on pairwise-complete rows (the diagonal and blank cells are not checked).`,
      `R: cor.test(x, y, method="${method}") per pair. The 95% CIs Titer reports are not part of this check.`,
    ],
  };
}

function buildCorrelationMatrixResult(result: AnalysisResult, columns: Column[], params: unknown): FamilyBuild | { error: string } {
  const p = params as { method?: string } | undefined;
  return buildCorrelationMatrix(result, dataColumns(columns), p?.method);
}

function buildCorrelation(result: AnalysisResult, columns: Column[], params: unknown): FamilyBuild | { error: string } {
  const p = params as XYCorrelationParams | undefined;
  const method = p?.method === "spearman" ? "spearman" : p?.method === "kendall" ? "kendall" : "pearson";
  const methodLabel = method === "spearman" ? "Spearman" : method === "kendall" ? "Kendall's tau" : "Pearson";
  const mode = p?.mode ?? "x-vs-every-y";
  if (columns.some((c) => c.spread))
    return unsupported("Check-in-R needs the values themselves; this correlation ran on a table of summaries.");
  if (mode === "matrix") {
    const { ys } = splitXY(columns);
    if (ys.some((y) => y.columns.length > 1))
      return unsupported("A correlation matrix among Y data sets needs one value per row; this table has replicates.");
    return buildCorrelationMatrix(result, ys.map((y) => y.columns[0]).filter((c): c is Column => c !== undefined), p?.method);
  }
  if (mode === "two-datasets") {
    const [nameA, nameB] = p?.datasets ?? [];
    const a = columns.find((c) => c.name === nameA);
    const b = columns.find((c) => c.name === nameB);
    if (!a || !b) return unsupported("Choose two data sets to correlate before checking this analysis in R.");
    const { x, y } = pairUp(a, b);
    const rLabel = method === "kendall" ? "Kendall's tau" : `${methodLabel} r`;
    const quantities: CheckInRQuantity[] = [
      q("r", rLabel, "estimate", statValue(result, rLabel)),
      q("p_value", "P value", "pvalue", statValue(result, "P value")),
    ];
    if (method === "pearson" && hasStat(result, "R squared"))
      quantities.push(q("r_squared", "R squared", "estimate", statValue(result, "R squared")));
    const rSquaredLine = method === "pearson" ? ", r_squared=unname(ct$estimate)^2" : "";
    return {
      header: ["x", "y"],
      rows: x.map((v, i) => [v, y[i]]),
      webRDataLines: [`dat <- data.frame(x=${rVec(x)}, y=${rVec(y)})`],
      computeLines: [
        `ct <- suppressWarnings(cor.test(dat$x, dat$y, method=${rStr(method)}))`,
        `r_values <- c(r=unname(ct$estimate), p_value=ct$p.value${rSquaredLine})`,
      ],
      quantities,
      requiredPackages: [],
      notes: [
        `${methodLabel} correlation between "${a.name}" and "${b.name}" on their complete pairs.`,
        `R: cor.test(x, y, method="${method}"). The 95% CI Titer reports is not part of this check.`,
      ],
    };
  }
  // x-vs-every-y: X against each Y data set (each replicate a point).
  const { x: xCol, ys: yCols } = splitXY(columns);
  if (!xCol || yCols.length < 1)
    return unsupported("This correlation needs an XY table (an X column and at least one Y data set).");
  const corrs = result.correlations ?? [];
  const computed = yCols.map((y, i) => ({ y, i, row: corrs[i] })).filter((c) => c.row && c.row.r != null);
  const dupCorr = duplicateName(computed.map((c) => c.y.name));
  if (dupCorr !== undefined) return duplicateGroupError(dupCorr);
  if (!computed.length)
    return unsupported("Titer computed no X-vs-Y correlation to check (too few complete pairs, or a constant side).");
  const quantities: CheckInRQuantity[] = [];
  const rows: (string | number)[][] = [];
  const computeLines: string[] = [`lvl <- unique(dat$dataset)`];
  computed.forEach(({ y, i, row }, pos) => {
    const { x, y: ys } = xyPoints(xCol, y);
    ys.forEach((v, k) => rows.push([x[k], v, y.name]));
    quantities.push(
      q(`y${i}_r`, `${row!.variable} — ${method === "kendall" ? "tau" : "r"}`, "estimate", row!.r),
      q(`y${i}_p_value`, `${row!.variable} — P value`, "pvalue", row!.p),
    );
    computeLines.push(
      `ct${i} <- suppressWarnings(cor.test(dat$x[dat$dataset == lvl[${pos + 1}]], dat$y[dat$dataset == lvl[${pos + 1}]], method=${rStr(method)}))`,
    );
  });
  computeLines.push(
    `r_values <- c(${computed.map(({ i }) => `y${i}_r=unname(ct${i}$estimate), y${i}_p_value=ct${i}$p.value`).join(", ")})`,
  );
  return {
    header: ["x", "y", "dataset"],
    characterColumns: ["dataset"],
    rows,
    webRDataLines: [
      `dat <- data.frame(x=${rVec(rows.map((r) => r[0] as number))}, y=${rVec(rows.map((r) => r[1] as number))}, dataset=${rVecStr(rows.map((r) => r[2] as string))})`,
    ],
    computeLines,
    quantities,
    requiredPackages: [],
    notes: [
      `${methodLabel} correlation between X and each Y data set listed in the comparison (complete pairs only).`,
      `R: cor.test(x, y, method="${method}") per data set. The 95% CIs Titer reports are not part of this check.`,
    ],
  };
}

// ── Simple linear regression ─────────────────────────────────────────────────

function buildLinearRegression(result: AnalysisResult, columns: Column[], params: unknown): FamilyBuild | { error: string } {
  const p = params as LinearRegressionParams | undefined;
  if (p?.compareSlopes)
    return unsupported("Check-in-R covers a single line, not the slopes-and-intercepts comparison; that comparison is a later slice.");
  if ((p?.ys?.length ?? 0) > 1)
    return unsupported("Check-in-R covers a single Y data set's line; fitting several Y data sets is a later slice.");
  if (p?.fixedPoint && !(p.fixedPoint.x === 0 && p.fixedPoint.y === 0))
    return unsupported("Check-in-R does not cover a line constrained through a fixed point yet; rerun unconstrained (or through the origin) to check this analysis in R.");
  if (p?.replicates === "means")
    return unsupported("Check-in-R fits each replicate as its own point; the replicates-averaged fit is a later slice.");
  if (columns.some((c) => c.spread))
    return unsupported("Check-in-R needs the values themselves; this line ran on a table of summaries.");
  // The fitted pairs, mirroring the runner's pickXY.
  let points: { x: number[]; y: number[] } | undefined;
  let names: [string, string] = ["", ""];
  if (p?.x !== undefined) {
    const xa = columns.find((c) => c.name === p.x);
    const ya = columns.find((c) => c.name === p.y);
    if (xa && ya) {
      points = pairUp(xa, ya);
      names = [xa.name, ya.name];
    }
  } else {
    const { x, ys } = splitXY(columns);
    const y =
      p?.yColumn !== undefined ? xyDataSetAt(columns, p.yColumn, p.y) : p?.y === undefined ? ys[0] : ys.find((s) => s.name === p.y);
    if (x && y) {
      points = xyPoints(x, y);
      names = [x.name, y.name];
    }
  }
  if (!points || points.x.length < 3)
    return unsupported("This result's fitted X/Y pairs could not be read back for a check.");
  // Weighted line (1/Y, 1/Y², 1/X, 1/X²): the runner's schemes, with the same
  // positivity preconditions. The weights are built normalized from ratios
  // ((min|Y|/Y)² etc., as the runner builds them): the raw reciprocal
  // powers overflow to Inf at |Y| ~ 1e-200 and underflow to 0 at
  // |Y| ~ 1e200, and lm then returns NA although the fit is ordinary —
  // only relative weights matter. R² from summary() is then the weighted
  // R², as Titer reports.
  const weights = p?.weights ?? "none";
  const weightBad =
    (weights === "1/y" && points.y.some((v) => v <= 0)) ||
    (weights === "1/y2" && points.y.some((v) => v === 0)) ||
    (weights === "1/x" && points.x.some((v) => v <= 0)) ||
    (weights === "1/x2" && points.x.some((v) => v === 0));
  if (weightBad)
    return unsupported(`This fit was weighted by ${weights}, which needs ${weights === "1/y" || weights === "1/x" ? "positive" : "non-zero"} values; the fitted pairs do not allow it.`);
  const wExpr =
    weights === "1/y"
      ? "min(dat$y)/dat$y"
      : weights === "1/y2"
        ? "(min(abs(dat$y))/dat$y)^2"
        : weights === "1/x"
          ? "min(dat$x)/dat$x"
          : weights === "1/x2"
            ? "(min(abs(dat$x))/dat$x)^2"
            : "";
  const wLabel =
    weights === "1/y" ? "1/Y" : weights === "1/y2" ? "1/Y²" : weights === "1/x" ? "1/X" : weights === "1/x2" ? "1/X²" : "";
  const origin = p?.forceOrigin === true || (p?.fixedPoint !== undefined && p.fixedPoint.x === 0 && p.fixedPoint.y === 0);
  const quantities: CheckInRQuantity[] = [
    q("slope", "Slope", "estimate", statValue(result, "Slope")),
    q("intercept", "Y-intercept", "estimate", statValue(result, "Y-intercept")),
    q("r_squared", "R squared", "estimate", statValue(result, "R squared")),
    q("p_value", "P value (slope ≠ 0)", "pvalue", statValue(result, "P value (slope ≠ 0)")),
  ];
  if (!origin && hasStat(result, "Pearson r"))
    quantities.splice(3, 0, q("pearson_r", "Pearson r", "estimate", statValue(result, "Pearson r")));
  const formula = origin ? "y ~ x + 0" : "y ~ x";
  const interceptExpr = origin ? "0" : "unname(cf[1]) * sy";
  const rLine = quantities.some((v) => v.key === "pearson_r") ? ", pearson_r=cor(dat$x/sx, dat$y/sy)" : "";
  return {
    header: ["x", "y"],
    rows: points.x.map((v, i) => [v, points!.y[i]]),
    webRDataLines: [`dat <- data.frame(x=${rVec(points.x)}, y=${rVec(points.y)})`],
    computeLines: [
      ...(wExpr ? [`w <- ${wExpr}`] : []),
      // Fit on x/sx, y/sy (the runner scales likewise): at extreme
      // magnitudes the unscaled QR/residual sums overflow or underflow
      // and summary() returns NaN R²/P. Slope and intercept rescale
      // back below; R², P and r are scale-invariant.
      `sx <- max(abs(dat$x)); if (sx == 0) sx <- 1; sy <- max(abs(dat$y)); if (sy == 0) sy <- 1`,
      `fit <- lm(${formula}, data=data.frame(x=dat$x/sx, y=dat$y/sy)${wExpr ? ", weights=w" : ""})`,
      `cf <- coef(fit)`,
      `sm <- summary(fit)`,
      `r_values <- c(slope=unname(cf[length(cf)]) * sy / sx, intercept=${interceptExpr}, r_squared=sm$r.squared, p_value=sm$coefficients[length(cf), 4]${rLine})`,
    ],
    quantities,
    requiredPackages: [],
    notes: [
      `${wExpr ? "Weighted least-squares" : "Ordinary least-squares"} line of "${names[1]}" on "${names[0]}"${origin ? ", forced through the origin" : ""}${wExpr ? `, weighted by ${wLabel} (R² is weighted)` : ""}.`,
      `R: lm(${formula}${wExpr ? ", weights=w" : ""}). Standard errors and confidence intervals Titer reports are not part of this check.`,
    ],
  };
}

// ── Survival (log-rank) ──────────────────────────────────────────────────────

function buildSurvival(result: AnalysisResult, columns: Column[], params: unknown): FamilyBuild | { error: string } {
  const p = params as SurvivalParams | undefined;
  const curveTest = p?.curveTest ?? "logrank";
  if (curveTest === "gehan")
    return unsupported("Check-in-R covers the log-rank test; the Gehan–Breslow–Wilcoxon numbers come from Titer's own R code (survdiff has no such weights), so there is no standard R call to check them against yet.");
  if (curveTest === "trend")
    return unsupported("Check-in-R covers the log-rank test; the trend test is a later slice.");
  if (p?.time !== undefined || p?.status !== undefined || p?.groupBy !== undefined)
    return unsupported("Check-in-R covers a Survival table's groups, not a Multiple Variables time/status/grouping assignment yet.");
  const { x: xCol, ys: yCols } = splitXY(columns);
  if (!xCol) return unsupported("This survival analysis needs a Survival table (times with one event-code column per group).");
  if (yCols.some((y) => y.columns.length > 1))
    return unsupported("Each survival group needs one column of event codes, not replicates.");
  const groups = yCols.map((y) => ({ name: y.name, ...pairUp(xCol, y.columns[0]) })).filter((g) => g.y.length > 0);
  if (groups.length < 2) return unsupported("This result needs at least two groups holding subjects.");
  const dupSurvival = duplicateName(groups.map((g) => g.name));
  if (dupSurvival !== undefined) return duplicateGroupError(dupSurvival);
  const quantities: CheckInRQuantity[] = [
    q("chi_square", "Chi-square", "statistic", statValue(result, "Chi-square")),
    q("df", "df", "df", statValue(result, "df")),
    q("p_value", "P value", "pvalue", statValue(result, "P value")),
  ];
  return {
    header: ["time", "event", "group"],
    characterColumns: ["group"],
    rows: groups.flatMap((g) => g.x.map((t, i) => [t, g.y[i], g.name])),
    webRDataLines: [
      `dat <- data.frame(time=${rVec(groups.flatMap((g) => g.x))}, event=${rVec(groups.flatMap((g) => g.y))}, group=${rVecStr(groups.flatMap((g) => g.x.map(() => g.name)))})`,
    ],
    computeLines: [
      `d <- survival::survdiff(survival::Surv(dat$time, dat$event) ~ dat$group)`,
      `dfv <- length(unique(dat$group)) - 1`,
      `r_values <- c(chi_square=unname(d$chisq), df=dfv, p_value=pchisq(d$chisq, dfv, lower.tail=FALSE))`,
    ],
    quantities,
    requiredPackages: ["survival"],
    notes: [
      "Log-rank (Mantel–Cox) comparison of the survival curves: chi-square, degrees of freedom and P value.",
      "Median survivals, hazard ratios and any pairwise comparisons Titer reports are not part of this check.",
      "R: survival::survdiff(Surv(time, event) ~ group).",
    ],
  };
}

// ── Contingency tests ────────────────────────────────────────────────────────

function buildContingency(result: AnalysisResult, columns: Column[], params: unknown): FamilyBuild | { error: string } {
  const p = params as ChiSquareParams | undefined;
  if (p?.test === "trend")
    return unsupported("Check-in-R covers Fisher's exact test, Pearson's chi-square and Yates' correction; the chi-square test for trend is a later slice.");
  const cols = dataColumns(columns);
  if (cols.length < 2) return unsupported("A contingency table needs at least two group columns holding counts.");
  // Complete rows only: a count in every group column (the runner's matrix).
  const rowsIdx = cols[0].rows.filter((r) => cols.every((c) => c.byRow[r] != null));
  const matrix = rowsIdx.map((r) => cols.map((c) => c.byRow[r]!));
  if (matrix.length < 2) return unsupported("This table needs at least two rows with a count in every group column.");
  const is2x2 = matrix.length === 2 && cols.length === 2;
  const test = p?.test ?? (is2x2 ? "fisher" : "chi-square");
  if ((test === "fisher" || test === "yates") && !is2x2)
    return unsupported("Fisher's exact test and Yates' correction are for a 2 × 2 table; this one is not.");
  const correct = test === "yates";
  // Baptista–Pike interval method (Fisher runs only): the reported point is
  // the sample odds ratio a·d/b·c — checked here — while the Baptista–Pike
  // interval itself is Titer's mid-p inversion and stays unchecked (noted in
  // the script). Without it, the conditional estimate is fisher.test's.
  const bpSample = test === "fisher" && p?.oddsRatio === "baptista-pike" && hasStat(result, "Odds ratio (Baptista–Pike)");
  const quantities: CheckInRQuantity[] = [];
  const computeLines: string[] = [`m <- as.matrix(dat)`];
  const cr = (expr: string) => `suppressWarnings(chisq.test(m, correct=${expr}))`;
  if (test === "fisher") {
    computeLines.push(`ft <- fisher.test(m)`, `ct <- ${cr("FALSE")}`);
    computeLines.push(
      `r_values <- c(p_value=ft$p.value, odds_ratio=${bpSample ? "unname((m[1,1]*m[2,2])/(m[1,2]*m[2,1]))" : "unname(ft$estimate)"}, chi_square=unname(ct$statistic), df=unname(ct$parameter))`,
    );
    quantities.push(
      q("p_value", "P value (Fisher's exact test)", "pvalue", statValue(result, "P value (Fisher's exact test)")),
      bpSample
        ? q("odds_ratio", "Odds ratio (Baptista–Pike)", "estimate", statValue(result, "Odds ratio (Baptista–Pike)"))
        : q("odds_ratio", "Odds ratio (conditional estimate)", "estimate", statValue(result, "Odds ratio (conditional estimate)")),
      q("chi_square", "Chi-square (for reference)", "statistic", statValue(result, "Chi-square (for reference)")),
      q("df", "df", "df", statValue(result, "df")),
    );
  } else {
    computeLines.push(
      `ct <- ${cr(rBool(correct))}`,
      `r_values <- c(chi_square=unname(ct$statistic), df=unname(ct$parameter), p_value=ct$p.value)`,
    );
    quantities.push(
      q("chi_square", test === "yates" ? "Chi-square (Yates' correction)" : "Chi-square", "statistic", statValue(result, test === "yates" ? "Chi-square (Yates' correction)" : "Chi-square")),
      q("df", "df", "df", statValue(result, "df")),
      q("p_value", "P value", "pvalue", statValue(result, "P value")),
    );
  }
  const used = new Set<string>();
  const header = cols.map((c) => sanitizeName(c.name, used));
  return {
    header,
    rows: matrix,
    webRDataLines: [
      `dat <- data.frame(${header.map((h, j) => `${h}=${rVec(matrix.map((r) => r[j]))}`).join(", ")})`,
    ],
    computeLines,
    quantities,
    requiredPackages: [],
    notes: [
      `Contingency table ${matrix.length} × ${cols.length} (complete rows only): ${test === "fisher" ? "Fisher's exact test (with the uncorrected chi-square for reference)" : test === "yates" ? "Pearson's chi-square with Yates' correction" : "Pearson's chi-square test"}.`,
      "R: " + (test === "fisher" ? "fisher.test(m) and chisq.test(m, correct=FALSE)." : `chisq.test(m, correct=${correct ? "TRUE" : "FALSE"}).`),
      ...(bpSample
        ? ["The Baptista–Pike odds-ratio interval Titer reports is its own mid-p computation and is not part of this check; the sample odds ratio a·d/b·c is."]
        : []),
      "Effect sizes and intervals Titer reports (odds-ratio interval, relative risk, Phi…) are not part of this check.",
    ],
  };
}

// ── Script assembly ──────────────────────────────────────────────────────────

const BUILDERS: Record<CheckInRTestType, (r: AnalysisResult, c: Column[], p: unknown) => FamilyBuild | { error: string }> = {
  "compare-two-groups": buildTwoGroups,
  "one-sample-t": buildOneSampleT,
  anova: buildAnova,
  correlation: buildCorrelation,
  "correlation-matrix": buildCorrelationMatrixResult,
  "linear-regression": buildLinearRegression,
  survival: buildSurvival,
  "chi-square": buildContingency,
};

/**
 * Build the Check-in-R pair (script + companion CSV) and the in-app webR twin
 * for a finished analysis result, or explain why this result cannot be checked
 * in R (slices 1–2 cover the families in `CHECKIN_R_TEST_TYPES`).
 */
export function prepareCheckInR(input: {
  result: AnalysisResult;
  columns: Column[];
  params?: unknown;
  createdAt?: string;
}): CheckInRBundle | { error: string } {
  const { result, columns } = input;
  if (!isCheckInRTestType(result.testType))
    return unsupported(
      `Check-in-R (slices 1-2) covers t tests and rank tests, one-way ANOVA, correlation, linear regression, the log-rank survival test and contingency tests. “${result.testType}” is a later slice.`,
    );
  if (columns.some((c) => c.spread) && result.testType !== "correlation" && result.testType !== "linear-regression")
    return unsupported("Check-in-R recomputes from the values themselves; this result ran on a table of summaries (means, SDs and Ns).");
  const built = BUILDERS[result.testType](result, columns, input.params);
  if ("error" in built) return built;
  const title = result.subtitle ?? result.testType;
  const slug = slugOf(title, result.testType);
  const scriptName = `${slug}-checkin-r.R`;
  const csvName = `${slug}-checkin-r-data.csv`;
  const csv =
    "\uFEFF" +
    [built.header.map(csvCell).join(","), ...built.rows.map((r) => r.map(csvCell).join(","))].join("\n") +
    "\n";
  const createdAt = input.createdAt ?? new Date().toISOString();
  const pkgLines = built.requiredPackages.map((pkg) => `# Requires the R package "${pkg}" (loaded below).`);
  const lines: string[] = [
    `# ${rComment(title)} — Check-in-R (seq 941)`,
    `# Analysis type: ${result.testType}`,
    `# Created: ${rComment(createdAt)}`,
    `#`,
    `# This script recomputes the analysis from the companion data file and`,
    `# compares each quantity with the value Titer reported, under the`,
    `# per-quantity tolerances baked into the comparison table below.`,
    `# Data: ${csvName} (keep it beside this script; UTF-8 CSV with BOM).`,
    ...pkgLines,
    `#`,
    `# The file pair (commented script + companion CSV) adapts the design of`,
    `# Variance's variance-rexport (maximedeprince/variance @ 880a45f, GPL-3.0);`,
    `# this implementation was written for Titer. Titer is GPL-3.0-or-later.`,
    ``,
    `## 1. Data`,
    ...built.requiredPackages.map((pkg) => `library(${pkg})`),
    `dat <- read.csv(${rStr(csvName)}, stringsAsFactors=FALSE, fileEncoding="UTF-8-BOM", na.strings=character()${built.characterColumns?.length ? `, colClasses=c(${built.characterColumns.map((c) => `${c}="character"`).join(", ")})` : ""})`,
    ``,
    `## 2. Recomputation`,
    ...built.notes.map((n) => `# ${rComment(n)}`),
    ...built.computeLines,
    ``,
    `## 3. Comparison with Titer's values`,
    `expected <- data.frame(`,
    `  quantity=c(${built.quantities.map((v) => rStr(v.key)).join(", ")}),`,
    `  label=c(${built.quantities.map((v) => rStr(v.label)).join(", ")}),`,
    `  titer=c(${built.quantities.map((v) => rNum(v.expected)).join(", ")}),`,
    `  tol_abs=c(${built.quantities.map((v) => rNum(CHECKIN_R_TOLERANCES[v.kind].abs)).join(", ")}),`,
    `  tol_rel=c(${built.quantities.map((v) => rNum(CHECKIN_R_TOLERANCES[v.kind].rel)).join(", ")}),`,
    `  stringsAsFactors=FALSE)`,
    `comparison <- data.frame(quantity=expected$quantity, label=expected$label, titer=expected$titer,`,
    `  tol_abs=expected$tol_abs, tol_rel=expected$tol_rel,`,
    `  r=as.numeric(r_values[expected$quantity]), stringsAsFactors=FALSE)`,
    `comparison$difference <- comparison$r - comparison$titer`,
    `comparison$verdict <- ifelse(is.na(comparison$titer), "NOT CHECKED",`,
    `  ifelse(is.na(comparison$r), "FAIL",`,
    `    ifelse(abs(comparison$difference) <= comparison$tol_abs + comparison$tol_rel * abs(comparison$titer), "PASS", "FAIL")))`,
    `print(comparison)`,
    `if (any(comparison$verdict == "FAIL") || !any(comparison$verdict == "PASS")) {`,
    `  cat("Overall: FAIL\\n")`,
    `} else {`,
    `  cat("Overall: PASS\\n")`,
    `}`,
    ``,
    `## 4. Session`,
    `sessionInfo()`,
    ``,
  ];
  const script = lines.join("\n");
  const webRCode = [...built.requiredPackages.map((pkg) => `library(${pkg})`), ...built.webRDataLines, ...built.computeLines, `r_values`].join("\n");
  return {
    testType: result.testType,
    title,
    scriptName,
    csvName,
    script,
    csv,
    quantities: built.quantities,
    webRCode,
    requiredPackages: built.requiredPackages,
  };
}
