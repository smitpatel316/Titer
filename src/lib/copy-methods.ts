// Copy Methods (seq 942): a one-click manuscript sentence for the top
// analyses — the test, its statistic and degrees of freedom, the exact P
// value, the effect size with its 95% CI, and the assumption checks the
// result already carries — formatted in APA style (statistics to two
// decimals, `p` to three with no leading zero, `p < .001` below that, a
// correlation's `r` likewise without a leading zero). The concept follows
// the Copy-Methods/narrative-results writing of Variance (GPL-or-later)
// and the APA results-sheet formatting of Dioptra (MIT); this module is
// an original implementation in Titer's own words — no code or text was
// copied from either (see THIRD-PARTY-NOTICES.md). Pure and read-only:
// it reads a finished result's own rows and never changes a number, so
// every statistic is bit-identical to the results sheet. Analyses with
// no faithful one-sentence form (curve fits compared across data sets,
// matrices, transforms) return undefined and offer no button. Plane 31
// adds the remaining top tests whose runners emit a single faithful
// headline: repeated-measures ANOVA (its mixed-effects form keeps a
// different DFd label, so it still offers no sentence), Friedman,
// chi-square/Fisher contingency tests, the normality tests, and the
// two Kolmogorov-Smirnov tests.
import { factorPhrase, threeWayTermPhrase } from "./factor-names";
import { andList } from "./format";
import type { AnalysisParams, AnalysisResult, AnalysisType } from "../stats/types";

type Params = Record<string, unknown> | undefined;

/** A statistic at two decimals, APA-style; "—" when missing, ∞ when open. */
export function apaNum(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "—";
  if (!Number.isFinite(value)) return value > 0 ? "∞" : "−∞";
  const fixed = value.toFixed(2);
  return fixed === "-0.00" ? "0.00" : fixed;
}

/** `apaNum` without a leading zero: APA drops it for correlations,
 *  proportions and P values (`.42`, not `0.42`). */
export function apaStripZero(value: number | null | undefined): string {
  const s = apaNum(value);
  return s.startsWith("0.") ? s.slice(1) : s.startsWith("-0.") ? `-${s.slice(2)}` : s;
}

/** An exact P value APA-style: `p < .001` below .001 (never `p = .000`),
 *  else three decimals with no leading zero. */
export function apaP(p: number | null | undefined): string {
  if (p == null || Number.isNaN(p)) return "p = —";
  if (!Number.isFinite(p) || p < 0 || p > 1) return "p = —";
  if (p < 0.001) return "p < .001";
  if (p > 0.999) return "p > .999";
  const fixed = p.toFixed(3);
  return `p = ${fixed.startsWith("0.") ? fixed.slice(1) : fixed}`;
}

/** Degrees of freedom APA-style: whole numbers plain (28), Welch's
 *  fractional df to two decimals (17.54). */
export function apaDf(df: number | null | undefined): string {
  if (df == null || Number.isNaN(df)) return "—";
  if (!Number.isFinite(df)) return df > 0 ? "∞" : "−∞";
  return Math.abs(df - Math.round(df)) < 1e-6 ? String(Math.round(df)) : apaNum(df);
}

/** A 95% CI in brackets, both ends at two decimals: `[0.10, 1.52]`. */
export function apaCi(lo: number | null | undefined, hi: number | null | undefined): string {
  return `[${apaNum(lo)}, ${apaNum(hi)}]`;
}

const finite = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

/** "A name", "An …" by the first letter, for the test-name phrase. A
 *  subtitle's leading common adjective ("Paired t test") loses its
 *  capital mid-sentence; proper names (Welch's, Mann-Whitney, Pearson)
 *  keep theirs. */
function article(name: string): string {
  const demoted = /^(Paired|Unpaired|Ratio|Lognormal|One-sample|Chi-square)\b/.test(name)
    ? name[0].toLowerCase() + name.slice(1)
    : name;
  // "one-…" takes "A" (the /w/ sound), not "An".
  return /^[aeiou]/i.test(demoted) && !/^one\b/i.test(demoted) ? `An ${demoted}` : `A ${demoted}`;
}

/** Group names as a list ("A, B and C"). */
function nameList(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** The assumption checks a result carries, as the closing sentences of
 *  the methods text — omitted entirely when the result has none (a
 *  stored result from before checks, or a fixture), never invented. */
function checksText(result: AnalysisResult): string {
  const checks = (result.checks ?? []).map((c) => c.text.trim()).filter(Boolean);
  return checks.length ? ` Assumption checks: ${checks.join(" ")}` : "";
}

/** The one-tailed note, when the run was one-tailed. */
function tailNote(p: Params): string {
  return p?.tails && p.tails !== "two-sided" ? " (one-tailed)" : "";
}

function compareTwoGroups(p: Params, result: AnalysisResult): string | undefined {
  const stat = (label: string) => result.stats.find((s) => s.label === label)?.value;
  const [A, B] = result.groups.map((g) => g.name);
  if (!A || !B) return undefined;
  const pv = stat("P value");
  if (!finite(pv)) return undefined;
  const subtitle = result.subtitle;
  // Non-parametric branch: Mann-Whitney U (R's W) or Wilcoxon signed-rank.
  const w = stat("Test statistic");
  if (w != null || p?.gaussian === false) {
    if (!finite(w)) return undefined;
    const paired = p?.paired === true || (subtitle?.includes("matched-pairs") ?? false);
    const testName = subtitle ?? (paired ? "Wilcoxon matched-pairs signed rank test" : "Mann-Whitney test");
    const hl = stat("Hodges-Lehmann difference");
    const [lo, hi] = [stat("Hodges-Lehmann difference 95% CI lower"), stat("Hodges-Lehmann difference 95% CI upper")];
    const statName = paired ? "W" : "U";
    let text = `${article(testName)} compared ${A} and ${B} (${statName} = ${apaNum(w)}, ${apaP(pv)}${tailNote(p)}).`;
    if (finite(hl)) {
      text += ` The Hodges–Lehmann estimate was ${apaNum(hl)}${finite(lo) || finite(hi) ? ` (95% CI ${apaCi(lo, hi)})` : ""}.`;
    }
    const auc = stat("Probability of superiority (AUC)");
    if (!paired && finite(auc)) {
      const [alo, ahi] = [
        stat("Probability of superiority 95% CI lower"),
        stat("Probability of superiority 95% CI upper"),
      ];
      text += ` The probability of superiority was ${apaStripZero(auc)}${finite(alo) || finite(ahi) ? ` (95% CI ${apaCi(alo, ahi)})` : ""}.`;
    }
    return text;
  }
  const [t, df] = [stat("t"), stat("df")];
  if (!finite(t) || !finite(df)) return undefined;
  const testName = subtitle ?? "t test";
  const ratio = p?.paired === true ? p?.ratio === true : p?.lognormal === true;
  const effectLabel =
    stat("Geometric mean ratio") != null || stat("Ratio of geometric means") != null
      ? p?.paired
        ? "Geometric mean ratio"
        : "Ratio of geometric means"
      : undefined;
  const meanA = result.groups[0]?.mean;
  const meanB = result.groups[1]?.mean;
  const means = finite(meanA) && finite(meanB) ? ` (${A}: M = ${apaNum(meanA)}; ${B}: M = ${apaNum(meanB)})` : "";
  const pairs = p?.paired === true ? (result.analyzed?.sets[0]?.n ?? result.groups[0]?.n) : undefined;
  const across = pairs != null ? ` across ${pairs} pairs` : "";
  let text = `${article(testName)} compared ${A} and ${B}${across}${means}: t(${apaDf(df)}) = ${apaNum(t)}, ${apaP(pv)}${tailNote(p)}.`;
  if (ratio && effectLabel) {
    const eff = stat(effectLabel);
    if (finite(eff)) {
      text += ` The ${effectLabel.toLowerCase()} was ${apaNum(eff)} (95% CI ${apaCi(stat("95% CI lower"), stat("95% CI upper"))}).`;
    }
  } else {
    const diffLabel = stat("Mean of differences") != null ? "Mean of differences" : "Mean difference";
    const diff = stat(diffLabel);
    if (finite(diff)) {
      text += ` The ${diffLabel === "Mean of differences" ? "mean of the paired differences" : "mean difference"} was ${apaNum(diff)} (95% CI ${apaCi(stat("95% CI lower"), stat("95% CI upper"))}).`;
    }
    const d = stat("Cohen's d");
    if (finite(d)) {
      const dLo = stat("Cohen's d 95% CI lower");
      const dHi = stat("Cohen's d 95% CI upper");
      text += ` Cohen's d was ${apaNum(d)}${finite(dLo) && finite(dHi) ? ` (95% CI ${apaCi(dLo, dHi)})` : ""}.`;
    }
  }
  return text;
}

function oneSampleT(p: Params, result: AnalysisResult): string | undefined {
  const stat = (label: string) => result.stats.find((s) => s.label === label)?.value;
  const hyp = typeof p?.hypotheticalValue === "number" ? p.hypotheticalValue : 0;
  const hypText = Number.isInteger(hyp) ? String(hyp) : apaNum(hyp);
  const sentences: string[] = [];
  for (const g of result.groups) {
    const pv = stat(`${g.name} — P value`);
    if (!finite(pv)) return undefined;
    if (p?.gaussian === false) {
      const v = stat(`${g.name} — Test statistic (V)`);
      if (!finite(v)) return undefined;
      sentences.push(
        `A one-sample Wilcoxon signed-rank test evaluated ${g.name} against ${hypText}: V = ${apaNum(v)}, ${apaP(pv)}${tailNote(p)}.`,
      );
      continue;
    }
    const [t, df] = [stat(`${g.name} — t`), stat(`${g.name} — df`)];
    if (!finite(t) || !finite(df)) return undefined;
    if (p?.lognormal === true) {
      sentences.push(
        `A one-sample t test on the logarithms evaluated ${g.name} against ${hypText}: t(${apaDf(df)}) = ${apaNum(t)}, ${apaP(pv)}${tailNote(p)}.`,
      );
      continue;
    }
    const md = stat(`${g.name} — Mean vs. hypothetical`);
    const ci = finite(md)
      ? ` The mean difference was ${apaNum(md)} (95% CI ${apaCi(stat(`${g.name} — 95% CI lower`), stat(`${g.name} — 95% CI upper`))}).`
      : "";
    sentences.push(
      `A one-sample t test evaluated ${g.name} against ${hypText}: t(${apaDf(df)}) = ${apaNum(t)}, ${apaP(pv)}${tailNote(p)}.${ci}`,
    );
  }
  return sentences.length ? sentences.join(" ") : undefined;
}

function anova(p: Params, result: AnalysisResult): string | undefined {
  const stat = (label: string) => result.stats.find((s) => s.label === label)?.value;
  const welch = stat("F (Welch)");
  const f = welch ?? stat("F");
  const [dfn, dfd, pv] = [stat("DFn"), stat("DFd"), stat("P value")];
  if (!finite(f) || !finite(dfn) || !finite(dfd) || !finite(pv)) return undefined;
  const names = nameList(result.groups.map((g) => g.name));
  if (!names) return undefined;
  const subject =
    welch != null
      ? "A Welch's ANOVA"
      : `A one-way ANOVA${p?.lognormal === true ? " on the logarithms" : ""}`;
  let text = `${subject} compared the means of ${names}: F(${apaDf(dfn)}, ${apaDf(dfd)}) = ${apaNum(f)}, ${apaP(pv)}${tailNote(p)}.`;
  const eta2 = stat("R squared (eta squared)");
  if (finite(eta2)) text += ` Eta squared was ${apaStripZero(eta2)}.`;
  return text;
}

function kruskalWallis(p: Params, result: AnalysisResult): string | undefined {
  const stat = (label: string) => result.stats.find((s) => s.label === label)?.value;
  const [h, df, pv] = [stat("Kruskal-Wallis H"), stat("df"), stat("P value")];
  if (!finite(h) || !finite(df) || !finite(pv)) return undefined;
  const names = nameList(result.groups.map((g) => g.name));
  if (!names) return undefined;
  let text = `A Kruskal-Wallis test compared ${names}: H(${apaDf(df)}) = ${apaNum(h)}, ${apaP(pv)}${tailNote(p)}.`;
  const eps = stat("Epsilon squared");
  if (finite(eps)) text += ` Epsilon squared was ${apaStripZero(eps)}.`;
  return text;
}

function correlation(p: Params, result: AnalysisResult): string | undefined {
  const stat = (label: string) => result.stats.find((s) => s.label === label)?.value;
  // X against every Y: one clause per computed pair, in result order.
  if (result.correlations) {
    const rows = result.correlations.filter((c) => finite(c.r) && finite(c.p));
    if (!rows.length) return undefined;
    const method = result.subtitle ?? "Correlation";
    const xName = result.analyzed?.sets[0]?.name ?? result.groups[0]?.name ?? "X";
    const symbol = method.includes("Kendall") ? "tau" : "r";
    const clauses = rows.map((c) => {
      const ci = finite(c.low) && finite(c.high) ? `, 95% CI ${apaCi(c.low, c.high)}` : "";
      return `${c.variable}: ${symbol} = ${apaStripZero(c.r)}${ci}, ${apaP(c.p)}`;
    });
    return `${article(method)} examined ${xName} against each other variable: ${clauses.join("; ")}${tailNote(p)}.`;
  }
  if (result.matrix) return undefined;
  const rLabel = ["Pearson r", "Spearman r", "Kendall's tau"].find((l) => stat(l) != null);
  const r = rLabel ? stat(rLabel) : undefined;
  const pv = stat("P value");
  if (!rLabel || !finite(r) || !finite(pv)) return undefined;
  const [A, B] = result.groups.map((g) => g.name);
  if (!A || !B) return undefined;
  const method =
    result.subtitle ??
    (rLabel === "Kendall's tau" ? "Kendall's tau correlation" : `${rLabel.replace(/ r$/, "")} correlation`);
  const symbol = rLabel === "Kendall's tau" ? "tau" : "r";
  const ci = symbol === "r" ? `, 95% CI ${apaCi(stat("95% CI lower"), stat("95% CI upper"))}` : "";
  let text = `${article(method)} examined ${A} and ${B}: ${symbol} = ${apaStripZero(r)}${ci}, ${apaP(pv)}${tailNote(p)}.`;
  const r2 = stat("R squared");
  if (symbol === "r" && finite(r2)) text += ` R² was ${apaStripZero(r2)}.`;
  return text;
}

function linearRegression(p: Params, result: AnalysisResult): string | undefined {
  if (result.fit) return undefined;
  const stat = (label: string) => result.stats.find((s) => s.label === label)?.value;
  const [slope, pv] = [stat("Slope"), stat("P value (slope ≠ 0)")];
  if (!finite(slope) || !finite(pv)) return undefined;
  const [X, Y] = [
    result.groups[0]?.name ?? result.analyzed?.sets[0]?.name ?? "X",
    result.groups[1]?.name ?? result.analyzed?.sets[1]?.name ?? "Y",
  ];
  let text =
    `An ordinary least-squares linear regression predicted ${Y} from ${X}: ` +
    `the slope was ${apaNum(slope)} (95% CI ${apaCi(stat("Slope 95% CI lower"), stat("Slope 95% CI upper"))}), ${apaP(pv)}.`;
  const r2 = stat("R squared");
  if (finite(r2)) text += ` R² was ${apaStripZero(r2)}.`;
  void p;
  return text;
}

const statOf = (result: AnalysisResult, label: string) =>
  result.stats.find((s) => s.label === label);

/** One effect's clause body for the grouped ANOVAs: `F(1, 12) = 4.20, p = .052`
 *  (or `H(1) = …` for the rank-based two-way test, which carries no dfd). */
function effectClause(
  result: AnalysisResult,
  effect: string,
  statLabel: string,
  dfd: number | null,
): string | undefined {
  const [f, dfn, pv] = [statOf(result, `${effect} ${statLabel}`)?.value, statOf(result, `${effect} DFn`)?.value, statOf(result, `${effect} P value`)?.value];
  if (!finite(f) || !finite(dfn) || !finite(pv)) return undefined;
  return dfd === null
    ? `${statLabel}(${apaDf(dfn)}) = ${apaNum(f)}, ${apaP(pv)}`
    : `${statLabel}(${apaDf(dfn)}, ${apaDf(dfd)}) = ${apaNum(f)}, ${apaP(pv)}`;
}

function twoWayAnova(p: Params, result: AnalysisResult): string | undefined {
  void p;
  const subtitle = result.subtitle ?? "";
  const srh = subtitle.includes("Scheirer-Ray-Hare") || statOf(result, "Group H") !== undefined;
  const statLabel = srh ? "H" : "F";
  const gPhrase = factorPhrase("the column groups", result.groups.map((g) => g.name));
  const names: [string, string][] = [
    ["Group", "the effect of the column groups"],
    ["Row", "the effect of the rows"],
  ];
  if (statOf(result, "Interaction F") !== undefined || statOf(result, "Interaction H") !== undefined)
    names.push(["Interaction", "the interaction"]);
  const clauses: string[] = [];
  for (const [effect, label] of names) {
    const dfd = srh
      ? null
      : (statOf(result, `${effect} DFd`)?.value ?? statOf(result, "DFd (residual)")?.value ?? null);
    if (dfd !== null && !finite(dfd)) return undefined;
    if (!srh && dfd === null) return undefined;
    const clause = effectClause(result, effect, statLabel, dfd);
    if (!clause) return undefined;
    clauses.push(`${label} was ${clause}`);
  }
  const lead = srh
    ? "A Scheirer-Ray-Hare test"
    : subtitle.includes("Repeated-measures")
      ? "A repeated-measures two-way ANOVA"
      : "A two-way ANOVA";
  return `${lead} examined ${gPhrase} and the rows: ${clauses.join("; ")}.`;
}

function threeWayAnova(p: Params, result: AnalysisResult): string | undefined {
  void p;
  const dfd = statOf(result, "DFd (residual)")?.value;
  if (!finite(dfd)) return undefined;
  // The result carries the column groups (its groups); rows and row groups
  // are not on a finished result, so they keep their structural words.
  const levels = { groups: result.groups.map((g) => g.name), rows: [], rowGroups: [] };
  const clauses: string[] = [];
  for (const term of ["A", "B", "C", "A:B", "A:C", "B:C", "A:B:C"]) {
    const clause = effectClause(result, term, "F", dfd);
    if (!clause) return undefined;
    clauses.push(`${threeWayTermPhrase(term, levels, "structural")}: ${clause}`);
  }
  return `A three-way ANOVA tested every main effect and interaction: ${clauses.join("; ")}.`;
}

function multifactorAnova(p: Params, result: AnalysisResult): string | undefined {
  const dfd = statOf(result, "DFd (residual)")?.value;
  if (!finite(dfd)) return undefined;
  const terms = result.stats
    .filter((s) => s.label.endsWith(" F"))
    .map((s) => s.label.slice(0, -" F".length))
    .filter((t, i, all) => all.indexOf(t) === i);
  if (!terms.length) return undefined;
  const clauses: string[] = [];
  for (const term of terms) {
    const clause = effectClause(result, term, "F", dfd);
    if (!clause) return undefined;
    clauses.push(`${term}: ${clause}`);
  }
  const factors = (p?.factors as string[] | undefined)?.length
    ? (p!.factors as string[])
    : terms.filter((t) => !t.includes(":"));
  const response = (p?.response as string | undefined) ?? result.analyzed?.sets[0]?.name;
  const on = response ? ` on “${response}”` : " on the response";
  return `A multifactor ANOVA examined the effects of ${andList(factors.map((f) => `“${f}”`))}${on}: ${clauses.join("; ")}.`;
}

function rmAnova(p: Params, result: AnalysisResult): string | undefined {
  void p;
  const stat = (label: string) => result.stats.find((s) => s.label === label)?.value;
  const [f, dfn, dfd, pv] = [stat("F"), stat("DFn"), stat("DFd"), stat("P value")];
  if (!finite(f) || !finite(dfn) || !finite(dfd) || !finite(pv)) return undefined;
  const names = nameList(result.groups.map((g) => g.name));
  if (!names) return undefined;
  let text = `A repeated-measures one-way ANOVA compared the means of ${names}: F(${apaDf(dfn)}, ${apaDf(dfd)}) = ${apaNum(f)}, ${apaP(pv)}.`;
  const eta2 = stat("R squared (eta squared)");
  if (finite(eta2)) text += ` Eta squared was ${apaStripZero(eta2)}.`;
  const eps = stat("Geisser-Greenhouse epsilon");
  if (finite(eps)) text += ` The Geisser-Greenhouse correction (epsilon = ${apaNum(eps)}) was applied.`;
  return text;
}

function friedman(p: Params, result: AnalysisResult): string | undefined {
  const stat = (label: string) => result.stats.find((s) => s.label === label)?.value;
  const [q, df, pv] = [stat("Friedman statistic (Q)"), stat("df"), stat("P value")];
  if (!finite(q) || !finite(df) || !finite(pv)) return undefined;
  const names = nameList(result.groups.map((g) => g.name));
  if (!names) return undefined;
  let text = `${article(result.subtitle ?? "Friedman test")} compared ${names}: Q(${apaDf(df)}) = ${apaNum(q)}, ${apaP(pv)}${tailNote(p)}.`;
  const w = stat("Kendall's W");
  if (finite(w)) text += ` Kendall's W was ${apaStripZero(w)}.`;
  return text;
}

/** The contingency sentence, in whichever branch the runner took: Fisher's
 *  exact test on a 2 × 2 (odds ratio), Pearson's/Yates' chi-square (Phi on
 *  a 2 × 2, Cramér's V on a larger table, plus the trend test when run).
 *  The branch is read from the row labels the runner emitted, never from
 *  params, so a saved result sentences as it was actually computed. */
function chiSquare(p: Params, result: AnalysisResult): string | undefined {
  void p;
  const stat = (label: string) => result.stats.find((s) => s.label === label)?.value;
  const fisherP = stat("P value (Fisher's exact test)");
  if (finite(fisherP)) {
    const orRow = result.stats.find((s) => s.label.startsWith("Odds ratio ("));
    if (!orRow || !finite(orRow.value)) return undefined;
    const base = orRow.label.replace(/ \(.*\)$/, "");
    const [lo, hi] = [stat(`${base} 95% CI lower`), stat(`${base} 95% CI upper`)];
    const ci = finite(lo) && finite(hi) ? ` (95% CI ${apaCi(lo, hi)})` : "";
    return `${article(result.subtitle ?? "Fisher's exact test")} examined the 2 × 2 contingency table: the odds ratio was ${apaNum(orRow.value)}${ci}, ${apaP(fisherP)}.`;
  }
  const chiRow =
    result.stats.find((s) => s.label === "Chi-square") ?? result.stats.find((s) => s.label === "Chi-square (Yates' correction)");
  const [df, pv] = [stat("df"), stat("P value")];
  if (!chiRow || !finite(chiRow.value) || !finite(df) || !finite(pv)) return undefined;
  const is2x2 = chiRow.label !== "Chi-square" || stat("Phi") != null;
  let text =
    `${article(result.subtitle ?? "Pearson's chi-square test")} examined the ${is2x2 ? "2 × 2 " : ""}contingency table: ` +
    `χ²(${apaDf(df)}) = ${apaNum(chiRow.value)}, ${apaP(pv)}.`;
  const v = stat("Cramér's V");
  if (finite(v)) {
    const [lo, hi] = [stat("Cramér's V 95% CI lower"), stat("Cramér's V 95% CI upper")];
    text += ` Cramér's V was ${apaStripZero(v)}${finite(lo) && finite(hi) ? ` (95% CI ${apaCi(lo, hi)})` : ""}.`;
  } else {
    const phi = stat("Phi");
    if (finite(phi)) {
      const [lo, hi] = [stat("Phi 95% CI lower"), stat("Phi 95% CI upper")];
      text += ` Phi was ${apaStripZero(phi)}${finite(lo) && finite(hi) ? ` (95% CI ${apaCi(lo, hi)})` : ""}.`;
    }
  }
  // The trend test is its own result: it must not vanish when
  // Cramér's V is unavailable (sweep 142).
  const [trend, trendP] = [stat("Chi-square for trend"), stat("P value (test for trend)")];
  if (finite(trend) && finite(trendP))
    text += ` The chi-square test for trend was χ²(1) = ${apaNum(trend)}, ${apaP(trendP)}.`;
  return text;
}

/** The normality tests (Shapiro–Wilk by default): one clause per group,
 *  the statistic symbol read from the group's own row labels (W, K2, A²
 *  or D by the chosen test), plus the logarithms clause when the
 *  lognormal run's rows are present. */
function normality(p: Params, result: AnalysisResult): string | undefined {
  void p;
  // Nth-match lookup (sweep 142): duplicate group names emit
  // duplicate labels in group order; first-match would quote the
  // first group's W/P for every namesake.
  const statNth = (label: string, nth: number) =>
    result.stats.filter((s) => s.label === label)[nth]?.value;
  const testName = result.subtitle ?? "Shapiro–Wilk test";
  const sentences: string[] = [];
  const seen = new Map<string, number>();
  for (const g of result.groups) {
    const nth = seen.get(g.name) ?? 0;
    seen.set(g.name, nth + 1);
    const stat = (label: string) => statNth(label, nth);
    const sym = ["W", "K2", "A²", "D"].find((s) => finite(stat(`${g.name} — ${s}`)));
    const pv = stat(`${g.name} — P value`);
    if (!sym || !finite(pv)) return undefined;
    sentences.push(`${article(testName)} evaluated ${g.name}: ${sym} = ${apaNum(stat(`${g.name} — ${sym}`))}, ${apaP(pv)}.`);
    const logP = stat(`${g.name} — log P value`);
    if (finite(logP)) {
      const logV = stat(`${g.name} — log ${sym}`);
      if (!finite(logV)) return undefined;
      sentences.push(
        `${article(testName)} on the logarithms evaluated ${g.name}: ${sym} = ${apaNum(logV)}, ${apaP(logP)}.`,
      );
    }
  }
  return sentences.length ? sentences.join(" ") : undefined;
}

function kolmogorovSmirnov(p: Params, result: AnalysisResult): string | undefined {
  const stat = (label: string) => result.stats.find((s) => s.label === label)?.value;
  const [d, pv] = [stat("KS distance D"), stat("P value")];
  if (!finite(d) || !finite(pv)) return undefined;
  const [A, B] = result.groups.map((g) => g.name);
  if (!A || !B) return undefined;
  return `${article(result.subtitle ?? "Kolmogorov-Smirnov test (two-sample)")} compared ${A} and ${B}: D = ${apaNum(d)}, ${apaP(pv)}${tailNote(p)}.`;
}

function oneSampleKs(p: Params, result: AnalysisResult): string | undefined {
  const testName = result.subtitle ?? "One-sample Kolmogorov–Smirnov test";
  const sentences: string[] = [];
  const seen = new Map<string, number>();
  for (const g of result.groups) {
    const nth = seen.get(g.name) ?? 0;
    seen.set(g.name, nth + 1);
    // Nth-match, as in normality: duplicate names, duplicate labels.
    const stat = (label: string) => result.stats.filter((s) => s.label === label)[nth]?.value;
    const [d, pv] = [stat(`${g.name} — KS distance D`), stat(`${g.name} — P value`)];
    if (!finite(d) || !finite(pv)) return undefined;
    sentences.push(`${article(testName)} evaluated ${g.name}: D = ${apaNum(d)}, ${apaP(pv)}${tailNote(p)}.`);
  }
  return sentences.length ? sentences.join(" ") : undefined;
}

/** The analysis types with a Copy-Methods sentence (the top analyses). */
export const COPY_METHODS_TYPES: AnalysisType[] = [
  "compare-two-groups",
  "one-sample-t",
  "anova",
  "kruskal-wallis",
  "correlation",
  "linear-regression",
  "two-way-anova",
  "three-way-anova",
  "multifactor-anova",
  "rm-anova",
  "friedman",
  "chi-square",
  "shapiro-wilk",
  "kolmogorov-smirnov",
  "one-sample-ks",
];

/** The manuscript methods text for a finished result — test, statistic,
 *  df, exact P, effect with its CI, then the assumption checks — or
 *  undefined when the analysis has no faithful sentence (an unsupported
 *  type, or a result missing the statistic or P it would quote). Reads
 *  only; the result is never mutated. */
export function methodsSentence(
  type: AnalysisType,
  params: AnalysisParams | undefined,
  result: AnalysisResult,
): string | undefined {
  const p = params as Params;
  let body: string | undefined;
  switch (type) {
    case "compare-two-groups":
      body = compareTwoGroups(p, result);
      break;
    case "one-sample-t":
      body = oneSampleT(p, result);
      break;
    case "anova":
      body = anova(p, result);
      break;
    case "kruskal-wallis":
      body = kruskalWallis(p, result);
      break;
    case "correlation":
      body = correlation(p, result);
      break;
    case "linear-regression":
      body = linearRegression(p, result);
      break;
    case "two-way-anova":
      body = twoWayAnova(p, result);
      break;
    case "three-way-anova":
      body = threeWayAnova(p, result);
      break;
    case "multifactor-anova":
      body = multifactorAnova(p, result);
      break;
    case "rm-anova":
      body = rmAnova(p, result);
      break;
    case "friedman":
      body = friedman(p, result);
      break;
    case "chi-square":
      body = chiSquare(p, result);
      break;
    case "shapiro-wilk":
      body = normality(p, result);
      break;
    case "kolmogorov-smirnov":
      body = kolmogorovSmirnov(p, result);
      break;
    case "one-sample-ks":
      body = oneSampleKs(p, result);
      break;
    default:
      body = undefined;
  }
  return body ? body + checksText(result) : undefined;
}
