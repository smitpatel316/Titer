/// <reference types="node" />
// Plane31 lane C pins: Copy-Methods remainder + journal PDF metadata, on
// base origin/main e1e0b77a (2.11.0). Seq 942 (plane26) already shipped
// nine types (compare-two-groups, one-sample-t, anova, kruskal-wallis,
// correlation, linear-regression, two-/three-way and multifactor ANOVA)
// and all five journal presets (Nature/Science/Cell/PNAS/PLOS) — those
// are clean controls here (pass on base and head). FAIL on base, PASS on
// head: rm-anova, friedman, chi-square (all three runner branches),
// shapiro-wilk (Normality tests), kolmogorov-smirnov, one-sample-ks
// sentences (undefined on base), and the PDF /Producer entry (absent on
// base). Every new expected string is hand-derived from the APA
// formatters and the fixture rows, whose labels mirror the runners
// (column/rm-anova.ts, column/friedman.ts, contingency/chi-square.ts,
// column/shapiro-wilk.ts, column/kolmogorov-smirnov.ts,
// column/one-sample-ks.ts). Perturbation pins: changing one statistic
// in a fixture changes the sentence to the new number (numbers trace to
// the result object, never frozen text).
//
// Standalone: `node --import tsx tests/plane31/copy-methods.ts`.
import { COPY_METHODS_TYPES, apaNum, methodsSentence } from "../../src/lib/copy-methods";
import { journalDrawSize, journalPresetById } from "../../src/lib/journal-presets";
import { svgToPdf } from "../../src/lib/vector-export";
import type { AnalysisResult, GroupDescriptives } from "../../src/stats/types";

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail = ""): void {
  if (cond) {
    pass++;
    console.log(`ok   ${name}`);
  } else {
    fail++;
    console.log(`FAIL ${name} ${detail}`);
  }
}
function eq(name: string, got: unknown, want: unknown): void {
  check(name, got === want, `got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);
}

const grp = (name: string, mean: number, n: number): GroupDescriptives =>
  ({
    name,
    n,
    mean,
    median: mean,
    sd: 1,
    sem: 0.3,
    sum: mean * n,
    min: mean - 1,
    max: mean + 1,
    q1: mean,
    q3: mean,
    range: 2,
    skewness: 0,
    kurtosis: 0,
    cv: 10,
    geoMean: mean,
    ciLow: mean - 1,
    ciHigh: mean + 1,
  }) as GroupDescriptives;
const res = (o: Partial<AnalysisResult>): AnalysisResult =>
  ({ testType: "rm-anova", stats: [], groups: [], notes: "", ...o }) as AnalysisResult;
/** A copy of `r` with one stat row's value replaced (the perturbation). */
function perturbed(r: AnalysisResult, label: string, value: number): AnalysisResult {
  const c = JSON.parse(JSON.stringify(r)) as AnalysisResult;
  const row = c.stats.find((s) => s.label === label);
  if (!row) throw new Error(`no such stat row: ${label}`);
  row.value = value;
  return c;
}
function perturbedSentence(
  name: string,
  type: Parameters<typeof methodsSentence>[0],
  params: Parameters<typeof methodsSentence>[1],
  r: AnalysisResult,
  label: string,
  value: number,
  needle: string,
): void {
  const before = methodsSentence(type, params, r);
  const after = methodsSentence(type, params, perturbed(r, label, value));
  check(
    `${name}: perturbed ${label} changes the sentence to the new number`,
    before !== undefined && after !== undefined && after !== before && after.includes(needle),
    `before ${JSON.stringify(before)} after ${JSON.stringify(after)} needle ${needle}`,
  );
}

// ── Clean controls: seq 942 behaviour unchanged (pass on base too) ─────
{
  const welch = res({
    testType: "compare-two-groups",
    subtitle: "Welch's t test",
    groups: [grp("Ctrl", 10.25, 15), grp("Treated", 12.75, 15)],
    stats: [
      { label: "t", value: 2.137 },
      { label: "df", value: 17.537 },
      { label: "P value", value: 0.0463, p: true },
      { label: "Mean difference", value: 2.5 },
      { label: "95% CI lower", value: 0.043 },
      { label: "95% CI upper", value: 4.957 },
      { label: "Cohen's d", value: 0.781 },
      { label: "Cohen's d 95% CI lower", value: 0.032 },
      { label: "Cohen's d 95% CI upper", value: 1.524 },
    ],
    checks: [
      { ok: true, text: "Normality of residuals (Shapiro-Wilk): consistent with a normal distribution (P = 0.31)." },
    ],
  });
  eq(
    "control: welch sentence unchanged",
    methodsSentence("compare-two-groups", { paired: false, gaussian: true, equalVariance: false, ratio: false, tails: "two-sided" }, welch),
    "A Welch's t test compared Ctrl and Treated (Ctrl: M = 10.25; Treated: M = 12.75): t(17.54) = 2.14, p = .046. " +
      "The mean difference was 2.50 (95% CI [0.04, 4.96]). Cohen's d was 0.78 (95% CI [0.03, 1.52]). " +
      "Assumption checks: Normality of residuals (Shapiro-Wilk): consistent with a normal distribution (P = 0.31).",
  );
  eq("control: unsupported type still offers no sentence", methodsSentence("descriptive-statistics", undefined, welch), undefined);
}

// ── rm-anova ────────────────────────────────────────────────────────────
const rmBase = res({
  subtitle: "Repeated-measures one-way ANOVA",
  groups: [grp("A", 1, 10), grp("B", 2, 10), grp("C", 3, 10)],
  stats: [
    { label: "F", value: 4.21 },
    { label: "DFn", value: 2 },
    { label: "DFd", value: 18 },
    { label: "P value", value: 0.0234, p: true },
    { label: "R squared (eta squared)", value: 0.2381 },
  ],
});
eq(
  "rm-anova sentence (F, both df, eta squared)",
  methodsSentence("rm-anova", undefined, rmBase),
  "A repeated-measures one-way ANOVA compared the means of A, B and C: F(2, 18) = 4.21, p = .023. Eta squared was .24.",
);
const rmGg = res({
  subtitle: "Repeated-measures one-way ANOVA",
  groups: [grp("A", 1, 10), grp("B", 2, 10), grp("C", 3, 10)],
  stats: [
    { label: "F", value: 4.21 },
    { label: "DFn", value: 1.5 },
    { label: "DFd", value: 13.5 },
    { label: "P value", value: 0.0621, p: true },
    { label: "R squared (eta squared)", value: 0.2381 },
    { label: "Geisser-Greenhouse epsilon", value: 0.751 },
  ],
});
eq(
  "rm-anova GG sentence (corrected df, epsilon note)",
  methodsSentence("rm-anova", { sphericity: false } as never, rmGg),
  "A repeated-measures one-way ANOVA compared the means of A, B and C: F(1.50, 13.50) = 4.21, p = .062. " +
    "Eta squared was .24. The Geisser-Greenhouse correction (epsilon = 0.75) was applied.",
);
eq(
  "mixed-effects (rm-anova type, mixed) offers no RM sentence (its DFd label differs)",
  methodsSentence(
    "rm-anova",
    { mixed: true } as never,
    res({
      subtitle: "Mixed-effects model (REML)",
      groups: [grp("A", 1, 10), grp("B", 2, 10), grp("C", 3, 10)],
      stats: [
        { label: "F", value: 4.21 },
        { label: "DFn", value: 2 },
        { label: "DFd (Satterthwaite)", value: 17.2 },
        { label: "P value", value: 0.0234, p: true },
      ],
    }),
  ),
  undefined,
);
perturbedSentence("rm-anova", "rm-anova", undefined, rmBase, "F", 9.87, "F(2, 18) = 9.87");

// ── friedman ────────────────────────────────────────────────────────────
const fried = res({
  testType: "friedman",
  subtitle: "Friedman test",
  groups: [grp("A", 1, 10), grp("B", 2, 10), grp("C", 3, 10)],
  stats: [
    { label: "Friedman statistic (Q)", value: 8.53 },
    { label: "df", value: 2 },
    { label: "P value", value: 0.014, p: true },
    { label: "Kendall's W", value: 0.31 },
  ],
});
eq(
  "friedman sentence (Q, df, Kendall's W)",
  methodsSentence("friedman", undefined, fried),
  "A Friedman test compared A, B and C: Q(2) = 8.53, p = .014. Kendall's W was .31.",
);
eq(
  "friedman without W (effect sizes off) still quotes Q",
  methodsSentence("friedman", undefined, perturbed(fried, "Kendall's W", null as unknown as number)),
  "A Friedman test compared A, B and C: Q(2) = 8.53, p = .014.",
);
perturbedSentence("friedman", "friedman", undefined, fried, "Friedman statistic (Q)", 11.24, "Q(2) = 11.24");

// ── chi-square (contingency) ────────────────────────────────────────────
const chiRxC = res({
  testType: "chi-square",
  subtitle: "Pearson's chi-square test",
  groups: [],
  stats: [
    { label: "Chi-square", value: 12.59 },
    { label: "df", value: 6 },
    { label: "P value", value: 0.0651, p: true },
    { label: "Cramér's V", value: 0.22 },
    { label: "Cramér's V 95% CI lower", value: 0 },
    { label: "Cramér's V 95% CI upper", value: 0.381 },
  ],
});
eq(
  "chi-square RxC sentence (Pearson, Cramér's V + CI)",
  methodsSentence("chi-square", undefined, chiRxC),
  "A Pearson's chi-square test examined the contingency table: χ²(6) = 12.59, p = .065. Cramér's V was .22 (95% CI [0.00, 0.38]).",
);
const chiTrend = res({
  testType: "chi-square",
  subtitle: "Pearson's chi-square test",
  groups: [],
  stats: [
    ...chiRxC.stats,
    { label: "Chi-square for trend", value: 5.2 },
    { label: "P value (test for trend)", value: 0.0228, p: true },
  ],
});
eq(
  "chi-square RxC + trend sentence",
  methodsSentence("chi-square", undefined, chiTrend),
  "A Pearson's chi-square test examined the contingency table: χ²(6) = 12.59, p = .065. Cramér's V was .22 (95% CI [0.00, 0.38])." +
    " The chi-square test for trend was χ²(1) = 5.20, p = .023.",
);
const chiYates = res({
  testType: "chi-square",
  subtitle: "Chi-square test with Yates' correction",
  groups: [],
  stats: [
    { label: "P value", value: 0.0501, p: true },
    { label: "Chi-square (Yates' correction)", value: 3.84 },
    { label: "df", value: 1 },
    { label: "Odds ratio (conditional estimate)", value: 2.1 },
    { label: "Odds ratio 95% CI lower", value: 0.98 },
    { label: "Odds ratio 95% CI upper", value: 4.42 },
    { label: "Phi", value: 0.14 },
    { label: "Phi 95% CI lower", value: -0.041 },
    { label: "Phi 95% CI upper", value: 0.312 },
  ],
});
eq(
  "chi-square 2x2 Yates sentence (corrected statistic, Phi + CI)",
  methodsSentence("chi-square", undefined, chiYates),
  "A chi-square test with Yates' correction examined the 2 × 2 contingency table: χ²(1) = 3.84, p = .050. Phi was .14 (95% CI [-0.04, 0.31]).",
);
const chiFisher = res({
  testType: "chi-square",
  subtitle: "Fisher's exact test",
  groups: [],
  stats: [
    { label: "P value (Fisher's exact test)", value: 0.0386, p: true },
    { label: "Odds ratio (conditional estimate)", value: 2.35 },
    { label: "Odds ratio 95% CI lower", value: 1.05 },
    { label: "Odds ratio 95% CI upper", value: 5.604 },
    { label: "Chi-square (for reference)", value: 4.2 },
    { label: "df", value: 1 },
  ],
});
eq(
  "fisher 2x2 sentence (odds ratio + CI, exact P)",
  methodsSentence("chi-square", undefined, chiFisher),
  "A Fisher's exact test examined the 2 × 2 contingency table: the odds ratio was 2.35 (95% CI [1.05, 5.60]), p = .039.",
);
eq(
  "fisher without odds ratio offers no sentence (never invents one)",
  methodsSentence("chi-square", undefined, perturbed(chiFisher, "Odds ratio (conditional estimate)", null as unknown as number)),
  undefined,
);
perturbedSentence("chi-square RxC", "chi-square", undefined, chiRxC, "Chi-square", 20.31, "χ²(6) = 20.31");
perturbedSentence("fisher", "chi-square", undefined, chiFisher, "Odds ratio (conditional estimate)", 3.41, "odds ratio was 3.41");

// ── shapiro-wilk (Normality tests) ──────────────────────────────────────
const norm = res({
  testType: "shapiro-wilk",
  subtitle: "Shapiro–Wilk test",
  groups: [grp("Ctrl", 1, 15), grp("Treated", 2, 15)],
  stats: [
    { label: "Ctrl — W", value: 0.971 },
    { label: "Ctrl — P value", value: 0.3104, p: true },
    { label: "Treated — W", value: 0.884 },
    { label: "Treated — P value", value: 0.0042, p: true },
  ],
});
eq(
  "normality sentence (one clause per group)",
  methodsSentence("shapiro-wilk", undefined, norm),
  "A Shapiro–Wilk test evaluated Ctrl: W = 0.97, p = .310. A Shapiro–Wilk test evaluated Treated: W = 0.88, p = .004.",
);
const normLog = res({
  testType: "shapiro-wilk",
  subtitle: "Shapiro–Wilk test",
  groups: [grp("Ctrl", 1, 15)],
  stats: [
    { label: "Ctrl — W", value: 0.912 },
    { label: "Ctrl — P value", value: 0.0412, p: true },
    { label: "Ctrl — log W", value: 0.992 },
    { label: "Ctrl — log P value", value: 0.6123, p: true },
  ],
});
eq(
  "normality lognormal sentence (raw + logarithms)",
  methodsSentence("shapiro-wilk", { lognormal: true } as never, normLog),
  "A Shapiro–Wilk test evaluated Ctrl: W = 0.91, p = .041. A Shapiro–Wilk test on the logarithms evaluated Ctrl: W = 0.99, p = .612.",
);
eq(
  "normality missing P offers no sentence",
  methodsSentence("shapiro-wilk", undefined, perturbed(norm, "Ctrl — P value", null as unknown as number)),
  undefined,
);
perturbedSentence("normality", "shapiro-wilk", undefined, norm, "Ctrl — W", 0.823, "W = 0.82");

// ── kolmogorov-smirnov (two-sample) ─────────────────────────────────────
const ks2 = res({
  testType: "kolmogorov-smirnov",
  subtitle: "Kolmogorov-Smirnov test (two-sample)",
  groups: [grp("A", 1, 12), grp("B", 2, 12)],
  stats: [
    { label: "KS distance D", value: 0.42 },
    { label: "P value", value: 0.0312, p: true },
    { label: "N (group 1)", value: 12 },
    { label: "N (group 2)", value: 12 },
  ],
});
eq(
  "two-sample KS sentence (D, both groups)",
  methodsSentence("kolmogorov-smirnov", undefined, ks2),
  "A Kolmogorov-Smirnov test (two-sample) compared A and B: D = 0.42, p = .031.",
);
perturbedSentence("two-sample KS", "kolmogorov-smirnov", undefined, ks2, "KS distance D", 0.57, "D = 0.57");

// ── one-sample-ks ───────────────────────────────────────────────────────
const ks1 = res({
  testType: "one-sample-ks",
  subtitle: "One-sample Kolmogorov–Smirnov test (vs. normal distribution)",
  groups: [grp("Ctrl", 1, 15)],
  stats: [
    { label: "Ctrl — KS distance D", value: 0.184 },
    { label: "Ctrl — P value", value: 0.2104, p: true },
    { label: "Ctrl — N", value: 15 },
  ],
});
eq(
  "one-sample KS sentence (subtitle carries the distribution, D per group)",
  methodsSentence("one-sample-ks", { tails: "two-sided" } as never, ks1),
  "A one-sample Kolmogorov–Smirnov test (vs. normal distribution) evaluated Ctrl: D = 0.18, p = .210.",
);
perturbedSentence("one-sample KS", "one-sample-ks", { tails: "two-sided" } as never, ks1, "Ctrl — KS distance D", 0.31, "D = 0.31");

// ── Coverage list ───────────────────────────────────────────────────────
check(
  "COPY_METHODS_TYPES carries the six new types beside the nine seq-942 ones",
  ["rm-anova", "friedman", "chi-square", "shapiro-wilk", "kolmogorov-smirnov", "one-sample-ks"].every((t) =>
    (COPY_METHODS_TYPES as string[]).includes(t),
  ) && COPY_METHODS_TYPES.length === 15,
  COPY_METHODS_TYPES.join(","),
);

// ── Journal PDF metadata at preset size ─────────────────────────────────
// Control (pass on base): the MediaBox at the Nature single-column draw
// size. New pin: the Info dict also names the Producer, read back from
// the produced bytes at that same journal size (174 mm Cell full page).
{
  const nature = journalPresetById("nature")!;
  const drawn = journalDrawSize(nature, "single", { width: 960, height: 720 });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${drawn.width}" height="${drawn.height}" viewBox="0 0 ${drawn.width} ${drawn.height}"><rect x="0" y="0" width="10" height="10" fill="#000000"/></svg>`;
  const pdfText = new TextDecoder("latin1").decode(svgToPdf(svg));
  const box = pdfText.match(/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/);
  check(
    "control: pdf MediaBox is the Nature single size in points (336x252 px -> 252x189 pt)",
    !!box && Number(box[1]) === 252 && Number(box[2]) === 189,
    box ? box[0] : "no MediaBox",
  );
  check(
    "pdf Info names the Producer (journal submission metadata)",
    /\/Producer \(Titer [^)]+\)/.test(pdfText),
    pdfText.match(/<< \/Creator[^>]*>>/)?.[0] ?? "no Info dict",
  );
  check("pdf Info keeps the Creator entry beside Producer", /\/Creator \(Titer /.test(pdfText));
  void apaNum;
}

console.log(`\nplane31/copy-methods: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
