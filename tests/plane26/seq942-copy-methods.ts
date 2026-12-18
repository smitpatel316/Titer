/// <reference types="node" />
// Seq 942 (plane26 lane C) pins: Copy-Methods sentences and journal export
// presets, on base origin/main 80a16779 (2.7.4), re-fetched at lane start.
// FAIL on base (the modules do not exist there), PASS on head. Every
// expected string below is hand-derived from the APA formatters and the
// fixture result's own rows (statistic, df, P, effect and CI read from
// labels the runners actually emit), then locked as an exact snapshot.
//
// Fixtures are real-shaped result objects built in this file (no copied
// fixture files): group descriptives and stat rows mirror
// compare-two-groups / one-sample-t / anova / kruskal-wallis /
// correlation / linear-regression runner output.
//
// Clean controls (pass on base and head by design — pinned here so the
// lane cannot silently change them): exportFinalWidthIn("graph") is
// undefined, "3.25" is 3.25, and a 2.54 cm custom width is 1 in.
//
// Standalone: `node --import tsx tests/plane26/seq942-copy-methods.ts`.
import { apaDf, apaNum, apaP, apaStripZero, methodsSentence } from "../../src/lib/copy-methods";
import {
  JOURNAL_PRESETS,
  journalDrawSize,
  journalEffectiveLabelPt,
  journalFinalWidthIn,
  journalLabelFits,
  journalLabelPx,
  journalPresetById,
  journalSizeOptions,
  journalWidthMm,
  parseJournalSizeValue,
} from "../../src/lib/journal-presets";
import { EXPORT_SIZE_PRESETS, drawSizeAtWidth, exportFinalWidthIn } from "../../src/views/graphs/graph-export";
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
function near(name: string, got: number, want: number, eps = 1e-9): void {
  check(name, Math.abs(got - want) < eps, `got ${got} want ${want}`);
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
  ({ testType: "compare-two-groups", stats: [], groups: [], notes: "", ...o }) as AnalysisResult;

// ── APA formatters ─────────────────────────────────────────────────────
eq("apaP below .001", apaP(0.0004), "p < .001");
eq("apaP zero", apaP(0), "p < .001");
eq("apaP three decimals", apaP(0.0463), "p = .046");
eq("apaP half", apaP(0.5), "p = .500");
eq("apaP missing", apaP(null), "p = —");
eq("apaDf integer", apaDf(28), "28");
eq("apaDf Welch fractional", apaDf(17.537), "17.54");
eq("apaNum negative zero rounds to zero", apaNum(-0.001), "0.00");
eq("apaNum keeps leading zero", apaNum(0.42), "0.42");
eq("apaStripZero drops it", apaStripZero(0.42), ".42");
eq("apaStripZero negative", apaStripZero(-0.42), "-.42");

// ── Copy-Methods sentences (exact snapshots) ───────────────────────────
{
  const welch = res({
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
  const before = JSON.stringify(welch);
  eq(
    "welch t sentence (test, t, Welch df, p, difference + CI, d + CI, checks)",
    methodsSentence(
      "compare-two-groups",
      { paired: false, gaussian: true, equalVariance: false, ratio: false, tails: "two-sided" },
      welch,
    ),
    "A Welch's t test compared Ctrl and Treated (Ctrl: M = 10.25; Treated: M = 12.75): t(17.54) = 2.14, p = .046. " +
      "The mean difference was 2.50 (95% CI [0.04, 4.96]). Cohen's d was 0.78 (95% CI [0.03, 1.52]). " +
      "Assumption checks: Normality of residuals (Shapiro-Wilk): consistent with a normal distribution (P = 0.31).",
  );
  eq("methodsSentence never mutates the result", JSON.stringify(welch), before);
}
eq(
  "mann-whitney sentence (U, Hodges-Lehmann + CI, probability of superiority)",
  methodsSentence(
    "compare-two-groups",
    { paired: false, gaussian: false, equalVariance: true, ratio: false, tails: "two-sided" },
    res({
      subtitle: "Mann-Whitney test",
      groups: [grp("Ctrl", 10.25, 15), grp("Treated", 12.75, 15)],
      stats: [
        { label: "Test statistic", value: 42 },
        { label: "P value", value: 0.0412, p: true },
        { label: "Hodges-Lehmann difference", value: 1.5 },
        { label: "Hodges-Lehmann difference 95% CI lower", value: 0.1 },
        { label: "Hodges-Lehmann difference 95% CI upper", value: 2.9 },
        { label: "Probability of superiority (AUC)", value: 0.778 },
        { label: "Probability of superiority 95% CI lower", value: 0.55 },
        { label: "Probability of superiority 95% CI upper", value: 0.95 },
      ],
    }),
  ),
  "A Mann-Whitney test compared Ctrl and Treated (U = 42.00, p = .041). " +
    "The Hodges–Lehmann estimate was 1.50 (95% CI [0.10, 2.90]). The probability of superiority was .78 (95% CI [0.55, 0.95]).",
);
eq(
  "paired t sentence (pairs count, mean of differences)",
  methodsSentence(
    "compare-two-groups",
    { paired: true, gaussian: true, equalVariance: true, ratio: false, tails: "two-sided" },
    res({
      subtitle: "Paired t test",
      analyzed: {
        sets: [
          { name: "Before", n: 12 },
          { name: "After", n: 12 },
        ],
        how: "paired",
        left: [],
      },
      groups: [grp("Before", 20, 12), grp("After", 21.25, 12)],
      stats: [
        { label: "t", value: -3.42 },
        { label: "df", value: 11 },
        { label: "P value", value: 0.0061, p: true },
        { label: "Mean of differences", value: -1.25 },
        { label: "95% CI lower", value: -2.09 },
        { label: "95% CI upper", value: -0.41 },
        { label: "Cohen's d", value: -0.99 },
        { label: "Cohen's d 95% CI lower", value: -1.68 },
        { label: "Cohen's d 95% CI upper", value: -0.28 },
      ],
    }),
  ),
  "A paired t test compared Before and After across 12 pairs (Before: M = 20.00; After: M = 21.25): t(11) = -3.42, p = .006. " +
    "The mean of the paired differences was -1.25 (95% CI [-2.09, -0.41]). Cohen's d was -0.99 (95% CI [-1.68, -0.28]).",
);
eq(
  "one-way anova sentence (F, both df, eta squared)",
  methodsSentence(
    "anova",
    undefined,
    res({
      testType: "anova",
      subtitle: "One-way ANOVA",
      groups: [grp("A", 1, 10), grp("B", 2, 10), grp("C", 3, 10)],
      stats: [
        { label: "F", value: 4.21 },
        { label: "DFn", value: 2 },
        { label: "DFd", value: 27 },
        { label: "P value", value: 0.0234, p: true },
        { label: "R squared (eta squared)", value: 0.2381 },
      ],
    }),
  ),
  "A one-way ANOVA compared the means of A, B and C: F(2, 27) = 4.21, p = .023. Eta squared was .24.",
);
eq(
  "kruskal-wallis sentence (H, df, epsilon squared)",
  methodsSentence(
    "kruskal-wallis",
    undefined,
    res({
      testType: "kruskal-wallis",
      groups: [grp("A", 1, 10), grp("B", 2, 10), grp("C", 3, 10)],
      stats: [
        { label: "Kruskal-Wallis H", value: 8.53 },
        { label: "df", value: 2 },
        { label: "P value", value: 0.014, p: true },
        { label: "Epsilon squared", value: 0.31 },
      ],
    }),
  ),
  "A Kruskal-Wallis test compared A, B and C: H(2) = 8.53, p = .014. Epsilon squared was .31.",
);
eq(
  "pearson correlation sentence (r without leading zero, CI, R²)",
  methodsSentence(
    "correlation",
    undefined,
    res({
      testType: "correlation",
      subtitle: "Pearson correlation",
      groups: [grp("Dose", 5, 20), grp("Response", 7, 20)],
      stats: [
        { label: "Pearson r", value: 0.42 },
        { label: "95% CI lower", value: 0.18 },
        { label: "95% CI upper", value: 0.62 },
        { label: "R squared", value: 0.1764 },
        { label: "P value", value: 0.0032, p: true },
      ],
    }),
  ),
  "A Pearson correlation examined Dose and Response: r = .42, 95% CI [0.18, 0.62], p = .003. R² was .18.",
);
eq(
  "x-vs-every-y correlation sentence (one clause per pair)",
  methodsSentence(
    "correlation",
    undefined,
    res({
      testType: "correlation",
      subtitle: "Pearson correlation",
      analyzed: { sets: [{ name: "Dose", n: 10 }], how: "vs", left: [] },
      groups: [grp("Dose", 5, 10), grp("Response", 7, 10), grp("Weight", 2, 10)],
      stats: [],
      correlations: [
        { variable: "Response", r: 0.42, p: 0.0032, low: 0.18, high: 0.62 },
        { variable: "Weight", r: -0.35, p: 0.29, low: -0.79, high: 0.34 },
      ],
    }),
  ),
  "A Pearson correlation examined Dose against each other variable: Response: r = .42, 95% CI [0.18, 0.62], p = .003; Weight: r = -.35, 95% CI [-0.79, 0.34], p = .290.",
);
eq(
  "linear regression sentence (slope + CI, p < .001, R²)",
  methodsSentence(
    "linear-regression",
    undefined,
    res({
      testType: "linear-regression",
      groups: [grp("Dose", 5, 20), grp("Response", 7, 20)],
      stats: [
        { label: "Slope", value: 2.927 },
        { label: "Slope 95% CI lower", value: 1.84 },
        { label: "Slope 95% CI upper", value: 4.01 },
        { label: "R squared", value: 0.8123 },
        { label: "P value (slope ≠ 0)", value: 0.0004, p: true },
      ],
    }),
  ),
  "An ordinary least-squares linear regression predicted Response from Dose: the slope was 2.93 (95% CI [1.84, 4.01]), p < .001. R² was .81.",
);
eq(
  "one-sample t sentence (hypothetical value, difference + CI)",
  methodsSentence(
    "one-sample-t",
    { hypotheticalValue: 10, gaussian: true, tails: "two-sided" },
    res({
      testType: "one-sample-t",
      groups: [grp("Ctrl", 11.42, 15)],
      stats: [
        { label: "Ctrl — t", value: 2.31 },
        { label: "Ctrl — df", value: 14 },
        { label: "Ctrl — P value", value: 0.0368, p: true },
        { label: "Ctrl — Mean vs. hypothetical", value: 1.42 },
        { label: "Ctrl — 95% CI lower", value: 0.11 },
        { label: "Ctrl — 95% CI upper", value: 2.73 },
      ],
    }),
  ),
  "A one-sample t test evaluated Ctrl against 10: t(14) = 2.31, p = .037. The mean difference was 1.42 (95% CI [0.11, 2.73]).",
);
eq(
  "unsupported type offers no sentence",
  methodsSentence("descriptive-statistics", undefined, res({ testType: "descriptive-statistics" })),
  undefined,
);
eq(
  "missing P offers no sentence (never invents one)",
  methodsSentence(
    "compare-two-groups",
    undefined,
    res({
      subtitle: "Welch's t test",
      groups: [grp("A", 1, 5), grp("B", 2, 5)],
      stats: [
        { label: "t", value: 2 },
        { label: "df", value: 8 },
        { label: "P value", value: null },
      ],
    }),
  ),
  undefined,
);
eq(
  "correlation matrix offers no single sentence",
  methodsSentence(
    "correlation",
    undefined,
    res({
      testType: "correlation",
      groups: [grp("A", 1, 5)],
      matrix: {
        variables: ["A", "B"],
        r: [
          [1, 0.5],
          [0.5, 1],
        ],
        p: [
          [1, 0.1],
          [0.1, 1],
        ],
      },
    }),
  ),
  undefined,
);

// ── Journal presets ────────────────────────────────────────────────────
const nature = journalPresetById("nature")!;
eq("preset order", JOURNAL_PRESETS.map((p) => p.id).join(","), "nature,science,cell,pnas,plos");
eq("nature single 89 mm, full 183 mm", `${nature.singleColumnMm}/${nature.fullWidthMm}`, "89/183");
eq(
  "nature labels 5–7 pt at 300 DPI",
  `${nature.tickLabelPt}-${nature.axisLabelPt}/${nature.recommendedDpi}`,
  "5-7/300",
);
eq("science single 57 mm", String(journalPresetById("science")!.singleColumnMm), "57");
eq(
  "cell single/full 85/174 mm",
  `${journalPresetById("cell")!.singleColumnMm}/${journalPresetById("cell")!.fullWidthMm}`,
  "85/174",
);
eq(
  "pnas single/full 87/178 mm",
  `${journalPresetById("pnas")!.singleColumnMm}/${journalPresetById("pnas")!.fullWidthMm}`,
  "87/178",
);
eq("plos full 190.5 mm (range max)", String(journalPresetById("plos")!.fullWidthMm), "190.5");
eq("unknown preset id", journalPresetById("bogus"), undefined);
eq("journalWidthMm full", journalWidthMm(nature, "full"), 183);
near("nature single in inches (89/25.4)", journalFinalWidthIn(nature, "single"), 89 / 25.4);
eq("parse journal value", parseJournalSizeValue("journal-nature-single")?.span, "single");
eq("parse unknown journal span", parseJournalSizeValue("journal-nature-half"), undefined);
eq("parse unknown journal id", parseJournalSizeValue("journal-bogus-single"), undefined);
eq("parse ordinary size is not journal", parseJournalSizeValue("3.25"), undefined);

// Clean controls: pre-existing size resolution unchanged (pass on base too).
eq("control: graph's own size", exportFinalWidthIn("graph", undefined, "in"), undefined);
eq("control: 3.25 in preset", exportFinalWidthIn("3.25", undefined, "in"), 3.25);
eq("control: 2.54 cm custom is 1 in", exportFinalWidthIn("custom", 2.54, "cm"), 1);
near(
  "journal cell full resolves through the picker (174/25.4)",
  exportFinalWidthIn("journal-cell-full", undefined, "in")!,
  174 / 25.4,
);
check(
  "picker carries every journal width plus the old presets (the pinned EXPORT_SIZE_PRESETS list itself is unchanged)",
  EXPORT_SIZE_PRESETS.length === 5 &&
    EXPORT_SIZE_PRESETS.map((s) => s.value).join(",") === "graph,3.25,5,7,custom" &&
    [...EXPORT_SIZE_PRESETS, ...journalSizeOptions()].length === 15 &&
    [...EXPORT_SIZE_PRESETS, ...journalSizeOptions()].some((s) => s.value === "journal-nature-single") &&
    [...EXPORT_SIZE_PRESETS, ...journalSizeOptions()].some((s) => s.value === "journal-plos-full"),
  [...EXPORT_SIZE_PRESETS, ...journalSizeOptions()].map((s) => s.value).join(","),
);
{
  const own = { width: 960, height: 720 };
  const drawn = journalDrawSize(nature, "single", own);
  eq("nature single draw size at 96 DPI", `${drawn.width}x${drawn.height}`, "336x252");
  eq(
    "journal draw size agrees with drawSizeAtWidth",
    JSON.stringify(drawn),
    JSON.stringify(drawSizeAtWidth(own, 89 / 25.4)),
  );
  // Export dimensions in the file itself: an SVG drawn at the journal
  // size declares it, and the vector PDF's MediaBox is the same size in
  // points (px × 72/96) — both read back from the produced bytes.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${drawn.width}" height="${drawn.height}" viewBox="0 0 ${drawn.width} ${drawn.height}"><rect x="0" y="0" width="10" height="10" fill="#000000"/></svg>`;
  check(
    "svg declares the journal pixel size",
    svg.includes(`width="${drawn.width}"`) && svg.includes(`height="${drawn.height}"`),
  );
  const pdfText = new TextDecoder("latin1").decode(svgToPdf(svg));
  const box = pdfText.match(/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/);
  check(
    "pdf MediaBox is the journal size in points (252 x 189 pt)",
    !!box && Number(box[1]) === 252 && Number(box[2]) === 189,
    box ? box[0] : "no MediaBox",
  );
}
near("7 pt at 96 DPI in px", journalLabelPx(7, 96), (7 * 96) / 72, 1e-12);
near("7 pt at 300 DPI in px", journalLabelPx(7, 300), (7 * 300) / 72, 1e-12);
near(
  "12px label on a 960px graph printed at 89 mm",
  journalEffectiveLabelPt(12, 960, 89 / 25.4),
  (12 * (89 / 25.4) * 72) / 960,
  1e-12,
);
eq("label too small at nature single from a wide graph", journalLabelFits(nature, "single", 12, 960), false);
eq("same label fits when already at final size", journalLabelFits(nature, "single", 12, 336), true);

console.log(`\nplane26/seq942-copy-methods: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
