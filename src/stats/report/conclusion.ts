// What a result means, in plain words: a sentence or two under its heading, every number
// R's (read from the result). A significant result says what differs and by how much; one
// that isn't never says the groups are the same, only that the data don't show they differ,
// with how large the difference could be when the test gives it (its 95% CI).
import type { Dataset } from "../../lib/dataset";
import { factorPhrase, isNamedLevels, threeWayFactorLevels, threeWayTermPhrase, twoWayFactorLevels } from "../../lib/factor-names";
import { andList, isSignificant, num, pText } from "../../lib/format";
import type { RowGroup } from "../../store/types";
import type { AnalysisParams, AnalysisResult, AnalysisType, Analyzed } from "../types";
import { MODEL_LABEL } from "../xy/nonlinear-fit";

type Params = Record<string, unknown> | undefined;

const q = (name: string) => `“${name}”`;
/** A nonlinear model's plain name ("Sigmoidal, 4PL, …"), the key itself when unknown. */
const modelLabel = (m: unknown) =>
  typeof m === "string" ? ((MODEL_LABEL as Record<string, string>)[m] ?? m) : "the model";
/** “A”, “B” and “C”. */
const list = (names: string[]) => andList(names.map(q));
const percent = (share: number | null | undefined) => (share == null ? "—" : `${num(share * 100)}%`);
const ci = (lo: number | null | undefined, hi: number | null | undefined) => `95% CI ${num(lo)} to ${num(hi)}`;
const higher = (d: number | null | undefined) => ((d ?? 0) > 0 ? "higher" : "lower");
/** Seq 957: the observed direction of an ordered series — the sign of
 *  its least-squares slope against position (nulls skipped, positions
 *  kept), so a trend conclusion names rising/falling instead of
 *  "rises or falls". Undefined with fewer than two points or no slope. */
const trendSign = (values: (number | null | undefined)[]): 1 | -1 | undefined => {
  const pts = values.flatMap((v, i) => (v != null && Number.isFinite(v) ? [[i, v] as const] : []));
  if (pts.length < 2) return undefined;
  const mx = pts.reduce((s, [x]) => s + x, 0) / pts.length;
  const my = pts.reduce((s, [, y]) => s + y, 0) / pts.length;
  const slope = pts.reduce((s, [x, y]) => s + (x - mx) * (y - my), 0);
  return slope > 0 ? 1 : slope < 0 ? -1 : undefined;
};
/** What r means, said once after the correlations. */
const SCALE = " (r runs from −1 to 1; 0 means no link.)";

export function conclusionOf(
  type: AnalysisType,
  params: AnalysisParams | undefined,
  result: AnalysisResult,
  analyzed: Analyzed | undefined,
  table: Dataset,
  // A grouped table's third-factor bands (three-way ANOVA only): the table
  // structure the Dataset reading does not carry, passed by withReport.
  rowGroups?: RowGroup[],
): string | undefined {
  const p = params as Params;
  const stat = (label: string) => result.stats.find((s) => s.label === label)?.value;
  const statStarting = (start: string) => result.stats.find((s) => s.label.startsWith(start));
  // A P value as written, one-tailed when the test was.
  const P = (value: number | null | undefined) =>
    p?.tails && p.tails !== "two-sided" ? `one-tailed ${pText(value)}` : pText(value);
  const sig = (value: number | null | undefined) => isSignificant(value);
  const [A, B] = result.groups.map((g) => g.name);
  const mean = (i: number) => num(result.groups[i]?.mean);
  const comparisons = (result.comparisons ?? []).filter((c) => c.group2);
  const differing = comparisons.filter((c) => sig(c.p));
  // Pairs whose P is open were never tested (an undefined survival
  // comparison, say): they belong in neither count, or "X of Y pairs"
  // would claim every pair was tested.
  const tested = comparisons.filter((c) => c.p != null);
  const pairsText = () => {
    if (!tested.length) return "";
    if (p?.posthoc === "dunnett" && typeof p.control === "string") {
      const others = differing.map((c) => (c.group1 === p.control ? c.group2 : c.group1));
      if (others.length > 4)
        return ` ${others.length} of ${tested.length} comparisons with ${q(p.control)} differ significantly.`;
      return others.length
        ? ` Compared with ${q(p.control)}, ${list(others)} ${others.length > 1 ? "differ" : "differs"} significantly.`
        : ` In the comparisons, no group differs significantly from ${q(p.control)}.`;
    }
    const named =
      differing.length <= 4 ? `: ${differing.map((c) => `${q(c.group1)} vs. ${q(c.group2)}`).join(", ")}` : "";
    return ` ${differing.length} of ${tested.length} pairs differ significantly in the comparisons${differing.length ? named : ""}.`;
  };

  switch (type) {
    case "compare-two-groups": {
      const pv = stat("P value");
      if (!A || !B) return undefined;
      if (p?.gaussian === false) {
        const hl = stat("Hodges-Lehmann difference");
        if (p.paired)
          return sig(pv)
            ? `Over the ${analyzed?.sets[0]?.n} pairs, ${q(A)} tends to be ${higher(hl)} than ${q(B)}, by about ${num(Math.abs(hl ?? NaN))} (Hodges-Lehmann estimate): a significant difference (${P(pv)}).`
            : `The data don't show a difference between ${q(A)} and ${q(B)} over the ${analyzed?.sets[0]?.n} pairs (${P(pv)}). That doesn't prove there is none.`;
        return sig(pv)
          ? `${q(A)}'s values tend to be ${higher(hl)} than ${q(B)}'s, by about ${num(Math.abs(hl ?? NaN))} (Hodges-Lehmann estimate): a significant difference (${P(pv)}).`
          : `The data don't show that ${q(A)}'s and ${q(B)}'s values differ (${P(pv)}). That doesn't prove they come from the same distribution.`;
      }
      const [lo, hi] = [stat("95% CI lower"), stat("95% CI upper")];
      if (p?.paired && p.ratio) {
        const r = stat("Geometric mean ratio");
        return sig(pv)
          ? `On average, ${q(A)} is ${num(r)} times ${q(B)} (the geometric mean of the ratios, ${ci(lo, hi)}): a significant change (${P(pv)}).`
          : `The data don't show that ${q(A)} differs from ${q(B)} in ratio (${P(pv)}). The ratio could be anywhere from ${num(lo)} to ${num(hi)} (95% CI).`;
      }
      if (p?.paired) {
        const d = stat("Mean of differences");
        const n = analyzed?.sets[0]?.n;
        return sig(pv)
          ? `Over the ${n} pairs, ${q(A)} is ${higher(d)} than ${q(B)}: ${q(A)} − ${q(B)} averages ${num(d)} (${ci(lo, hi)}), a significant difference (${P(pv)}).`
          : `The data don't show a difference between ${q(A)} and ${q(B)} over the ${n} pairs (${P(pv)}). That doesn't prove there is none: ${q(A)} − ${q(B)} could average anywhere from ${num(lo)} to ${num(hi)} (95% CI).`;
      }
      if (p?.lognormal) {
        const r = stat("Ratio of geometric means");
        const [gA, gB] = [stat(`Geometric mean (${A})`), stat(`Geometric mean (${B})`)];
        return sig(pv)
          ? `${q(A)}'s geometric mean (${num(gA)}) is ${num(r)} times ${q(B)}'s (${num(gB)}) (${ci(lo, hi)}): a significant difference (${P(pv)}).`
          : `The data don't show a difference between the geometric means of ${q(A)} (${num(gA)}) and ${q(B)} (${num(gB)}) (${P(pv)}). Their ratio could be anywhere from ${num(lo)} to ${num(hi)} (95% CI).`;
      }
      const d = stat("Mean difference");
      return sig(pv)
        ? `${q(A)}'s mean (${mean(0)}) is ${higher(d)} than ${q(B)}'s (${mean(1)}): ${q(A)} − ${q(B)} is ${num(d)} (${ci(lo, hi)}), a significant difference (${P(pv)}).`
        : `The data don't show a difference between the means of ${q(A)} (${mean(0)}) and ${q(B)} (${mean(1)}) (${P(pv)}). That doesn't prove they are equal: ${q(A)} − ${q(B)} could be anywhere from ${num(lo)} to ${num(hi)} (95% CI).`;
    }

    case "one-sample-t": {
      const value = p?.hypotheticalValue ?? 0;
      const what = p?.gaussian === false ? "median" : p?.lognormal ? "geometric mean" : "mean";
      return result.groups
        .map((g) => {
          const pv = stat(`${g.name} — P value`);
          const at = num(p?.gaussian === false ? g.median : p?.lognormal ? stat(`${g.name} — Geometric mean`) : g.mean);
          return sig(pv)
            ? `${q(g.name)}'s ${what} (${at}) differs significantly from ${value} (${P(pv)}).`
            : `The data don't show that ${q(g.name)}'s ${what} (${at}) differs from ${value} (${P(pv)}).`;
        })
        .join(" ");
    }

    case "one-sample-ks": {
      const dist =
        { normal: "Normal", lognormal: "Lognormal", exponential: "Exponential", uniform: "Uniform" }[
          (p?.distribution as string | undefined) ?? "normal"
        ] ?? "Normal";
      return result.groups
        .map((g) => {
          const pv = stat(`${g.name} — P value`);
          return sig(pv)
            ? `${q(g.name)}'s distribution differs significantly from the ${dist} distribution (${P(pv)}).`
            : `The data don't show that ${q(g.name)}'s distribution differs from the ${dist} distribution (${P(pv)}). That doesn't prove they follow it.`;
        })
        .join(" ");
    }

    case "anova":
    case "rm-anova":
    case "kruskal-wallis":
    case "friedman": {
      const pv = stat("P value");
      const ranks = type === "kruskal-wallis" || type === "friedman";
      const matched = type === "rm-anova" || type === "friedman";
      const r2 = stat("R squared (eta squared)");
      const share =
        type === "anova" && r2 != null
          ? ` The differences between the groups account for ${percent(r2)} of all the variation in the values (R²).`
          : "";
      const center = p?.lognormal ? "geometric mean" : "mean";
      // Seq 957: a linear-trend ANOVA names its direction (the slope's
      // sign), with the trend's own P — not just the overall P.
      const trendSlope = stat("Slope (test for linear trend)");
      const trendP = stat("P value (linear trend)");
      // Sweep 158: a null trend P is "could not compute", not "no trend
      // (P = —)"; and under a lognormal ANOVA the slope is on the log
      // scale, not in geometric-mean units — say so.
      const trendText =
        trendP === null
          ? ` The test for linear trend could not be computed for these data, so there is no trend P value.`
          : trendSlope == null || trendP === undefined
            ? ""
            : sig(trendP)
              ? ` The group ${center}s ${trendSlope > 0 ? "rise" : trendSlope < 0 ? "fall" : "show no linear change"} steadily across the columns in their order (test for linear trend, ${P(trendP)}; slope ${num(trendSlope)} per column step${p?.lognormal ? " on the log scale (the logarithms of the values), not in geometric-mean units" : ""}).`
              : ` The data don't show a linear trend in the group ${center}s across the columns in their order (test for linear trend, ${P(trendP)}).`;
      return (sig(pv)
        ? (ranks
            ? `At least one ${matched ? "matched " : ""}group tends to have higher or lower values than the others (${P(pv)}).`
            : `At least one ${matched ? "matched " : ""}group's ${center} differs from the others (${P(pv)}).`) +
            share +
            pairsText()
        : `The data don't show a difference among the ${result.groups.length} ${matched ? "matched " : ""}groups (${P(pv)}). That doesn't prove they are alike.` +
            (differing.length ? pairsText() : "")) + trendText;
    }

    case "two-way-anova": {
      const effect = (name: string) => stat(`${name} P value`);
      const [pg, pr, pi] = [effect("Group"), effect("Row"), effect("Interaction")];
      // Seq 948: name the effects from the table (its column groups and row
      // titles) where the table names them; structural words otherwise.
      const { groups: gLevels, rows: rLevels } = twoWayFactorLevels(table, p?.sets as string[] | undefined);
      const gPhrase = factorPhrase("the column groups", gLevels, "the groups");
      const rPhrase = factorPhrase("the rows", rLevels);
      const rDepends = isNamedLevels(rLevels) ? rPhrase : "the row";
      const said = (pv: number | null | undefined, yes: string, no: string) =>
        sig(pv) ? `${yes} (${P(pv)}).` : `${no} (${P(pv)}).`;
      const interaction =
        pi === undefined
          ? ""
          : sig(pi)
            ? `The difference between ${gPhrase} depends on ${rDepends} (a significant interaction, ${P(pi)}): look at the comparisons within each row or group, not only at the overall effects. `
            : `The data don't show that the difference between ${gPhrase} depends on ${rDepends} (interaction ${P(pi)}). `;
      return (
        interaction +
        said(pg, `Overall, ${gPhrase} differ`, `The data don't show an overall difference between ${gPhrase}`) +
        " " +
        said(pr, `Overall, ${rPhrase} differ`, `The data don't show an overall difference between ${rPhrase}`) +
        (comparisons.length ? pairsText() : "")
      );
    }

    case "multifactor-anova": {
      const Y = (p?.response as string | undefined) ?? "the response";
      const terms = result.stats
        .filter((s) => s.label.endsWith(" P value"))
        .map((s) => ({ term: s.label.slice(0, -" P value".length), p: s.value }));
      const yes = terms.filter((t) => sig(t.p));
      const no = terms.filter((t) => !sig(t.p));
      if (!yes.length)
        return (
          `The data don't show that any factor or interaction affects ${q(Y)}.` +
          (differing.length ? pairsText() : "")
        );
      return (
        `${list(yes.map((t) => t.term))} ${yes.length > 1 ? "affect" : "affects"} ${q(Y)} ` +
        `(${yes.map((t) => P(t.p)).join(", ")}).` +
        (no.length ? ` The data don't show an effect of ${list(no.map((t) => t.term))}.` : "") +
        pairsText()
      );
    }

    case "multiple-t-tests": {
      const rows = stat("Rows compared");
      // An FDR run reports "Significant rows (adjusted P < Q%)", not "(P < 0.05)".
      const k = statStarting("Significant rows (")?.value;
      return k
        ? `${q(A ?? "")} and ${q(B ?? "")} differ significantly in ${k} of ${rows} rows (each row's P value corrected for testing every row).`
        : `The data don't show a difference between ${q(A ?? "")} and ${q(B ?? "")} in any of the ${rows} rows (each row's P value corrected for testing every row).`;
    }

    case "correlation":
    case "correlation-matrix": {
      if (result.matrix) {
        const { p: ps, variables } = result.matrix;
        let [k, m] = [0, 0];
        variables.forEach((_, i) =>
          variables.forEach((__, j) => {
            if (j <= i || ps[i][j] == null) return;
            m++;
            if (sig(ps[i][j])) k++;
          }),
        );
        return `${k} of ${m} pairs of variables ${k === 1 ? "is" : "are"} significantly correlated (each P on its own, not corrected for testing every pair).`;
      }
      const spearman = p?.method === "spearman";
      const kendall = p?.method === "kendall";
      const one = (
        x: string,
        y: string,
        r: number | null | undefined,
        pv: number | null | undefined,
        lo?: number | null,
        hi?: number | null,
      ) => {
        const at = kendall
          ? `Kendall's tau = ${num(r)}, ${P(pv)}`
          : `${spearman ? "Spearman " : ""}r = ${num(r)}${lo != null && hi != null ? `, ${ci(lo, hi)}` : ""}, ${P(pv)}`;
        return sig(pv)
          ? `${q(x)} and ${q(y)} are ${(r ?? 0) > 0 ? "positively correlated: they tend to rise together" : "negatively correlated: one tends to fall as the other rises"} (${at}).`
          : `The data don't show a correlation between ${q(x)} and ${q(y)} (${at}).`;
      };
      if (result.correlations) {
        const x = table.sets[0]?.name ?? "X";
        const said = result.correlations
          .filter((c) => c.r != null)
          .map((c) => one(x, c.variable, c.r, c.p, c.low, c.high));
        // Every correlation null leaves nothing to say — never a bare scale.
        if (!said.length)
          return `No correlation could be calculated between ${q(x)} and ${list(result.correlations.map((c) => c.variable))} — too few complete pairs, or values all identical.`;
        return `${said.join(" ")}${SCALE}`;
      }
      return A && B
        ? one(
            A,
            B,
            stat(kendall ? "Kendall's tau" : spearman ? "Spearman r" : "Pearson r"),
            stat("P value"),
            stat("95% CI lower"),
            stat("95% CI upper"),
          ) + SCALE
        : undefined;
    }

    case "linear-regression": {
      if (result.fit) {
        const rows = result.fit.rows;
        const slopes = rows.find((r) => r.label === "Slope")?.values ?? [];
        const ps = rows.find((r) => r.label.startsWith("P value"))?.values ?? [];
        const sets = result.fit.sets;
        const yes = sets.filter((_, i) => sig(ps[i]));
        const no = sets.filter((_, i) => !sig(ps[i]));
        return (
          (yes.length
            ? `The slope differs significantly from 0 for ${yes.map((n) => `${q(n)} (slope ${num(slopes[sets.indexOf(n)])}, ${P(ps[sets.indexOf(n)])})`).join(", ")}.`
            : "") +
          (no.length
            ? `${yes.length ? " " : ""}The data don't show that ${list(no)} change${no.length > 1 ? "" : "s"} with ${q(table.sets[0]?.name ?? "X")} (${no.map((n) => P(ps[sets.indexOf(n)])).join(", ")}).`
            : "")
        );
      }
      const [X, Y] = [A, B];
      if (!X || !Y) return undefined;
      const [slope, lo, hi, pv] = [
        stat("Slope"),
        stat("Slope 95% CI lower"),
        stat("Slope 95% CI upper"),
        stat("P value (slope ≠ 0)"),
      ];
      const r2 = p?.forceOrigin || p?.fixedPoint ? undefined : stat("R squared");
      return sig(pv)
        ? `${q(Y)} ${(slope ?? 0) > 0 ? "rises" : "falls"} by ${num(Math.abs(slope ?? NaN))} for each unit of ${q(X)} (the slope; ${ci(lo, hi)}): significantly different from a flat line (${P(pv)}).` +
            (r2 != null ? ` ${q(X)} accounts for ${percent(r2)} of ${q(Y)}'s variation (R²).` : "")
        : `The data don't show that ${q(Y)} changes with ${q(X)} (${P(pv)}). The slope could be anywhere from ${num(lo)} to ${num(hi)} (95% CI).`;
    }

    case "nonlinear-regression": {
      const fit = result.fit;
      if (!fit) return undefined;
      // A compareModel run fits TWO MODELS to the same data set — fit.sets
      // holds that one set, so the two-data-set sentence below would read
      // "Y" and "undefined". Compare the models instead: the F test when
      // the pair is nested, else the AICc both models always report.
      // Parity2 curve-fitting: several candidate models compared by AICc —
      // name the best (lowest AICc) and its Akaike weight.
      if (Array.isArray(p?.compareModels) && (p.compareModels as unknown[]).length) {
        const setName = fit.sets[0] ?? (p?.y as string | undefined) ?? "the data";
        const rows = result.stats.filter((s) => s.label.startsWith("AICc (") && s.value != null);
        if (!rows.length)
          return `On ${q(setName)}, the models were compared, but AICc could not be computed for any of them (too few points for the correction).`;
        const best = rows.reduce((a, b) => (b.value! < a.value! ? b : a));
        const bestLabel = best.label.slice("AICc (".length, -1);
        const w = stat(`Akaike weight (${bestLabel})`);
        // Low#194: models whose AICc is null (too few points for the
        // correction) are candidates that cannot be ranked — count them
        // separately instead of shrinking "models compared" to the ranked
        // subset and crowning a winner over all of them.
        const candidates = result.stats.filter((s) => s.label.startsWith("AICc ("));
        const excluded = candidates.length - rows.length;
        const scope =
          excluded > 0
            ? `of the ${candidates.length} models compared, ${rows.length} ha${rows.length === 1 ? "s" : "ve"} a valid AICc and can be ranked (the other${excluded === 1 ? "" : "s"} cannot — too few points for the correction)`
            : `of the ${rows.length} models compared`;
        // A perfect fit (SS = 0) has AICc = −∞ and wins outright (sweep
        // 128) — say that, not "within ΔAICc = 2" of a −∞.
        if (best.value === -Infinity)
          return `On ${q(setName)}, ${scope}, the ${q(bestLabel)} fits the points exactly (sum of squares 0), so its AICc is −∞ and it wins the comparison${w != null ? ` (Akaike weight ${num(w)})` : ""}; every imperfect model is infinitely behind.`;
        return `On ${q(setName)}, ${scope}, the ${q(bestLabel)} fits best by AICc${excluded > 0 ? " among the rankable models" : ""} (AICc = ${num(best.value)}${w != null ? `; Akaike weight ${num(w)}` : ""}). Models within ΔAICc = 2 of it have substantial support.`;
      }
      if (p?.compareModel) {
        const setName = fit.sets[0] ?? (p?.y as string | undefined) ?? "the data";
        const [mA, mB] = [modelLabel(p?.model), modelLabel(p?.compareModel)];
        const pv = stat("P value");
        if (pv !== undefined) {
          return sig(pv)
            ? `On ${q(setName)}, the ${q(mA)} and ${q(mB)} models fit differently: the extra parameters of the more complex model are justified (extra sum-of-squares F test, ${P(pv)}).`
            : `The data don't show that the ${q(mA)} and ${q(mB)} models fit ${q(setName)} differently (extra sum-of-squares F test, ${P(pv)}): the simpler model describes the data as well.`;
        }
        const d = stat("ΔAICc (primary − comparison)");
        if (d == null)
          return `On ${q(setName)}, the ${q(mA)} and ${q(mB)} models were compared, but AICc could not be computed (too few points for the correction).`;
        if (d < 0)
          return `On ${q(setName)}, the ${q(mA)} model is preferred over the ${q(mB)} model (ΔAICc = ${num(d)}; the lower AICc wins).`;
        if (d > 0)
          return `On ${q(setName)}, the ${q(mB)} model is preferred over the ${q(mA)} model (ΔAICc = ${num(d)}; the lower AICc wins).`;
        return `On ${q(setName)}, the ${q(mA)} and ${q(mB)} models fit equally well (ΔAICc = 0).`;
      }
      const pv = stat("P value");
      const midpoint = fit.rows.find((r) => /^(Log)?(EC50|IC50)$/.test(r.label))?.label.replace(/^Log/, "");
      if (pv !== undefined) {
        const [a, b] = fit.sets;
        if (p?.compare === "all")
          return sig(pv)
            ? `${q(a)} and ${q(b)} follow different curves: one curve can't describe both (extra sum-of-squares F test, ${P(pv)}).`
            : `The data don't show that ${q(a)} and ${q(b)} follow different curves (extra sum-of-squares F test, ${P(pv)}): one curve may describe both.`;
        return sig(pv)
          ? `${q(a)} and ${q(b)} reach half of their effect at different concentrations: their ${midpoint ?? "midpoint"}s differ (extra sum-of-squares F test, ${P(pv)}).`
          : `The data don't show that ${q(a)} and ${q(b)} reach half of their effect at different concentrations (their ${midpoint ?? "midpoint"}s; extra sum-of-squares F test, ${P(pv)}).`;
      }
      return fit.sets
        .map((set, i) => curveSentence(set, i, p?.model as string, result, table.sets[0]?.name ?? "X"))
        .join(" ");
    }

    // Titer's simple logistic regression reports no likelihood-ratio P or X at 50%:
    // the slope's P is the coefficients table's z test, the odds ratio its stats.
    case "simple-logistic-regression": {
      const [or, lo, hi] = [
        stat("Odds ratio (per 1 unit X)"),
        stat("Odds ratio 95% CI lower"),
        stat("Odds ratio 95% CI upper"),
      ];
      const pv = result.coefficients?.find((c) => c.term !== "Intercept")?.p;
      const [X, Y] = [A ?? "X", B ?? "Y"];
      return sig(pv)
        ? `Each time ${q(X)} rises by 1, the odds of ${q(Y)} being 1 are multiplied by ${num(or)} (${ci(lo, hi)}), so a 1 becomes ${(or ?? 1) > 1 ? "more" : "less"} likely: a significant effect (${P(pv)}).`
        : `The data don't show that ${q(X)} changes how likely ${q(Y)} is to be 1 (${P(pv)}). Each unit of ${q(X)} could multiply its odds by anywhere from ${num(lo)} to ${num(hi)} (95% CI).`;
    }

    case "area-under-curve":
      return (result.areas ?? []).map((a) => `The area under ${q(a.variable)}'s curve is ${num(a.area)}.`).join(" ");

    case "multiple-regression": {
      const pv = stat("P value (model)");
      const Y = A ?? "Y";
      const terms = (result.coefficients ?? []).filter((c) => c.term !== "Intercept");
      const yes = terms.filter((c) => sig(c.p)).map((c) => c.term);
      const no = terms.filter((c) => !sig(c.p)).map((c) => c.term);
      return sig(pv)
        ? `Together, the predictors account for ${percent(stat("R squared"))} of ${q(Y)}'s variation (R²): a significant model (${P(pv)}).` +
            (yes.length
              ? ` Taking the other predictors into account, ${list(yes)} ${yes.length > 1 ? "have" : "has"} a significant effect of ${yes.length > 1 ? "their" : "its"} own`
              : " Taking the others into account, no predictor has a significant effect of its own") +
            (yes.length && no.length ? `; the data don't show one for ${list(no)}.` : ".")
        : `The data don't show that the predictors explain ${q(Y)} (${P(pv)}).`;
    }

    case "chi-square": {
      const fisher = result.stats.find((s) => s.p)?.value;
      if (statStarting("Relative risk (")) {
        const rows = table.titles
          .map((t, r) => ({ t, r }))
          .filter(({ r }) => table.columns.some((c) => c.byRow[r] != null))
          .map(({ t, r }) => t || `Row ${r + 1}`);
        const outcome = analyzed?.sets[0]?.name ?? "";
        const rr = statStarting("Relative risk (")?.value;
        const [lo, hi] = [stat("Relative risk 95% CI lower"), stat("Relative risk 95% CI upper")];
        return sig(fisher)
          ? `The share of ${q(outcome)} differs between ${q(rows[0])} and ${q(rows[1])} (${P(fisher)}): ${q(rows[0])}'s share is ${num(rr)} times ${q(rows[1])}'s (the relative risk; ${ci(lo, hi)}).`
          : `The data don't show that the share of ${q(outcome)} differs between ${q(rows[0])} and ${q(rows[1])} (${P(fisher)}). The relative risk could be anywhere from ${num(lo)} to ${num(hi)} (95% CI).`;
      }
      const pv = stat("P value");
      const trend = stat("Chi-square for trend") !== undefined;
      const first = analyzed?.sets[0]?.name ?? "";
      if (trend) {
        // The trend's own P — not the overall Pearson P above.
        const tpv = stat("P value (test for trend)");
        // Seq 957: name the observed direction — each row's share of
        // the first column, in row order.
        // CodeRabbit #463: direction from the columns the test used
        // (the analyzed sets), in the test's orientation — 2 columns
        // trend down the rows on the first column's share; 2 rows
        // trend across the columns on the first row's share.
        const used = (analyzed?.sets ?? [])
          .map((set) => table.columns.find((c) => c.name === set.name))
          .filter((c) => c !== undefined);
        const cols = used.length >= 2 ? used : table.columns;
        // Sweep 158: the runner builds its matrix from complete rows
        // only (every chosen column filled), so orientation, shares and
        // direction must use those rows too — an incomplete row must
        // not flip the orientation or dilute a share. Direction is the
        // count-weighted Cochran–Armitage numerator sign,
        // Σ nᵢ(xᵢ−x̄_w)(pᵢ−p̄), not an unweighted slope of the shares,
        // which can point the other way when the totals differ.
        const rowTotal = Math.max(0, ...cols.map((c) => c.byRow.length));
        const complete = Array.from({ length: rowTotal }, (_, r) => r).filter((r) =>
          cols.every((c) => c.byRow[r] != null),
        );
        const matrix = complete.map((r) => cols.map((c) => c.byRow[r]!));
        const acrossCols = matrix.length === 2 && cols.length >= 3;
        const points = acrossCols
          ? cols.map((_, c) => ({ x: matrix[0][c], n: matrix[0][c] + matrix[1][c] }))
          : matrix.map((row) => ({ x: row[0], n: row.reduce((sum, v) => sum + v, 0) }));
        const totalN = points.reduce((sum, pt) => sum + pt.n, 0);
        const xBarW = totalN > 0 ? points.reduce((sum, pt, i) => sum + pt.n * i, 0) / totalN : 0;
        const pBar = totalN > 0 ? points.reduce((sum, pt) => sum + pt.x, 0) / totalN : 0;
        const weighted = points.reduce(
          (acc, pt, i) => (pt.n > 0 ? acc + pt.n * (i - xBarW) * (pt.x / pt.n - pBar) : acc),
          0,
        );
        const dir = weighted > 0 ? 1 : weighted < 0 ? -1 : undefined;
        const where = acrossCols ? "across the columns" : "down the rows";
        // Across the columns the share is the first complete ROW's, so
        // name that row's title, not the first column/set.
        // Sweep 159: the fallback names that complete row itself —
        // when earlier rows are incomplete it is not "Row 1".
        const shareOf = acrossCols
          ? table.titles[complete[0] ?? 0] || `Row ${(complete[0] ?? 0) + 1}`
          : first;
        return sig(tpv)
          ? `The share of ${q(shareOf)} ${dir === 1 ? "rises" : dir === -1 ? "falls" : "rises or falls"} steadily ${where}, in their order (${P(tpv)}).`
          : `The data don't show that the share of ${q(shareOf)} rises or falls ${where} (${P(tpv)}).`;
      }
      return sig(pv)
        ? `How the counts split across the columns differs from row to row (${P(pv)}; Cramér's V = ${num(stat("Cramér's V"))}, from 0, no link, to 1).`
        : `The data don't show that the counts split across the columns differently from row to row (${P(pv)}).`;
    }

    case "survival": {
      const pv = stat("P value");
      const groups = result.survivalGroups ?? [];
      const medians = groups.length
        ? ` Median survival: ${groups.map((g) => `${q(g.group)} ${g.median == null ? "not reached" : num(g.median)}`).join(", ")}.`
        : "";
      const trend = result.subtitle?.includes("trend");
      // Sweep 158: a median that was not reached has no place in a
      // slope — [100, 90, not reached] must not read "gets shorter".
      const medianDir =
        groups.some((g) => g.median == null) ? undefined : trendSign(groups.map((g) => g.median));
      if (trend)
        return (
          (pv == null
            ? `The test for trend could not be computed — the comparison is undefined for these data, so there is no P value.`
            : sig(pv)
              ? `Survival gets ${medianDir === 1 ? "longer" : medianDir === -1 ? "shorter" : "longer or shorter"} across the groups in their order, as in the table (test for trend, ${P(pv)}).`
              : `The data don't show a trend in survival across the groups, in their order (test for trend, ${P(pv)}).`) +
          medians
        );
      const hr = statStarting("Hazard ratio (log-rank)");
      const hrText =
        hr && groups.length === 2
          ? ` At any time, the event happens ${num(hr.value)} times as often in ${q(groups[0].group)} as in ${q(groups[1].group)} (log-rank hazard ratio, ${ci(result.stats[result.stats.indexOf(hr) + 1]?.value, result.stats[result.stats.indexOf(hr) + 2]?.value)}).`
          : "";
      return (
        (pv == null
          ? `The survival curves could not be compared — the comparison could not be computed from these data, so there is no P value.`
          : sig(pv)
            ? `The survival curves differ (${P(pv)}).${hrText}`
            : `The data don't show a difference between the survival curves (${P(pv)}). That doesn't prove they are alike.`) +
        medians +
        (comparisons.length ? pairsText() : "")
      );
    }

    case "cox": {
      const ratios = result.hazardRatios ?? [];
      return ratios
        .map((h) => {
          const [g, ref] = h.comparison.split(" vs. ");
          return sig(h.p)
            ? `At any time, the event happens ${num(h.ratio)} times as often in ${q(g)} as in ${q(ref)} (hazard ratio, ${ci(h.low, h.high)}, ${P(h.p)}).`
            : h.p == null
              ? `${q(g)}'s hazard compared with ${q(ref)}'s could not be computed — there is no hazard ratio for it.`
              : `The data don't show that ${q(g)}'s hazard differs from ${q(ref)}'s (${P(h.p)}).`;
        })
        .join(" ");
    }

    case "outliers": {
      const found = (result.outlierGroups ?? []).filter((g) => g.outliers > 0);
      const total = found.reduce((a, g) => a + g.outliers, 0);
      return found.length
        ? `${total} outlier${total > 1 ? "s" : ""} found: ${found.map((g) => `${g.outliers} in ${q(g.group)}`).join(", ")}.`
        : "No outlier found.";
    }

    // Guidance v1 (seq 94): the tests conclusionOf left without a plain-words
    // reading. Each case reads only the stat labels its runner writes.
    case "shapiro-wilk": {
      const verdicts = result.groups
        .map((g) => {
          const pv = stat(`${g.name} — P value`);
          if (pv == null) return "";
          const logPv = stat(`${g.name} — log P value`);
          if (!sig(pv)) return `${q(g.name)} looks Gaussian (${P(pv)}).`;
          if (logPv != null && !sig(logPv))
            return `${q(g.name)} does not look Gaussian, but looks lognormal — Gaussian after taking logs (${P(pv)}; log ${P(logPv)}).`;
          return `${q(g.name)} does not look Gaussian (${P(pv)}).`;
        })
        .filter(Boolean);
      if (!verdicts.length) return undefined;
      return (
        verdicts.join(" ") +
        " A non-significant result doesn't prove the values are Gaussian, only that the data don't show otherwise."
      );
    }

    case "kolmogorov-smirnov": {
      const pv = stat("P value");
      const d = stat("KS distance D");
      if (!A || !B) return undefined;
      return sig(pv)
        ? `The distributions of ${q(A)} and ${q(B)} differ significantly — the largest gap between their cumulative distributions is ${num(d)} (${P(pv)}).`
        : `The data don't show a difference between the distributions of ${q(A)} and ${q(B)} (largest gap ${num(d)}, ${P(pv)}). That doesn't prove they are the same.`;
    }

    case "binomial-test": {
      const pv = stat("P value (two-tailed)");
      const n = stat("Number of trials (n)");
      const prop = statStarting("Observed proportion (");
      const name = prop?.label.match(/“(.+)”/)?.[1];
      if (!name || prop?.value == null) return undefined;
      const k = stat(`Observed in “${name}”`);
      const [lo, hi] = [stat("Observed proportion 95% CI lower"), stat("Observed proportion 95% CI upper")];
      const p0 = (p?.expectedProportion as number | undefined) ?? 0.5;
      const pct = num(p0 * 100);
      return sig(pv)
        ? `The observed proportion in ${q(name)} — ${num(k)} of ${num(n)} (${num(prop.value * 100)}%) — differs significantly from ${pct}% (${P(pv)}). It could be anywhere from ${num((lo ?? NaN) * 100)}% to ${num((hi ?? NaN) * 100)}% (95% CI).`
        : `The observed proportion in ${q(name)} — ${num(k)} of ${num(n)} (${num(prop.value * 100)}%) — is consistent with ${pct}% (${P(pv)}).`;
    }

    case "chi-square-gof": {
      const pv = stat("P value");
      return sig(pv)
        ? `The observed counts differ significantly from the expected proportions (${P(pv)}).`
        : `The observed counts are consistent with the expected proportions (${P(pv)}).`;
    }

    case "mcnemar": {
      const pv = stat("P value (McNemar's test)");
      const or = stat("Odds ratio (paired, b/c)");
      const [lo, hi] = [stat("Odds ratio (paired) 95% CI lower"), stat("Odds ratio (paired) 95% CI upper")];
      const discordant = stat("Discordant pairs (b + c)");
      return sig(pv)
        ? `The paired proportions differ significantly (${P(pv)}): among the ${num(discordant)} pairs that changed, the odds of changing one way rather than the other are ${num(or)} (${ci(lo, hi)}).`
        : `The data don't show a difference between the paired proportions (${P(pv)}). That doesn't prove they are the same.`;
    }

    case "bland-altman": {
      const bias = stat("Bias (mean difference)");
      const [lo, hi] = [stat("Lower limit of agreement"), stat("Upper limit of agreement")];
      const n = stat("N (pairs)");
      if (!A || !B || bias == null) return undefined;
      if (bias === 0)
        return `On average the two methods agree — no bias over the ${num(n)} pairs — but 95% of the differences still lie between ${num(lo)} and ${num(hi)} (the limits of agreement).`;
      return `${q(A)} reads on average ${num(Math.abs(bias))} ${bias > 0 ? "higher" : "lower"} than ${q(B)} over the ${num(n)} pairs (the bias), and 95% of the differences lie between ${num(lo)} and ${num(hi)} (the limits of agreement).`;
    }

    case "meta-analysis": {
      const est = stat("Pooled effect");
      const [lo, hi] = [stat("Pooled effect 95% CI lower"), stat("Pooled effect 95% CI upper")];
      const k = stat("Studies (k)");
      const i2 = stat("I² (%)");
      const pv = stat("P value (pooled effect)");
      if (est == null) return undefined;
      const hasPi =
        stat("Prediction interval lower") != null && stat("Prediction interval upper") != null;
      const het = i2 == null ? "" : i2 >= 75 ? ` — heterogeneity is high, so the pooled mean hides real between-study differences${hasPi ? "; read the prediction interval" : " (no prediction interval is available for this pooling)"}` : i2 >= 50 ? " — heterogeneity is substantial" : i2 >= 25 ? " — heterogeneity is moderate" : " — heterogeneity is low";
      return `Across ${num(k)} studies the pooled effect is ${num(est)} (${ci(lo, hi)}${pv != null ? `, ${P(pv)}` : ""}), with I² = ${num(i2)}%${het}.`;
    }

    case "nca-pk": {
      // Multi-profile runs prefix every label ("<name>: Cmax"); give
      // each profile its own sentence instead of no conclusion (A11).
      const prefixes = result.stats
        .filter((s) => (s.label === "Cmax" || s.label.endsWith(": Cmax")) && s.value != null)
        .map((s) => s.label.slice(0, s.label.length - "Cmax".length));
      if (!prefixes.length) return undefined;
      const sentences = prefixes.map((prefix) => {
        const name = prefix.endsWith(": ") ? prefix.slice(0, -2) : "";
        const head = name ? `${q(name)}: peak` : "Peak";
        return `${head} concentration ${num(stat(`${prefix}Cmax`))} at time ${num(stat(`${prefix}Tmax`))}; total exposure AUC0-inf ${num(stat(`${prefix}AUC0-inf (observed Clast)`))} with a terminal half-life of ${num(stat(`${prefix}Half-life`))} (same time unit as X).`;
      });
      return sentences.join(" ");
    }

    case "drug-synergy": {
      const bliss = stat("Bliss mean synergy score");
      const zip = stat("ZIP mean synergy score");
      if (bliss == null) return undefined;
      const cls = bliss > 10 ? "synergistic" : bliss < -10 ? "antagonistic" : "additive";
      return `The combination is ${cls} by Bliss (mean delta ${num(bliss)}; ZIP mean delta ${num(zip)}). Scores above 10 are synergistic, below -10 antagonistic.`;
    }

    case "icc": {
      const v = stat("ICC(2,1) two-way random, absolute agreement, single measure");
      const [lo, hi] = [stat("ICC(2,1) 95% CI lower"), stat("ICC(2,1) 95% CI upper")];
      const n = stat("Subjects (n)");
      const k = stat("Raters / methods (k)");
      if (v == null) return undefined;
      const band =
        v >= 0.9
          ? "excellent"
          : v >= 0.75
            ? "good"
            : v >= 0.5
              ? "moderate"
              : v >= 0
                ? "poor"
                : "negative (the raters disagree more than subjects differ)";
      return `The ICC(2,1) is ${num(v)} (${ci(lo, hi)}; ${band}) over ${num(n)} subjects measured by ${num(k)} raters — the share of the variation that is real subject-to-subject signal under absolute agreement. The other forms (consistency, one-way, average measures) are in the results table.`;
    }

    case "kappa": {
      const cohen = stat("Cohen's kappa");
      const fleiss = stat("Fleiss' kappa");
      const v = cohen ?? fleiss;
      const [lo, hi] = [stat("Kappa 95% CI lower"), stat("Kappa 95% CI upper")];
      const po = stat("Observed agreement (Po)") ?? stat("Mean pairwise agreement");
      const pv = stat("P value (κ = 0)");
      if (v == null) return undefined;
      const form = cohen != null ? "Cohen's kappa" : "Fleiss' kappa";
      return `${form} is ${num(v)} (${ci(lo, hi)}), against ${num(po)} observed agreement${pv != null ? ` (${P(pv)} for κ = 0)` : ""} — the agreement beyond what the raters' own category totals expect by chance. Read it with the observed agreement: a dominant category lowers kappa even when raters rarely disagree.`;
    }

    case "roc-curve": {
      const auc = stat("AUC");
      const [lo, hi] = [stat("AUC 95% CI lower"), stat("AUC 95% CI upper")];
      const cut = stat("Optimal cutpoint (Youden)");
      const sens = stat("Sensitivity at cutpoint");
      const spec = stat("Specificity at cutpoint");
      if (auc == null) return undefined;
      const band =
        auc >= 0.9
          ? "excellent"
          : auc >= 0.8
            ? "good"
            : auc >= 0.7
              ? "fair"
              : auc >= 0.6
                ? "poor"
                : "little better than chance";
      return (
        `The score's discrimination is ${band} (AUC ${num(auc)}, ${ci(lo, hi)}).` +
        (cut != null
          ? ` At the best cutpoint (${num(cut)}), sensitivity is ${percent(sens)} and specificity ${percent(spec)}.`
          : "")
      );
    }

    case "compare-slopes": {
      const pS = stat("P value (slopes differ)");
      const pI = stat("P value (lines identical)");
      const common = stat("Common slope");
      const [lo, hi] = [stat("Common slope 95% CI lower"), stat("Common slope 95% CI upper")];
      if (sig(pS))
        return `The slopes differ significantly (${P(pS)}) — the lines are not parallel, so one line cannot describe all the data sets.${sig(pI) ? ` The lines also differ as a whole (${P(pI)}).` : ""}`;
      if (sig(pI))
        return `The slopes don't show a difference (${P(pS)}), but the lines are not identical (${P(pI)}) — they are parallel lines with different intercepts.`;
      return `The data don't show that the slopes differ (${P(pS)}), and one line fits all the data sets (common slope ${num(common)}, ${ci(lo, hi)}).`;
    }

    case "deming-regression": {
      const slope = stat("Slope");
      const [sLo, sHi] = [stat("Slope 95% CI lower"), stat("Slope 95% CI upper")];
      const intercept = stat("Y-intercept");
      const [iLo, iHi] = [stat("Intercept 95% CI lower"), stat("Intercept 95% CI upper")];
      if (slope == null) return undefined;
      const noProp = sLo != null && sHi != null && sLo <= 1 && 1 <= sHi;
      const noConst = iLo != null && iHi != null && iLo <= 0 && 0 <= iHi;
      return (
        `The Deming slope is ${num(slope)} (${ci(sLo, sHi)}) and the intercept ${num(intercept)} (${ci(iLo, iHi)}). ` +
        (noProp && noConst
          ? "The two methods agree: no proportional bias (the slope's interval covers 1) and no constant bias (the intercept's interval covers 0)."
          : !noProp && !noConst
            ? "The two methods disagree on both counts: a proportional bias (the slope's interval excludes 1) and a constant bias (the intercept's interval excludes 0)."
            : !noProp
              ? "There is a proportional bias (the slope's interval excludes 1), but no constant bias (the intercept's interval covers 0)."
              : "There is a constant bias (the intercept's interval excludes 0), but no proportional bias (the slope's interval covers 1).")
      );
    }

    case "three-way-anova": {
      // Seq 948: name each term from the table's structure (column groups,
      // first-band row titles, row-group bands) instead of its letter.
      const levels = threeWayFactorLevels(table, p?.sets as string[] | undefined, rowGroups);
      const phraseOf = (term: string) => threeWayTermPhrase(term, levels);
      const terms = result.stats
        .filter((s) => s.label.endsWith(" P value"))
        .map((s) => ({ term: s.label.slice(0, -" P value".length), p: s.value }));
      if (!terms.length) return undefined;
      const yes = terms.filter((t) => sig(t.p));
      const no = terms.filter((t) => !sig(t.p));
      if (!yes.length)
        // No factor named by the table: the long-standing generic sentence.
        return isNamedLevels(levels.groups) || isNamedLevels(levels.rows) || isNamedLevels(levels.rowGroups ?? [])
          ? `The data don't show an effect of ${andList(["A", "B", "C"].map(phraseOf))}, or of any interaction between them.`
          : "The data don't show that any factor or interaction affects the response.";
      return (
        `${andList(yes.map((t) => phraseOf(t.term)))} ${yes.length > 1 ? "affect" : "affects"} the response ` +
        `(${yes.map((t) => P(t.p)).join(", ")}).` +
        (no.length ? ` The data don't show an effect of ${andList(no.map((t) => phraseOf(t.term)))}.` : "")
      );
    }

    case "nested-t-test": {
      const pv = stat("P value");
      const d = stat("Difference of means");
      const [lo, hi] = [stat("95% CI lower"), stat("95% CI upper")];
      if (!A || !B) return undefined;
      return sig(pv)
        ? `Averaging the subcolumns first (the nested design), ${q(A)}'s mean differs significantly from ${q(B)}'s by ${num(d)} (${ci(lo, hi)}, ${P(pv)}).`
        : `Averaging the subcolumns first (the nested design), the data don't show a difference between the means of ${q(A)} and ${q(B)} (${P(pv)}). That doesn't prove they are equal.`;
    }

    case "nested-anova": {
      const pv = stat("P value");
      const k = stat("Groups");
      return sig(pv)
        ? `At least one of the ${num(k)} nested groups' means differs from the others (${P(pv)}).`
        : `The data don't show a difference among the ${num(k)} nested groups (${P(pv)}). That doesn't prove they are alike.`;
    }

    case "cox-proportional-hazards": {
      const lrP = stat("Likelihood ratio P value");
      const conc = stat("Concordance");
      const events = stat("Number of events");
      if (lrP == null && conc == null) return undefined;
      return (
        (sig(lrP)
          ? `Together, the covariates predict survival (${P(lrP)}).`
          : `The data don't show that the covariates together predict survival (${P(lrP)}).`) +
        (conc != null
          ? ` The model discriminates the event times with concordance ${num(conc)} (0.5 is chance, 1 is perfect).`
          : "") +
        (events != null ? ` Based on ${num(events)} events.` : "")
      );
    }

    // Seq 955: plain-words conclusions for the analyses that had none.
    case "descriptive-statistics": {
      if (!result.groups.length) return undefined;
      return result.groups
        .map((g) =>
          // Sweep 158: an empty group has no mean to report.
          g.n === 0 || g.mean == null
            ? `${q(g.name)}: no values.`
            : `${q(g.name)}: mean ${num(g.mean)} (SD ${num(g.sd)}), median ${num(g.median)}, from ${g.n} ${g.n === 1 ? "value" : "values"}` +
              (g.min != null && g.max != null ? `, ranging ${num(g.min)} to ${num(g.max)}.` : "."),
        )
        .join(" ");
    }

    case "multiple-logistic-regression":
    case "poisson-regression": {
      const terms = (result.coefficients ?? []).filter((c) => c.term !== "Intercept");
      if (!terms.length) return undefined;
      const yes = terms.filter((c) => sig(c.p)).map((c) => c.term);
      const what = type === "poisson-regression" ? "the event rate" : "the odds of the outcome";
      return yes.length
        ? `Taking the other predictors into account, ${list(yes)} ${yes.length > 1 ? "have" : "has"} a significant effect on ${what} (each term's P below).`
        : `The data don't show that any predictor affects ${what}, taking the others into account (each term's P below). That doesn't prove none does.`;
    }

    case "principal-component-analysis": {
      const rows = result.pcaVariance ?? [];
      if (!rows.length) return undefined;
      const first = rows[0];
      const two = rows[1]?.cumulative ?? first.cumulative;
      return (
        `The first principal component accounts for ${percent(first.proportion)} of the variation` +
        (rows.length > 1 ? `; the first two together account for ${percent(two)}.` : ".")
      );
    }

    case "k-means":
    case "hierarchical-clustering": {
      const rows = type === "k-means" ? result.kmeansClusters : result.hclustClusters;
      if (!rows?.length) return undefined;
      const total = rows.reduce((sum, r) => sum + r.n, 0);
      return `The ${total} rows fall into ${rows.length} clusters, of sizes ${rows.map((r) => r.n).join(", ")} (the assignments and each cluster's centre are below).`;
    }

    case "frequency-distribution": {
      const cols = result.frequencyBins ?? [];
      if (!cols.length) return undefined;
      return cols
        .map((c) => {
          const top = [...c.bins].sort((a, b) => b.count - a.count)[0];
          // Sweep 158: bins exist but hold nothing — say so, not "most
          // often … (0 of them, 0%)".
          return top && top.count > 0
            ? `${q(c.column)}'s values fall most often between ${num(top.lower)} and ${num(top.upper)} (${top.count} of them, ${percent(top.relativeFrequency)}).`
            : `${q(c.column)} has no values to bin.`;
        })
        .join(" ");
    }

    case "monte-carlo": {
      const mc = result.monteCarlo;
      if (!mc) return undefined;
      return (
        `Across ${mc.repeats} simulated repeats, ${mc.statistic} averaged ${num(mc.mean)} ` +
        `(95% of repeats between ${num(mc.ciLow)} and ${num(mc.ciHigh)})` +
        (mc.proportionSignificant != null
          ? `; ${percent(mc.proportionSignificant)} of repeats were significant — the estimated power.`
          : ".")
      );
    }

    case "p-value-stack": {
      const rows = result.pValueRows ?? [];
      if (!rows.length) return undefined;
      const flagged = rows.filter((r) => r.flagged);
      // Sweep 158: an FDR run's flagged rows are discoveries (the
      // runner's pValueFlagLabel), not "significant"; and the list is
      // capped like the runner's, with the remainder counted.
      const discovery = /discover/i.test(result.pValueFlagLabel ?? "");
      const shown = flagged.slice(0, 10);
      const more = flagged.length - shown.length;
      // Sweep 159: when truncating, comma-join the shown labels so
      // the only conjunction is the final "and N more" — list()
      // would double it ("… and 'J', and 3 more").
      const named =
        more > 0
          ? `${shown.map((r) => q(r.label)).join(", ")}, and ${more} more`
          : list(shown.map((r) => r.label));
      return flagged.length
        ? discovery
          ? `After adjusting for ${rows.length} tests, ${named} ${flagged.length > 1 ? "are discoveries" : "is a discovery"} (flagged at the false-discovery rate, not significant in the ordinary sense).`
          : `After adjusting for ${rows.length} tests, ${named} ${flagged.length > 1 ? "remain" : "remains"} significant.`
        : discovery
          ? `After adjusting for ${rows.length} tests, none of the P values is a discovery. That doesn't prove every null is true.`
          : `After adjusting for ${rows.length} tests, none of the P values remains significant. That doesn't prove every null is true.`;
    }

    case "mixed-effects": {
      // The runner reports fixed-effect coefficients, no omnibus P.
      const terms = (result.coefficients ?? []).filter((c) => c.term !== "Intercept");
      if (!terms.length) return undefined;
      const yes = terms.filter((c) => sig(c.p)).map((c) => c.term);
      return yes.length
        ? `Allowing for the repeated measurements on each subject, ${list(yes)} ${yes.length > 1 ? "have" : "has"} a significant effect (mixed-effects model; each term's P below).`
        : `The data don't show a significant effect of any term, allowing for the repeated measurements on each subject (mixed-effects model; each term's P below). That doesn't prove none has one.`;
    }

    // Seq 955 remainder: binding/enzyme/dose-response-special fits,
    // smoothers, baseline removal and the table-transform family.
    case "binding-saturation":
    case "binding-kinetics":
    case "enzyme-inhibition": {
      const coef = (term: string) => result.coefficients?.find((c) => c.term === term);
      const parts: string[] = [];
      const bmax = coef("Bmax"), kd = coef("Kd");
      if (bmax) parts.push(`binding rises toward a maximum of ${num(bmax.estimate)} (Bmax; ${ci(bmax.low, bmax.high)})`);
      if (kd) parts.push(`half of it is reached at a concentration of ${num(kd.estimate)} (Kd; ${ci(kd.low, kd.high)})`);
      // Sweep 158: two-site fits report Hi/Lo pairs, not Bmax/Kd.
      const bmaxHi = coef("BmaxHi"), kdHi = coef("KdHi"), bmaxLo = coef("BmaxLo"), kdLo = coef("KdLo");
      if (bmaxHi || kdHi)
        parts.push(
          `the high-affinity site binds up to ${num(bmaxHi?.estimate)} (BmaxHi), half of it at a concentration of ${num(kdHi?.estimate)} (KdHi)`,
        );
      if (bmaxLo || kdLo)
        parts.push(
          `the low-affinity site binds up to ${num(bmaxLo?.estimate)} (BmaxLo), half of it at a concentration of ${num(kdLo?.estimate)} (KdLo)`,
        );
      const kon = coef("Kon"), koff = coef("Koff");
      if (kon) parts.push(`it associates at Kon = ${num(kon.estimate)}`);
      if (koff) parts.push(`dissociates at Koff = ${num(koff.estimate)}`);
      // Association kinetics: Kobs (one phase) or KFast/KSlow (two),
      // with the half-life rows when the runner reported them.
      const kobs = coef("Kobs");
      if (kobs) {
        const half = stat("Half-life");
        parts.push(
          `binding approaches its plateau at Kobs = ${num(kobs.estimate)}${half != null ? ` (half-life ${num(half)})` : ""}`,
        );
      }
      const kFast = coef("KFast"), kSlow = coef("KSlow");
      if (kFast || kSlow) {
        const halfFast = stat("Half-life (fast)"), halfSlow = stat("Half-life (slow)");
        parts.push(
          `it runs in two phases, fast at KFast = ${num(kFast?.estimate)}${halfFast != null ? ` (half-life ${num(halfFast)})` : ""} and slow at KSlow = ${num(kSlow?.estimate)}${halfSlow != null ? ` (half-life ${num(halfSlow)})` : ""}`,
        );
      }
      const ki = coef("Ki"), km = coef("Km"), vmax = coef("Vmax");
      if (ki) parts.push(`the inhibitor binds with Ki = ${num(ki.estimate)} (${ci(ki.low, ki.high)}) — lower means tighter binding`);
      // Morrison tight binding reports Kiapp (Ki only when converted).
      const kiapp = coef("Kiapp");
      if (kiapp)
        parts.push(
          `the apparent inhibition constant is Kiapp = ${num(kiapp.estimate)} (${ci(kiapp.low, kiapp.high)}) — lower means tighter binding`,
        );
      if (km) parts.push(`the enzyme reaches half its maximum rate at Km = ${num(km.estimate)}`);
      if (vmax) parts.push(`its maximum rate is Vmax = ${num(vmax.estimate)}`);
      if (!parts.length) return undefined;
      const text = parts.join("; ");
      return text.charAt(0).toUpperCase() + text.slice(1) + ".";
    }

    case "dose-response-special": {
      const ec50 = stat("EC50 (control)");
      const kb = result.stats.find((x) => x.label.startsWith("Kb"));
      const ratios = result.stats.filter((x) => x.label.startsWith("Dose ratio"));
      if (ec50 == null && !kb && !ratios.length) return undefined;
      // Sweep 158: the stat labels carry the Kb units and each dose
      // ratio's series — keep them, or the numbers are uninterpretable.
      // And when the runner flagged a Schild slope ≠ 1, pA2 is not a
      // pKb, so 10^(−pA2) must not be called Kb.
      const units = kb?.label.match(/^Kb \((.*)\)$/)?.[1];
      const slopeNotOne = (result.notes ?? "").includes("Schild slope ≠ 1");
      const kbText = !kb
        ? ""
        : slopeNotOne
          ? `10^(−pA2) = ${num(kb.value)}${units ? ` ${units}` : ""}, but the Schild slope is not 1, so the pA2 is not a pKb and this is not a Kb — the antagonism may not be simply competitive`
          : `Kb = ${num(kb.value)}${units ? ` ${units}` : ""} — lower means a more potent antagonist`;
      const ratioText = ratios
        .map((r) => {
          const series = r.label.match(/^Dose ratio \((.*)\)$/)?.[1];
          return series ? `${num(r.value)} for ${q(series)}` : num(r.value);
        })
        .join(", ");
      return (
        (ec50 != null ? `Without inhibitor, half the effect is reached at EC50 = ${num(ec50)}. ` : "") +
        (ratios.length
          ? `The inhibitor shifts the curve by a dose ratio of ${ratioText}` +
            (kbText ? `, giving ${kbText}.` : ".")
          : kbText
            ? `${kbText.charAt(0).toUpperCase() + kbText.slice(1)}.`
            : "")
      ).trim();
    }

    case "spline-lowess": {
      const n = stat("Complete pairs");
      const rss = stat("Residual sum of squares");
      if (n == null) return undefined;
      const span = stat("Span (f)");
      return `The smoother follows the trend of ${num(n)} points${span != null ? ` (lowess span f = ${num(span)})` : " (smoothing spline)"}, leaving a residual sum of squares of ${num(rss)} — it describes the shape, it does not test it.`;
    }

    case "smooth-differentiate-integrate": {
      const rows = result.stats.filter((x) => x.label.endsWith("— N"));
      if (!rows.length) return undefined;
      // Sweep 158: the runner does exactly one operation, named by the
      // label prefix in "Label(dataset) — N" — claim only that one.
      const known: Record<string, string> = {
        Smoothed: "The smoothed curve",
        "First derivative": "The first derivative",
        "Second derivative": "The second derivative",
        "Cumulative integral": "The cumulative integral",
      };
      const parsed = rows.map((r) => {
        const bare = r.label.replace(/ — N$/, "");
        const open = bare.indexOf("(");
        const label = open > 0 ? bare.slice(0, open) : "";
        const dataset = open > 0 && bare.endsWith(")") ? bare.slice(open + 1, -1) : bare;
        return { what: known[label] ?? "The derived curve", dataset };
      });
      const what = parsed[0].what;
      // Sweep 159: with smoothResults a derivative/integral is
      // smoothed after the operation (the runner's order) — name
      // that step; the plain smoothed curve already says it.
      const smoothed = p?.smoothResults && what !== "The smoothed curve" ? " and then smoothed" : "";
      return `${what} was computed for ${list(parsed.map((x) => x.dataset))}${smoothed} (the new table holds the values).`;
    }

    case "remove-baseline": {
      const rows = result.stats.filter((x) => x.label.startsWith("Baseline for"));
      if (!rows.length) return undefined;
      // Sweep 158: only the first-value baseline makes the new table
      // start from zero; a mean-of-first-N, controls or constant
      // baseline does not.
      const method = p?.baselineMethod;
      const tail =
        method === undefined || method === "first-value"
          ? ", so each column starts from zero"
          : " — the new values are relative to that baseline";
      return `Each column's baseline (${rows.map((r) => `${r.label.replace("Baseline for ", "")} ${num(r.value)}`).join(", ")}) was subtracted${tail}.`;
    }

    case "transform-data":
    case "transform-concentrations":
    case "normalize":
    case "transpose":
    case "extract-rearrange":
    case "select-transform":
    case "prune-rows":
    case "fraction-of-total":
    case "row-means-totals":
    case "plot-function":
      return "The new table below holds the transformed values; the original table is unchanged.";

    case "competing-risks": {
      // The runner reports each cause's cumulative incidence at the
      // last event time, no P value.
      const rows = result.stats.filter((s) => s.label.startsWith("Cumulative incidence"));
      if (!rows.length) return undefined;
      return (
        `By the last event time, the cumulative incidence is ` +
        rows.map((s) => `${percent(s.value)} for ${s.label.replace("Cumulative incidence, ", "")}`).join(", ") +
        ` (Aalen–Johansen, allowing for the competing causes).`
      );
    }
  }
}

/** What a fitted curve says of one data set, in plain words: what its parameters mean (the
 *  level it tends to, where it is halfway, how fast it doubles or halves…), each with its
 *  95% CI, then how much of the variation the curve accounts for. Every number R's. */
function curveSentence(set: string, i: number, model: string, result: AnalysisResult, xName: string): string {
  const fit = result.fit!;
  const rows = fit.rows;
  const row = (label: string) => rows.findIndex((r) => r.label === label);
  // A best-fit value of this data set and its 95% CI (the row after it), or a parameter of
  // it (named "Set — Term" when several were fitted): the value, then its CI apart.
  const best = (label: string): [string, string] => {
    const at = row(label);
    const range = rows[at + 1]?.ranges?.[i];
    return [num(rows[at]?.values?.[i]), range ? ci(range[0], range[1]) : ""];
  };
  // A parameter's coefficient row: plain, "Set — Term" (multi-Y), or
  // "Term (Set)" (a global fit's per-set parameters).
  const coefOf = (term: string) =>
    result.coefficients?.find(
      (k) => k.term === term || k.term === `${set} — ${term}` || k.term === `${term} (${set})`,
    );
  const param = (term: string): [string, string] => {
    const c = coefOf(term);
    return [num(c?.estimate), c ? ci(c.low, c.high) : ""];
  };
  const [Y, X] = [q(set), q(xName)];
  const logX = model.endsWith("logx");
  let what: string;
  switch (model) {
    case "michaelis-menten":
    case "hyperbola": {
      const [top, low] = model === "hyperbola" ? ["Bmax", "Kd"] : ["Vmax", "Km"];
      const [max, maxCi] = param(top);
      const [half, halfCi] = param(low);
      // Seq 970: a negative Vmax/Bmax is a falling curve — say so.
      const maxValue = coefOf(top)?.estimate;
      what =
        maxValue != null && maxValue < 0
          ? `${Y} falls toward a minimum of ${max} (the ${top}; ${maxCi}), and reaches half of it when ${X} is ${half} (the ${low}; ${halfCi}).`
          : `${Y} rises toward a maximum of ${max} (the ${top}; ${maxCi}), and reaches half of it when ${X} is ${half} (the ${low}; ${halfCi}).`;
      break;
    }
    case "exponential-growth": {
      const [time, range] = best("Doubling time");
      what = `${Y} doubles every ${time} units of ${X} (its doubling time; ${range}).`;
      break;
    }
    case "logistic-growth":
    case "gompertz-growth": {
      const [max, maxCi] = param("YM");
      // Seq 166: logistic growth reports its inflection point (Prism 11);
      // Gompertz has no such row, so its sentence stays as it was — and a
      // fit with no inflection row (a global fit, an old saved result)
      // says nothing about one instead of printing a dash.
      const hasInfl = model === "logistic-growth" && rows.some((r) => r.label === "Inflection point");
      const [infl, inflCi] = hasInfl ? best("Inflection point") : ["", ""];
      what = `${Y} grows from ${param("Y0")[0]} toward a maximum of ${max} (YM; ${maxCi}), in an S shape${model === "gompertz-growth" ? " whose steepest point comes early, at about 37% of the maximum" : ""}${infl ? ` — its steepest point (the inflection) is at ${X} = ${infl} (${inflCi}).` : "."}`;
      break;
    }
    case "two-phase-decay": {
      const [fast, fastCi] = best("Half-life (fast)");
      const [slow, slowCi] = best("Half-life (slow)");
      what = `${Y} falls toward a plateau of ${param("Plateau")[0]} in two phases: a fast one, ${param("PercentFast")[0]}% of the fall, with a half-life of ${fast} units of ${X} (${fastCi}), and a slow one with a half-life of ${slow} (${slowCi}).`;
      break;
    }
    case "one-phase-decay": {
      const [time, range] = best("Half-life");
      what = `${Y} falls toward a plateau of ${param("Plateau")[0]}, halving its distance to it every ${time} units of ${X} (its half-life; ${range}).`;
      break;
    }
    case "line": {
      const [slope, range] = param("Slope");
      what = `${Y} changes by ${slope} for each unit of ${X} (${range}).`;
      break;
    }
    case "semilog-line": {
      const [slope, range] = param("Slope");
      what = `${Y} changes in proportion to the logarithm of ${X}: by ${slope} for each unit of ln(${X}) (${range}).`;
      break;
    }
    case "quadratic":
    case "cubic":
      what = `A ${model === "quadratic" ? "second" : "third"}-order polynomial describes how ${Y} changes with ${X} (its coefficients below).`;
      break;
    default: {
      // Seq 970: only a single-sigmoid dose-response curve runs between
      // two plateaus with one midpoint. Every other model that reaches
      // here (polynomials, Gaussians, decays, two-site/biphasic curves
      // with two midpoints…) gets a plain naming sentence — the old
      // default claimed plateaus and an EC50 of "—" for all of them.
      const sigmoid =
        /^(sigmoidal-4pl|asymmetric-5pl|agonist-|inhibitor-|absolute-ic50)/.test(model) ||
        model === "boltzmann-sigmoid";
      if (!sigmoid) {
        what = `The ${q(modelLabel(model))} curve describes how ${Y} changes with ${X} (its parameters below).`;
        break;
      }
      // The midpoint: a derived row when the fit reports one, else the
      // fitted IC50/EC50/V50 parameter itself (the raw-X inhibitor
      // forms report no derived row). Sweep 167: an absolute-IC50
      // fit reports BOTH — its EC50 is the halfway point between
      // the plateaus, its IC50 is where Y = 50 in absolute units,
      // which is halfway only when the plateaus are 0 and 100.
      // The halfway sentence must name the EC50 there.
      const absoluteIc50 = model.startsWith("absolute-ic50");
      const mid = absoluteIc50
        ? "EC50"
        : row("IC50") >= 0
          ? "IC50"
          : row("EC50") >= 0
            ? "EC50"
            : coefOf("IC50")
              ? "IC50"
              : model === "boltzmann-sigmoid"
                ? "V50"
                : "EC50";
      const [at, range] = row(mid) >= 0 ? best(mid) : param(mid);
      // An ECF reported too: where the curve has come F % of the way.
      // The absolute IC50 is not an ECF — Y = 50 is not 50% of the
      // way between plateaus that are not 0/100 — so it gets its
      // own sentence below, never the "% of the way" one.
      const other = rows.find(
        (r) => /^(EC|IC)\d+$/.test(r.label) && r.label !== mid && !(absoluteIc50 && r.label === "IC50"),
      )?.label;
      const [otherAt, otherRange] = other ? best(other) : ["", ""];
      const [absAt, absRange] = absoluteIc50 && row("Absolute IC50") >= 0 ? best("Absolute IC50") : ["", ""];
      // A normalized curve's plateaus are 0 and 100 by construction — they
      // are not fitted parameters, so param("Bottom")/param("Top") read "—".
      const plateauValue = (term: string, fixed: number): number | undefined =>
        coefOf(term)?.estimate ?? (model.includes("normalized") ? fixed : undefined);
      const bottom = plateauValue("Bottom", 0);
      const top = plateauValue("Top", 100);
      // Seq 970: name the direction in plain words, from the curve's own
      // limits. Which plateau the curve starts at depends on the
      // parameterization: the 4PL/agonist forms start at Bottom when the
      // Hill slope is positive, the inhibitor forms (written with
      // (X − LogIC50)) start at Top when it is positive — a positive
      // Hill slope there is a FALLING curve. Boltzmann's Slope plays
      // the Hill role. Direction then follows start → end plateau, so
      // Bottom > Top fits read correctly too. The ECF wording follows
      // the same direction, not the EC/IC label alone.
      const hill = coefOf("Hill slope")?.estimate ?? coefOf("Slope")?.estimate;
      const inhibitor = model.startsWith("inhibitor-");
      const startsAtBottom = inhibitor ? hill != null && hill < 0 : hill == null || hill > 0;
      const [start, end] = startsAtBottom ? [bottom, top] : [top, bottom];
      const falling = start != null && end != null && start !== end ? end < start : inhibitor;
      what =
        `${Y} ${falling ? "falls" : "rises"} from a plateau of ${num(start)} to a plateau of ${num(end)} as ${X} increases, and is halfway between them ` +
        `${logX ? "at a concentration of" : `when ${X} is`} ${at} (the ${mid}; ${range}).` +
        (other
          ? ` It has ${falling ? "fallen" : "come"} ${other.slice(2)}% of the way at ${otherAt} (the ${other}; ${otherRange}).`
          : "") +
        (absAt && absAt !== "—"
          ? ` It reaches 50 in absolute units ${logX ? "at a concentration of" : `when ${X} is`} ${absAt} (the absolute IC50${absRange ? `; ${absRange}` : ""}).`
          : "");
    }
  }
  const r2 = rows[row("R squared")]?.values?.[i];
  const left = (result.curveOutliers ?? []).filter((o) => o.set === set).length;
  return (
    `${what} The curve accounts for ${percent(r2)} of the variation in ${Y} (R²).` +
    (left ? ` ROUT left out ${left} outlier${left > 1 ? "s" : ""}.` : "")
  );
}
