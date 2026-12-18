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
// Slice 1 covers: t tests (unpaired/paired/one-sample, Gaussian), the ordinary
// one-way ANOVA's omnibus quantities, correlation (Pearson/Spearman), simple
// linear regression, the log-rank survival comparison, and contingency tests
// (Pearson's chi-square, Yates', Fisher's exact on a 2×2). Anything else —
// including variants whose Titer numbers come from Titer-specific R helpers
// rather than a standard R call (Gehan–Breslow, Baptista–Pike odds ratios,
// effect-size intervals…) — is refused with a reason, never silently checked
// against a different computation. The verification is presentation/export
// only: it never changes a reported number.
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

/** The analyses Check-in-R slice 1 can recompute (seq 941). */
export const CHECKIN_R_TEST_TYPES = [
  "compare-two-groups",
  "one-sample-t",
  "anova",
  "correlation",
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
    return unsupported("Check-in-R slice 1 covers two data columns, not a Multiple Variables response/grouping assignment yet.");
  if (!p.gaussian)
    return unsupported("Check-in-R slice 1 covers Gaussian t tests; this run was non-parametric (Mann-Whitney / Wilcoxon), whose numbers come from a different R call.");
  if (p.paired && p.ratio)
    return unsupported("Check-in-R slice 1 does not cover the ratio paired t test (a t test on log-ratios) yet.");
  if (!p.paired && p.lognormal)
    return unsupported("Check-in-R slice 1 does not cover the lognormal t test (a t test on logarithms) yet.");
  const cols = dataColumns(columns);
  if (cols.length < 2) return unsupported("This result needs two data columns holding numbers.");
  const alt = rAlt(p.tails);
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
  if (!p.gaussian)
    return unsupported("Check-in-R slice 1 covers the Gaussian one-sample t test; this run was the Wilcoxon signed-rank test.");
  if (p.lognormal)
    return unsupported("Check-in-R slice 1 does not cover the lognormal one-sample t test yet.");
  const cols = dataColumns(columns);
  if (!cols.length) return unsupported("This result needs a data column holding numbers.");
  const dupOneSample = duplicateName(cols.map((c) => c.name));
  if (dupOneSample !== undefined) return duplicateGroupError(dupOneSample);
  const alt = rAlt(p.tails);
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
  if (p?.equalSd === false)
    return unsupported("Check-in-R slice 1 covers the ordinary (equal-SD) one-way ANOVA; this run was Welch's ANOVA with Brown–Forsythe, which needs its own recomputation.");
  if (p?.lognormal)
    return unsupported("Check-in-R slice 1 does not cover the lognormal ANOVA (on logarithms) yet.");
  if (p?.trend)
    return unsupported("Check-in-R slice 1 verifies the omnibus ANOVA quantities, not the linear-trend test; rerun without the trend test to check this analysis in R.");
  if (!hasStat(result, "F"))
    return unsupported("Check-in-R slice 1 covers the ordinary one-way ANOVA; this result's F is not the ordinary ANOVA's.");
  const cols = dataColumns(columns);
  if (cols.length < 2) return unsupported("This result needs at least two data columns holding numbers.");
  const dupAnova = duplicateName(cols.map((c) => c.name));
  if (dupAnova !== undefined) return duplicateGroupError(dupAnova);
  const quantities: CheckInRQuantity[] = [
    q("f_statistic", "F", "statistic", statValue(result, "F")),
    q("df_numerator", "DFn", "df", statValue(result, "DFn")),
    q("df_denominator", "DFd", "df", statValue(result, "DFd")),
    q("p_value", "P value", "pvalue", statValue(result, "P value")),
    q("r_squared", "R squared (eta squared)", "estimate", statValue(result, "R squared (eta squared)")),
  ];
  return {
    header: ["value", "group"],
    rows: cols.flatMap((g) => g.values.map((v) => [v, g.name])),
    webRDataLines: [
      `dat <- data.frame(value=${rVec(cols.flatMap((g) => g.values))}, group=${rVecStr(cols.flatMap((g) => g.values.map(() => g.name)))})`,
    ],
    computeLines: [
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

function buildCorrelation(result: AnalysisResult, columns: Column[], params: unknown): FamilyBuild | { error: string } {
  const p = params as XYCorrelationParams | undefined;
  if (p?.method === "kendall")
    return unsupported("Check-in-R slice 1 covers Pearson and Spearman correlations; this run was Kendall's tau, which needs its own recomputation.");
  const method = p?.method === "spearman" ? "spearman" : "pearson";
  const methodLabel = method === "spearman" ? "Spearman" : "Pearson";
  const mode = p?.mode ?? "x-vs-every-y";
  if (columns.some((c) => c.spread))
    return unsupported("Check-in-R slice 1 needs the values themselves; this correlation ran on a table of summaries.");
  if (mode === "matrix")
    return unsupported("Check-in-R slice 1 covers a correlation between two data sets and of X against each Y; the correlation matrix mode is a later slice.");
  if (mode === "two-datasets") {
    const [nameA, nameB] = p?.datasets ?? [];
    const a = columns.find((c) => c.name === nameA);
    const b = columns.find((c) => c.name === nameB);
    if (!a || !b) return unsupported("Choose two data sets to correlate before checking this analysis in R.");
    const { x, y } = pairUp(a, b);
    const quantities: CheckInRQuantity[] = [
      q("r", `${methodLabel} r`, "estimate", statValue(result, `${methodLabel} r`)),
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
      q(`y${i}_r`, `${row!.variable} — r`, "estimate", row!.r),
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
    return unsupported("Check-in-R slice 1 covers a single line, not the slopes-and-intercepts comparison.");
  if ((p?.ys?.length ?? 0) > 1)
    return unsupported("Check-in-R slice 1 covers a single Y data set's line; this result fitted several.");
  if ((p?.weights ?? "none") !== "none")
    return unsupported("Check-in-R slice 1 covers the unweighted line; this fit was weighted.");
  if (columns.some((c) => c.spread))
    return unsupported("Check-in-R slice 1 needs the values themselves; this line ran on a table of summaries.");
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
  const origin = p?.forceOrigin === true;
  const quantities: CheckInRQuantity[] = [
    q("slope", "Slope", "estimate", statValue(result, "Slope")),
    q("intercept", "Y-intercept", "estimate", statValue(result, "Y-intercept")),
    q("r_squared", "R squared", "estimate", statValue(result, "R squared")),
    q("p_value", "P value (slope ≠ 0)", "pvalue", statValue(result, "P value (slope ≠ 0)")),
  ];
  if (!origin && hasStat(result, "Pearson r"))
    quantities.splice(3, 0, q("pearson_r", "Pearson r", "estimate", statValue(result, "Pearson r")));
  const formula = origin ? "y ~ x + 0" : "y ~ x";
  const interceptExpr = origin ? "0" : "unname(cf[1])";
  const rLine = quantities.some((v) => v.key === "pearson_r") ? ", pearson_r=cor(dat$x, dat$y)" : "";
  return {
    header: ["x", "y"],
    rows: points.x.map((v, i) => [v, points!.y[i]]),
    webRDataLines: [`dat <- data.frame(x=${rVec(points.x)}, y=${rVec(points.y)})`],
    computeLines: [
      `fit <- lm(${formula}, data=dat)`,
      `cf <- coef(fit)`,
      `sm <- summary(fit)`,
      `r_values <- c(slope=unname(cf[length(cf)]), intercept=${interceptExpr}, r_squared=sm$r.squared, p_value=sm$coefficients[length(cf), 4]${rLine})`,
    ],
    quantities,
    requiredPackages: [],
    notes: [
      `Ordinary least-squares line of "${names[1]}" on "${names[0]}"${origin ? ", forced through the origin" : ""}.`,
      `R: lm(${formula}). Standard errors and confidence intervals Titer reports are not part of this check.`,
    ],
  };
}

// ── Survival (log-rank) ──────────────────────────────────────────────────────

function buildSurvival(result: AnalysisResult, columns: Column[], params: unknown): FamilyBuild | { error: string } {
  const p = params as SurvivalParams | undefined;
  const curveTest = p?.curveTest ?? "logrank";
  if (curveTest === "gehan")
    return unsupported("Check-in-R slice 1 covers the log-rank test; the Gehan–Breslow–Wilcoxon numbers come from Titer's own R code (survdiff has no such weights), so there is no standard R call to check them against yet.");
  if (curveTest === "trend")
    return unsupported("Check-in-R slice 1 covers the log-rank test; the trend test is a later slice.");
  if (p?.time !== undefined || p?.status !== undefined || p?.groupBy !== undefined)
    return unsupported("Check-in-R slice 1 covers a Survival table's groups, not a Multiple Variables time/status/grouping assignment yet.");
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
    return unsupported("Check-in-R slice 1 covers Fisher's exact test, Pearson's chi-square and Yates' correction; the chi-square test for trend is a later slice.");
  if (p?.oddsRatio === "baptista-pike" && (p.test ?? "fisher") === "fisher")
    return unsupported("Check-in-R slice 1 checks the Fisher P value and chi-square quantities; the Baptista–Pike odds-ratio interval is Titer's own computation and is not checked yet.");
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
  const quantities: CheckInRQuantity[] = [];
  const computeLines: string[] = [`m <- as.matrix(dat)`];
  const cr = (expr: string) => `suppressWarnings(chisq.test(m, correct=${expr}))`;
  if (test === "fisher") {
    computeLines.push(`ft <- fisher.test(m)`, `ct <- ${cr("FALSE")}`);
    computeLines.push(
      `r_values <- c(p_value=ft$p.value, odds_ratio=unname(ft$estimate), chi_square=unname(ct$statistic), df=unname(ct$parameter))`,
    );
    quantities.push(
      q("p_value", "P value (Fisher's exact test)", "pvalue", statValue(result, "P value (Fisher's exact test)")),
      q("odds_ratio", "Odds ratio (conditional estimate)", "estimate", statValue(result, "Odds ratio (conditional estimate)")),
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
  "linear-regression": buildLinearRegression,
  survival: buildSurvival,
  "chi-square": buildContingency,
};

/**
 * Build the Check-in-R pair (script + companion CSV) and the in-app webR twin
 * for a finished analysis result, or explain why this result cannot be checked
 * in R (slice 1 covers the families in `CHECKIN_R_TEST_TYPES`).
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
      `Check-in-R slice 1 covers t tests, one-way ANOVA, correlation, linear regression, the log-rank survival test and contingency tests. “${result.testType}” is a later slice.`,
    );
  if (columns.some((c) => c.spread) && result.testType !== "correlation" && result.testType !== "linear-regression")
    return unsupported("Check-in-R slice 1 recomputes from the values themselves; this result ran on a table of summaries (means, SDs and Ns).");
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
    `dat <- read.csv(${rStr(csvName)}, stringsAsFactors=FALSE, fileEncoding="UTF-8-BOM")`,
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
