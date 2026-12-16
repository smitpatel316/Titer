// Multifactor ANOVA (N-way ANOVA) on a Multiple Variables table: one numeric
// response column against 1–5 categorical factor columns, fit on the complete
// rows. Prism 11's Multifactor ANOVA (Pro; licence-blocked, built from the
// docs): one unified analysis for one-way through N-way designs, testing the
// main effects and every two- and three-way interaction — never a four-way or
// higher one — ordinary (non-repeated measures) only. Type III sums of
// squares, like the two/three-way ANOVAs: sum-to-zero contrasts + drop1 over
// the full scope, with each term's F/Df/P/SS pulled out by matching drop1's row
// names (never by assumed row index). Post-hoc on one chosen term reuses the
// pooled-MSE technique from the three-way ANOVA's runPosthoc: Tukey against
// the studentized range, Dunnett against the largest t (its weights from the
// term cells' sizes), the rest from the raw pooled t's P — Bonferroni,
// Šídák and Holm–Šídák adjusted in TypeScript, the FDR approach likewise.
// No TukeyHSD call.
import type { AnalysisOutcome, ComparisonRow, MultifactorAnovaParams } from "../types";
import { FDR_METHODS, MULTIFACTOR_MAX_FACTORS, MULTIFACTOR_POSTHOCS, fdrQError } from "../types";
import { canonicalLevelOf, levelsOf, type Column } from "../../lib/dataset";
import {
  adjustFdrPValues,
  adjustPValues,
  ciRows,
  dataGroups,
  describe,
  identical,
  missingColumn,
  pairIndices,
  pRow,
  R_EFFECT_CI,
  R_PTUKEY,
  rStr,
  rVec,
  stableMeanDiff,
  type FdrMethod,
} from "../column/base";
import { R_MAXIMUM_T } from "../column/anova";
import { labelPredictorError } from "./predictors";
import { evalNamedVector } from "../webr";
import { mean } from "../../lib/summary";

/** The cell's text, trimmed — undefined when blank (or excluded). */
const textOf = (cell: string | null | undefined): string | undefined => {
  const t = cell?.trim();
  return t ? t : undefined;
};


/** One tested term: its factors (by index into the factor list), its display
 *  label ("Treatment:Time") and its R term ("F1:F2"). */
interface Term {
  indices: number[];
  label: string;
  rTerm: string;
}

/** The terms Prism tests: every main effect and every two- and three-way
 *  interaction — never a four-way or higher one. In term order: mains in
 *  factor order, then two-way, then three-way (each lexicographic by factor). */
function termsOf(factors: string[]): Term[] {
  const out: Term[] = [];
  const maxOrder = Math.min(3, factors.length);
  for (let order = 1; order <= maxOrder; order++) {
    const pick = (start: number, chosen: number[]) => {
      if (chosen.length === order) {
        out.push({
          indices: [...chosen],
          label: chosen.map((i) => factors[i]).join(":"),
          rTerm: chosen.map((i) => `F${i + 1}`).join(":"),
        });
        return;
      }
      for (let i = start; i < factors.length; i++) {
        chosen.push(i);
        pick(i + 1, chosen);
        chosen.pop();
      }
    };
    pick(0, []);
  }
  return out;
}

/** The cell means of one term: one entry per level (or level combination),
 *  with the values behind it and its result-table label. */
interface TermCell {
  label: string;
  values: number[];
}

/** A term cell's comparison-table label: the level for a main effect,
 *  "level (level)" for a two-way term, "level (level, level)" beyond. The
 *  wizard's Dunnett control choices use the same words. */
export function multifactorCellLabel(combo: string[]): string {
  return combo.length === 1
    ? combo[0]
    : combo.length === 2
      ? `${combo[0]} (${combo[1]})`
      : `${combo[0]} (${combo.slice(1).join(", ")})`;
}

function termCells(term: Term, rows: { values: number[]; at: (string | undefined)[][] }): TermCell[] {
  const byKey = new Map<string, TermCell>();
  const keyAndLabel = (combo: string[]): [string, string] => [combo.join("\n"), multifactorCellLabel(combo)];
  rows.values.forEach((v, k) => {
    const combo = term.indices.map((i) => rows.at[k][i]!);
    const [key, label] = keyAndLabel(combo);
    const cell = byKey.get(key) ?? { label, values: [] };
    cell.values.push(v);
    byKey.set(key, cell);
  });
  // First-seen order: the factor levels in table order, nested factor by factor.
  return [...byKey.values()];
}

/** The FDR approach's heading (shared wording with the other ANOVAs). */
const FDR_LABEL: Record<FdrMethod, string> = {
  bh: "Benjamini-Hochberg",
  bky: "Benjamini-Krieger-Yekutieli (two-stage)",
  by: "Benjamini-Yekutieli",
};
const fdrLabel = (method: FdrMethod, q: number) => `FDR approach (${FDR_LABEL[method]}, Q = ${q}%)`;

/** A sample variance (n − 1), for Games-Howell's per-pair Welch statistics.
 *  Double-centered, as in the three-way ANOVA: the shift by values[0] is
 *  exact by Sterbenz, so the variance is relative to the spread, not to a
 *  large common offset. Module-local, used only by the GH branch below. */
const variance = (values: number[]) => {
  const centered = values.map((v) => v - values[0]);
  const m = mean(centered);
  return centered.reduce((s, v) => s + (v - m) ** 2, 0) / (values.length - 1);
};

async function runPosthoc(
  cells: TermCell[],
  method: MultifactorAnovaParams["posthoc"],
  mse: number,
  dfResid: number,
  controlLabel?: string,
  fdr?: { method: FdrMethod; q: number },
): Promise<ComparisonRow[] | { error: string } | undefined> {
  let control = -1;
  if (method === "dunnett") {
    // Low#188: distinct cells can share one label (e.g. ["A","B) (C"] and
    // ["A (B)","C"] both label "A (B) (C)") — never silently pick the first.
    const exact = cells.flatMap((c, i) => (c.label === controlLabel ? [i] : []));
    if (exact.length > 1) {
      return {
        error:
          `The control \u201c${controlLabel ?? ""}\u201d is ambiguous: ${exact.length} different cells share that label ` +
          `(${cells[exact[0]].label}) \u2014 rename the levels so every cell has a distinct label, then choose the control again.`,
      };
    }
    control = exact[0] ?? -1;
    if (control < 0 && controlLabel !== undefined) {
      // A saved control may spell a pooled-away case variant ("a" for the
      // canonical "A", incl. combination labels; Low#249/Low#256): resolve
      // it against the canonical cell labels, but only when the match is unique.
      const wanted = controlLabel.trim().toLowerCase();
      const matches = cells.flatMap((c, i) => (c.label.trim().toLowerCase() === wanted ? [i] : []));
      if (matches.length === 1) control = matches[0];
      else if (matches.length > 1) {
        return {
          error:
            `The control \u201c${controlLabel}\u201d is ambiguous: ${matches.length} different cells share that label ` +
            `(${cells[matches[0]].label}) \u2014 rename the levels so every cell has a distinct label, then choose the control again.`,
        };
      }
    }
    if (control < 0) {
      return {
        error:
          `“${controlLabel ?? ""}” is not one of the term's means — choose one of: ` +
          `${cells.map((c) => c.label).join(", ")}.`,
      };
    }
  }
  // Games-Howell (seq 181 remainder): each pair on its two cells' own
  // variances, the three-way ANOVA's stability rule — a cell compared needs
  // 2 values or more that vary. Tiny cells (n = 2, one degree of freedom for
  // the variance) still compute: that is the method's stated territory, and
  // the Welch df carries the uncertainty instead of a refusal inventing a
  // minimum the sibling ANOVAs do not impose.
  const pairIdx: [number, number][] =
    method === "dunnett"
      ? cells.map((_, i): [number, number] => [i, control]).filter(([i]) => i !== control)
      : pairIndices(cells.length);
  if (method === "games-howell" && pairIdx.length) {
    const compared = cells.filter((_, idx) => pairIdx.some(([i, j]) => i === idx || j === idx));
    if (compared.some((c) => c.values.length < 2 || identical(c.values))) {
      return {
        error:
          "Games-Howell compares each cell on its own scatter: every cell compared needs 2 values or more that vary.",
      };
    }
  }
  const pairs = pairIdx.map(([i, j]) => {
    const vi = cells[i].values;
    const vj = cells[j].values;
    // Centered on vi[0] where that shift is exact for both groups (the
    // raw mean difference loses the difference at large offsets and
    // overflows between opposite-sign extremes); where vi[0] is far
    // from vj the shift erases vj (A=[-1e90,1e90], B=[1,3] read diff 0,
    // not -2), so stableMeanDiff falls back to each group's own
    // centering reassembled with compensation.
    const diff = stableMeanDiff(vi, vj);
    if (method === "games-howell") {
      const va = variance(vi) / vi.length;
      const vb = variance(vj) / vj.length;
      const se = Math.sqrt(va + vb);
      // Welch df in scale-invariant ratio form (sweep 129): va²/vb²
      // overflow (Y×1e120) or underflow (Y×1e-120) to Inf/0, so the
      // textbook form read Inf/Inf or 0/0 = NaN and blanked the P —
      // the scaled-cells rescue does not engage at those magnitudes
      // (the raw MSE is still representable there).
      const r = va / (va + vb);
      const df = 1 / (r * r / (vi.length - 1) + (1 - r) * (1 - r) / (vj.length - 1));
      return { label1: cells[i].label, label2: cells[j].label, diff, t: diff / se, i, j, df };
    }
    const t = diff / Math.sqrt(mse * (1 / vi.length + 1 / vj.length));
    return { label1: cells[i].label, label2: cells[j].label, diff, t, i, j, df: dfResid };
  });
  if (pairs.length === 0) return undefined;
  const m = pairs.length;
  // Dunnett's weights (Dunnett, 1955): l_i = √(n_i / (n_i + n_control)) for
  // each compared cell, in pair order.
  const dunnettL = () =>
    pairs.map((c) => {
      const ni = cells[c.i].values.length;
      const nc = cells[control].values.length;
      return Math.sqrt(ni / (ni + nc));
    });
  const rCode =
    method === "games-howell"
      ? `${R_PTUKEY};c(${pairs.map((c, k) => `p${k}=ptk(${Math.abs(c.t) * Math.SQRT2},${cells.length},${c.df})`).join(",")})`
      : method === "tukey"
        ? `${R_PTUKEY};c(${pairs.map((c, k) => `p${k}=ptk(${Math.abs(c.t) * Math.SQRT2},${cells.length},${dfResid})`).join(",")})`
      : method === "dunnett"
        ? `${R_MAXIMUM_T};l<-c(${dunnettL().join(",")});c(${pairs.map((c, k) => `p${k}=dun(${c.t},l,${dfResid})`).join(",")})`
        : `c(${pairs.map((c, k) => `p${k}=2*pt(${-Math.abs(c.t)},${dfResid})`).join(",")})`;
  const v = await evalNamedVector(rCode);
  const raw = pairs.map((_, k) => v[`p${k}`] ?? null);
  let rows: ComparisonRow[] = pairs.map((c, k) => ({
    group1: c.label1,
    group2: c.label2,
    diff: c.diff,
    p: raw[k],
  }));
  if (method === "bonferroni") {
    rows = rows.map((r) => ({ ...r, p: r.p === null ? null : Math.min(1, m * r.p) }));
  } else if (method === "sidak" || method === "holm-sidak") {
    const adjusted = adjustPValues(raw, method);
    rows = rows.map((r, k) => ({ ...r, p: adjusted[k] }));
  } else if (method === "fdr" && fdr) {
    const adjusted = adjustFdrPValues(raw, fdr.method, fdr.q);
    rows = rows.map((r, k) => ({
      ...r,
      p: adjusted[k],
      rawP: raw[k],
      significant: adjusted[k] !== null && adjusted[k] < fdr.q / 100,
    }));
  }
  return rows;
}

/** The terms Prism tests for these factors, as labels ("Treatment",
 *  "Treatment:Time", "Treatment:Time:Genotype") — the wizard's post-hoc-term
 *  options, in the same order the runner tests them. */
export function multifactorTerms(factors: string[]): string[] {
  return termsOf(factors).map((t) => t.label);
}

export async function runMultifactorAnova(
  columns: Column[],
  params: MultifactorAnovaParams | undefined,
): Promise<AnalysisOutcome> {
  const byName = new Map(columns.map((c) => [c.name, c]));
  const numeric = dataGroups(columns);
  const responseName = params?.response;
  const response = responseName === undefined ? numeric[0] : byName.get(responseName);
  if (responseName !== undefined && response === undefined) return { error: missingColumn(responseName) };
  if (!response) {
    return { error: "Multifactor ANOVA needs a numeric response column — this table has no column with numbers." };
  }
  if (response.values.length === 0) {
    return { error: `“${response.name}” holds no numbers — pick a response variable with values.` };
  }

  // The factors: named, or every other column with at least two levels.
  const named = params?.factors;
  let factorNames: string[];
  if (named !== undefined && named.length > 0) {
    const missing = named.find((n) => !byName.has(n));
    if (missing !== undefined) return { error: missingColumn(missing) };
    // A label never enters as a factor (seq 379): refused by name, like a
    // label predictor in regression.
    const labelFactor = named.find((n) => byName.get(n)?.variableType === "label");
    if (labelFactor !== undefined) return { error: labelPredictorError(labelFactor, "factor") };
    if (named.includes(response.name)) {
      return { error: `“${response.name}” is the response — it can't also be a factor.` };
    }
    factorNames = [...new Set(named)];
  } else {
    // The default set never auto-picks a label either: a label column's
    // texts are levels, so without this guard it would be picked as a
    // factor on any table where it is the only other levelled column.
    factorNames = columns
      .filter((c) => c !== response && c.variableType !== "label" && levelsOf(c).length >= 2)
      .map((c) => c.name);
  }
  if (factorNames.length === 0) {
    return {
      error:
        "Multifactor ANOVA needs at least one factor — a column with two or more levels. " +
        "Add a grouping column (text levels, or numeric codes) and try again.",
    };
  }
  if (factorNames.length > MULTIFACTOR_MAX_FACTORS) {
    return {
      error:
        `Multifactor ANOVA takes at most ${MULTIFACTOR_MAX_FACTORS} factors — ${factorNames.length} were chosen. ` +
        "Drop a factor and try again.",
    };
  }
  const factors = factorNames.map((n) => byName.get(n)!);
  const levels = factors.map((f) => levelsOf(f));
  const thin = factorNames.find((_, i) => levels[i].length < 2);
  if (thin !== undefined) {
    return { error: `“${thin}” has only one level — every factor needs at least two levels.` };
  }

  // Complete cases: the rows where the response has a value and every factor
  // has a level (Prism omits the other rows). `at[k][i]` is row k's level of
  // factor i.
  const rowCount = response.byRow.length;
  const values: number[] = [];
  const at: (string | undefined)[][] = [];
  let dropped = 0;
  for (let r = 0; r < rowCount; r++) {
    const v = response.byRow[r];
    // Canonical level names (seq 359): a case-variant spelling pools into
    // the level `levels` shows, so the combination check and the R factor
    // see one level per group, not one per spelling.
    const rowLevels = factors.map((f, i) => canonicalLevelOf(levels[i], textOf(f.cells[r])));
    if (v == null || rowLevels.some((l) => l === undefined)) {
      dropped++;
      continue;
    }
    values.push(v);
    at.push(rowLevels as string[]);
  }
  if (values.length === 0) {
    return {
      error:
        "No row has both a response value and a level for every factor — enter values, or pick factors the rows have levels for.",
    };
  }
  // Scale-invariant constancy: sd() underflows to 0 at 1e-308 magnitudes,
  // which refused perfectly varying tiny responses as "constant".
  if (values.every((v) => v === values[0])) {
    return {
      error:
        `“${response.name}” is constant on the complete rows — Multifactor ANOVA cannot fit a model when the response ` +
        `variable has no variation. Enter values that vary and try again.`,
    };
  }

  const terms = termsOf(factorNames);
  // An empty combination of a tested term's levels makes that term
  // inestimable in R (NA rows) — refuse it up front, naming the first empty
  // combination.
  for (const term of terms) {
    const seen = new Set(at.map((row) => term.indices.map((i) => row[i]!).join("\n")));
    const missing = cartesian(term.indices.map((i) => levels[i])).find((combo) => !seen.has(combo.join("\n")));
    if (missing) {
      return {
        error:
          `Every combination of the factors in each tested term needs at least one value. ` +
          `${missing.map((l, k) => `${factorNames[term.indices[k]]} ${l}`).join(" × ")} has no values.`,
      };
    }
  }
  // The ^3 model's rank: 1 + the terms' degrees of freedom. (The empty-cell
  // check above keeps the design matrix at full rank, so this is exact.)
  const rank = 1 + terms.reduce((sum, t) => sum + t.indices.reduce((p, i) => p * (levels[i].length - 1), 1), 0);
  const dfResid = values.length - rank;
  if (dfResid < 1) {
    return {
      error:
        "Each combination needs replicates (or the design needs more rows) — there are no residual degrees of freedom.",
    };
  }

  const posthoc = params?.posthoc ?? "none";
  // The runner offers the pooled-MSE suite in MULTIFACTOR_POSTHOCS — refuse
  // anything else (a saved file naming another family's posthoc) rather than
  // silently running it under a wrong label.
  if (!(MULTIFACTOR_POSTHOCS as readonly string[]).includes(posthoc)) {
    return {
      error:
        `“${posthoc}” multiple comparisons are not available for multifactor ANOVA — ` +
        `choose Tukey, Bonferroni, Šídák, Holm–Šídák, Fisher's LSD, Dunnett, Games-Howell or the FDR approach.`,
    };
  }
  if (posthoc === "fdr") {
    if (params?.fdrMethod !== undefined && !(FDR_METHODS as readonly string[]).includes(params.fdrMethod)) {
      return {
        error: `“${params.fdrMethod}” is not an FDR method — choose Benjamini-Hochberg, Benjamini-Krieger-Yekutieli or Benjamini-Yekutieli.`,
      };
    }
    const qError = params?.fdrQ === undefined ? undefined : fdrQError(params.fdrQ);
    if (qError) return { error: qError };
  }
  const posthocTerm: Term | undefined =
    posthoc === "none"
      ? undefined
      : params?.posthocTerm === undefined
        ? terms[0]
        : terms.find((t) => t.label === params.posthocTerm);
  if (posthoc !== "none" && posthocTerm === undefined) {
    return {
      error:
        `“${params?.posthocTerm}” is not one of this analysis's terms — choose one of: ` +
        `${terms.map((t) => t.label).join(", ")}.`,
    };
  }

  const rFactor = (i: number) => `factor(c(${at.map((row) => rStr(row[i]!)).join(",")}))`;
  // Extreme magnitudes only: center and divide the response by its max
  // magnitude so drop1's sums of squares neither overflow nor underflow;
  // SS, mse and sstot below are ×sc² back (NA — blank, never left scaled —
  // when sc² itself overflows/underflows, with the scaled `…SSSc`/
  // `sstotSc` copies kept for the eta² ratios). At ordinary magnitudes
  // the response runs raw, exactly as before (centering shifts last-digit
  // rounding in drop1's RSS differences, which the reference fixtures pin).
  const setup = `v<-${rVec(values)};vc<-v-mean(v);sc<-max(abs(vc));if(sc>1e100||(sc>0&&sc<1e-100))v<-vc/sc else sc<-1;sc2<-if(is.finite(sc^2)&&sc^2>0)sc^2 else NA;${factors.map((_, i) => `F${i + 1}<-${rFactor(i)}`).join(";")}`;
  const formula = factors.length === 1 ? "v~F1" : `v~(${factors.map((_, i) => `F${i + 1}`).join("+")})^3`;
  // Type III sums of squares (matches GraphPad Prism on unbalanced designs; on
  // balanced designs Type I = II = III, so nothing changes there). Base-R recipe:
  // sum-to-zero contrasts on the factors + drop1 over the full scope. Contrasts are
  // set on the factor objects (NOT global options()) so no other analysis is affected.
  // Each term is pulled out by matching drop1's row names — drop1 returns one row
  // per term in formula order ("<none>", then the terms). "Sum of Sq" is the
  // term's Type III sum of squares (the rise in RSS when it is dropped).
  // Partial eta squared's 95% CI (seq 392) comes from the same helper the
  // sibling ANOVAs use (`etaCI`, N = total observations), computed per term
  // from its matched F and Df — never by assumed row index. A null/non-finite
  // F gives a null CI: etaCI returns c(NA, NA) for it, and evalNamedVector
  // maps NA to null.
  const keyOf = (term: string) => term.replace(/:/g, "");
  const pick = (term: string, col: string) => `a$${col}[match("${term}",rn)]`;
  const rCode =
    `${R_EFFECT_CI};${setup};${factors.map((_, i) => `contrasts(F${i + 1})<-"contr.sum"`).join(";")};` +
    `f<-aov(${formula});a<-drop1(f,~.,test="F");dfr<-df.residual(f);mse<-deviance(f)/dfr;rn<-rownames(a);` +
    `sstot<-sum((v-mean(v))^2);` +
    `${terms
      .map(
        (t) =>
          `ec${keyOf(t.rTerm)}<-etaCI(${pick(t.rTerm, '"F value"')},${pick(t.rTerm, "Df")},dfr,length(v))`,
      )
      .join(";")};` +
    `c(${terms
      .map(
        (t) =>
          `${keyOf(t.rTerm)}F=${pick(t.rTerm, '"F value"')},${keyOf(t.rTerm)}Df=${pick(t.rTerm, "Df")},` +
          `${keyOf(t.rTerm)}P=${pick(t.rTerm, '"Pr(>F)"')},${keyOf(t.rTerm)}SS=${pick(t.rTerm, '"Sum of Sq"')}*sc2,${keyOf(t.rTerm)}SSSc=${pick(t.rTerm, '"Sum of Sq"')},` +
          `${keyOf(t.rTerm)}Lo=ec${keyOf(t.rTerm)}[1],${keyOf(t.rTerm)}Hi=ec${keyOf(t.rTerm)}[2]`,
      )
      .join(",")},dfResid=dfr,mse=if(is.finite(sc2))mse*sc2 else NA,mseS=mse,vscale=sc,sstot=sstot*sc2,sstotSc=sstot)`;

  const v = await evalNamedVector(rCode);
  // Ratios from the scaled SS throughout (the raw SS/sstot are NA where
  // sc² overflowed/underflowed; at ordinary magnitudes scaled = raw).
  const ssResid =
    v.mseS != null && v.dfResid != null ? v.mseS * v.dfResid : v.mse != null && v.dfResid != null ? v.mse * v.dfResid : null;
  const sstot = v.sstotSc ?? v.sstot;
  const effect = (term: Term) => {
    // drop1's Sum of Sq is an RSS difference: mathematically >= 0, so a
    // negative value is rounding dust (centering the response shifts
    // which terms land on -1e-16 rather than exact 0) — clamp it, or
    // eta/partial go tiny-negative and Cohen's f sqrt()s a negative.
    const ssRaw = v[`${keyOf(term.rTerm)}SSSc`] ?? v[`${keyOf(term.rTerm)}SS`] ?? null;
    const ss = ssRaw != null && ssRaw < 0 ? 0 : ssRaw;
    const partial = ss != null && ssResid != null ? ss / (ss + ssResid) : null;
    const eta = ss != null && sstot != null && sstot !== 0 ? ss / sstot : null;
    // Prism's Source of Variation Summary, per term (seq 389): % of total
    // variation = 100 × eta squared; Cohen's f = √(partial / (1 − partial)),
    // the same formula effectSizeRow uses — null when partial is null, 1
    // (a perfect fit has no error term to scale against), or non-finite.
    const pctTotal = eta != null ? 100 * eta : null;
    const cohensF =
      partial == null || !Number.isFinite(partial) || partial >= 1 ? null : Math.sqrt(partial / (1 - partial));
    // Omega squared / partial omega squared (Hays, 1994; Lakens, 2013): the
    // Type III SS with the chance-expected share (df·MSE) removed — as
    // computed, never clipped. The partial value's 95% CI reuses the
    // partial eta bounds below (population partial ω² = partial η²,
    // Steiger 2004 Eqs. 13/16); the total value has no CI here — it
    // depends on the other terms' noncentralities.
    // Scaled quantities throughout (sweep 128): `ss`, `ssResid` and
    // `sstot` are the scaled copies, so the MSE must be the scaled one
    // too — the raw `v.mse`/`v.sstot` are ×sc² (or NA when sc² itself is
    // unrepresentable), which mixed scales and broke omega at extreme
    // magnitudes while every sibling ANOVA stayed scale-consistent.
    const dfTerm = v[`${keyOf(term.rTerm)}Df`] ?? null;
    const mseS = v.mseS ?? v.mse;
    const adjSS = ss != null && dfTerm != null && mseS != null ? ss - dfTerm * mseS : null;
    const omega =
      adjSS != null && sstot != null && mseS != null && sstot + mseS > 0
        ? adjSS / (sstot + mseS)
        : null;
    const partialOmega =
      adjSS != null && ssResid != null && ss != null && mseS != null && ss + ssResid + mseS > 0
        ? adjSS / (ss + ssResid + mseS)
        : null;
    return [
      { label: `${term.label} F`, value: v[`${keyOf(term.rTerm)}F`] ?? null },
      { label: `${term.label} DFn`, value: v[`${keyOf(term.rTerm)}Df`] ?? null },
      pRow(`${term.label} P value`, v[`${keyOf(term.rTerm)}P`] ?? null),
      ...(params?.effectSizes === false
        ? []
        : [
            { label: `${term.label} % of total variation`, value: pctTotal },
            { label: `${term.label} eta squared`, value: eta },
            { label: `${term.label} partial eta squared`, value: partial },
            { label: `${term.label} omega squared`, value: omega },
            { label: `${term.label} partial omega squared`, value: partialOmega },
            // Partial eta squared's 95% CI (seq 392), flat rows in the same stats
            // table — the same label style the sibling ANOVAs' ciRows use.
            ...ciRows(
              "two-sided",
              v[`${keyOf(term.rTerm)}Lo`] ?? null,
              v[`${keyOf(term.rTerm)}Hi`] ?? null,
              `${term.label} partial eta squared `,
            ),
            // Partial omega squared's 95% CI: the same λ bounds (see the
            // omega note above) under its own label.
            ...ciRows(
              "two-sided",
              v[`${keyOf(term.rTerm)}Lo`] ?? null,
              v[`${keyOf(term.rTerm)}Hi`] ?? null,
              `${term.label} partial omega squared `,
            ),
            { label: `${term.label} Cohen's f`, value: cohensF },
          ]),
    ];
  };
  const stats = [...terms.flatMap(effect), { label: "DFd (residual)", value: v.dfResid ?? null }];

  // Descriptives of every full cell (all factors), in first-seen order.
  const cellKey = (row: (string | undefined)[]) => row.map((l) => l!).join("\n");
  const cellOrder: string[] = [];
  const cellValues = new Map<string, number[]>();
  const cellLabel = new Map<string, string>();
  at.forEach((row, k) => {
    const key = cellKey(row);
    if (!cellValues.has(key)) {
      cellOrder.push(key);
      cellValues.set(key, []);
      cellLabel.set(key, factorNames.map((f, i) => `${f} = ${row[i]}`).join(", "));
    }
    cellValues.get(key)!.push(values[k]);
  });
  const { groups } = await describe(
    cellOrder.map((key) => ({ name: cellLabel.get(key)!, values: cellValues.get(key)! })),
  );

  const cells = posthocTerm ? termCells(posthocTerm, { values, at }) : [];
  // At extremes where the raw mse is unrepresentable, run on scaled cells
  // with the scaled mse (t/P unchanged) and multiply differences back.
  // The restored mse can round to 0 rather than NA (mseS > 0 but
  // mseS × sc² underflows) — selecting that 0 gave zero standard errors
  // and Infinity t's, so the scaled path also takes mse === 0 when the
  // scaled mse is positive. Cells are centered on one shared origin
  // before dividing (the fit centers by the grand mean; differences are
  // shift-invariant and the shift is exact for clustered values).
  const mfVscale = v.vscale ?? 1;
  const mfScaled = (v.mse == null || v.mse === 0) && v.mseS != null && v.mseS > 0 && mfVscale !== 1;
  const mfOrigin = cells[0]?.values[0] ?? 0;
  const comparisonsRaw =
    posthoc === "none" || !posthocTerm
      ? undefined
      : await runPosthoc(
          mfScaled ? cells.map((c) => ({ ...c, values: c.values.map((x) => (x - mfOrigin) / mfVscale) })) : cells,
          posthoc,
          mfScaled ? v.mseS! : (v.mse ?? NaN),
          v.dfResid ?? NaN,
          params?.control,
          posthoc === "fdr" ? { method: params?.fdrMethod ?? "bh", q: params?.fdrQ ?? 5 } : undefined,
        );
  if (comparisonsRaw && "error" in comparisonsRaw) return comparisonsRaw;
  const comparisons =
    comparisonsRaw && mfScaled
      ? comparisonsRaw.map((c) => ({ ...c, diff: c.diff == null ? c.diff : c.diff * mfVscale }))
      : comparisonsRaw;
  const methodLabel =
    posthoc === "tukey"
      ? "Tukey's"
      : posthoc === "bonferroni"
        ? "Bonferroni-corrected"
        : posthoc === "sidak"
          ? "Šídák-corrected"
          : posthoc === "holm-sidak"
            ? "Holm–Šídák"
            : posthoc === "lsd"
              ? "Fisher's LSD (uncorrected)"
              : posthoc === "dunnett"
                ? `Dunnett's (vs. ${params?.control})`
                : posthoc === "games-howell"
                  ? "Games-Howell"
                : fdrLabel(params?.fdrMethod ?? "bh", params?.fdrQ ?? 5);
  const cellCount = cellOrder.length;
  const tested =
    factors.length === 1
      ? "Tests the main effect"
      : factors.length === 2
        ? "Tests the main effects and the two-way interaction"
        : factors.length === 3
          ? "Tests the main effects and every two- and three-way interaction"
          : "Tests the main effects and every two- and three-way interaction (no four-way or higher interaction is tested)";
  const notes =
    `Response “${response.name}” by ${factorNames.map((f, i) => `${f} (${levels[i].join(", ")})`).join("; ")}. ` +
    `${tested}; assumes normal distributions with equal variances (Type III sums of squares). ` +
    `${values.length} complete rows in ${cellCount} cells` +
    (dropped > 0 ? `; ${dropped} row${dropped === 1 ? "" : "s"} left out (missing response or factor)` : "") +
    "." +
    (posthoc === "none" || !posthocTerm ? "" : ` Multiple comparisons follow the ${posthocTerm.label} term.`) +
    (posthoc === "fdr" && comparisons
      ? (() => {
          const q = (params?.fdrQ ?? 5) / 100;
          const discoveries = comparisons.filter((c) => c.p != null && c.p < q).length;
          return (
            ` ${fdrLabel(params?.fdrMethod ?? "bh", params?.fdrQ ?? 5)}: ${discoveries} of ${comparisons.length} ` +
            `comparison${comparisons.length === 1 ? " is" : "s are"} discoveries (adjusted P < ${q}). ` +
            "The P values are FDR-adjusted."
          );
        })()
      : "");
  return {
    testType: "multifactor-anova",
    subtitle: "Multifactor ANOVA",
    stats,
    groups,
    notes,
    comparisons,
    comparisonsLabel: comparisons?.length
      ? `${methodLabel} multiple comparisons test ` +
        `(${posthocTerm!.label} ${posthocTerm!.label.includes(":") ? "cell means" : "means"})`
      : undefined,
    ...(posthoc === "fdr" && comparisons ? { comparisonsQValues: true } : {}),
  };
}

/** The Cartesian product of the level lists, in order. */
function cartesian(lists: string[][]): string[][] {
  return lists.reduce<string[][]>((acc, list) => acc.flatMap((combo) => list.map((l) => [...combo, l])), [[]]);
}
