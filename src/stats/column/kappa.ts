// Kappa coefficients for categorical agreement — Cohen's kappa for two
// raters and Fleiss' kappa for three or more (one column per rater, one
// row per subject; ratings are the cells' text, so numeric codes and
// text labels both work). Pure TypeScript, no R (the bland-altman.ts
// pattern).
//
// Cohen's kappa (Cohen 1960): κ = (Po − Pe)/(1 − Pe) from the joint
// proportions, Po the observed agreement, Pe the agreement expected
// from the two raters' own marginal totals. Its standard error is the
// delta-method (multinomial) variance: with p the cell proportions,
// P/Q the marginals, g_ab = ∂κ/∂p_ab = [δ_ab(1−Pe) − (Q_a+P_b)(1−Po)]/
// (1−Pe)², Var(κ̂) = [Σ p·g² − (Σ p·g)²]/N. (Checked against simulation
// in this lane's development: empirical SD / mean SE ≈ 1.00–1.02.)
//
// Fleiss' kappa (Fleiss 1971): the same chance correction on the mean
// pairwise agreement P̄ over subjects, Pe from the overall category
// proportions. Its standard error is the delete-one-subject jackknife
// (subjects are the independent units), likewise simulation-checked
// (empirical SD / mean jackknife SE ≈ 0.99–1.00).
//
// Both report a 95% Wald interval clipped to [−1, 1] and a z test of
// κ = 0. Weighted kappa (ordinal categories) is not offered yet — the
// report note says so rather than silently treating ordered ratings as
// nominal beyond this unweighted form.
import type { AnalysisOutcome, Column, StatRow } from "../types";
import { describe } from "./base";
import { normalCdf } from "../distributions";

const Z95 = 1.959963984540054;

export interface KappaResult {
  kappa: number;
  /** Large-sample (delta-method / jackknife) standard error; null when undefined (Pe = 1). */
  se: number | null;
  lo: number | null;
  hi: number | null;
  z: number | null;
  /** Two-sided P for κ = 0 (z test). */
  p: number | null;
}

function kappaInference(kappa: number, se: number | null): KappaResult {
  if (se === null || !Number.isFinite(se)) return { kappa, se: null, lo: null, hi: null, z: null, p: null };
  const lo = Math.max(-1, kappa - Z95 * se);
  const hi = Math.min(1, kappa + Z95 * se);
  if (se === 0) return { kappa, se, lo, hi, z: null, p: null };
  const z = kappa / se;
  return { kappa, se, lo, hi, z, p: 2 * (1 - normalCdf(Math.abs(z))) };
}

export interface CohenKappaStats extends KappaResult {
  n: number;
  po: number;
  pe: number;
}

/** Cohen's kappa from a square category × category count table. */
export function computeCohenKappa(counts: number[][]): CohenKappaStats {
  const q = counts.length;
  const n = counts.reduce((s, r) => s + r.reduce((a, v) => a + v, 0), 0);
  const p = counts.map((r) => r.map((v) => (n > 0 ? v / n : 0)));
  const rowMarg = p.map((r) => r.reduce((a, v) => a + v, 0));
  const colMarg = Array.from({ length: q }, (_, j) => p.reduce((s, r) => s + r[j], 0));
  const po = p.reduce((s, r, i) => s + r[i], 0);
  const pe = rowMarg.reduce((s, v, i) => s + v * colMarg[i], 0);
  if (n === 0 || pe >= 1) {
    // Degenerate: Pe = 1 means every rating fell in one category on both
    // sides — agreement is complete (Po = 1) but the chance correction is
    // 0/0. Report κ = 1 (Po = 1) or 0 with no inference, and let the
    // runner's note say why no interval is shown.
    return { n, po, pe, ...kappaInference(po >= 1 ? 1 : 0, null) };
  }
  const kappa = (po - pe) / (1 - pe);
  let eg = 0;
  let eg2 = 0;
  for (let a = 0; a < q; a++) {
    for (let b = 0; b < q; b++) {
      const g = (((a === b ? 1 : 0) * (1 - pe) - (colMarg[a] + rowMarg[b]) * (1 - po)) / (1 - pe) ** 2);
      eg += p[a][b] * g;
      eg2 += p[a][b] * g * g;
    }
  }
  const variance = Math.max(0, (eg2 - eg * eg) / n);
  return { n, po, pe, ...kappaInference(kappa, Math.sqrt(variance)) };
}

export interface FleissKappaStats extends KappaResult {
  nSubjects: number;
  nRaters: number;
  pBar: number;
  pe: number;
}

/** Fleiss' kappa from per-subject category counts (each row sums to the
 *  same number of raters). The SE is the delete-one-subject jackknife. */
export function computeFleissKappa(countsBySubject: number[][]): FleissKappaStats {
  const nSubjects = countsBySubject.length;
  const nRaters = nSubjects > 0 ? countsBySubject[0].reduce((a, v) => a + v, 0) : 0;
  const q = nSubjects > 0 ? countsBySubject[0].length : 0;
  const point = (rows: number[][]): { kappa: number; pBar: number; pe: number } | null => {
    const n = rows.length;
    if (n === 0) return null;
    const k = rows[0].reduce((a, v) => a + v, 0);
    if (k < 2) return null;
    const pBar = rows.reduce((s, r) => s + r.reduce((a, v) => a + v * (v - 1), 0) / (k * (k - 1)), 0) / n;
    const totals = Array.from({ length: q }, (_, j) => rows.reduce((s, r) => s + r[j], 0));
    const pe = totals.reduce((s, t) => s + (t / (n * k)) ** 2, 0);
    if (pe >= 1) return null;
    return { kappa: (pBar - pe) / (1 - pe), pBar, pe };
  };
  const full = point(countsBySubject);
  if (full === null) {
    return { nSubjects, nRaters, pBar: 1, pe: 1, kappa: 1, se: null, lo: null, hi: null, z: null, p: null };
  }
  let se: number | null = null;
  if (nSubjects >= 2) {
    const pseudo: number[] = [];
    let ok = true;
    for (let i = 0; i < nSubjects; i++) {
      const leave = point(countsBySubject.filter((_, j) => j !== i));
      if (leave === null) {
        ok = false;
        break;
      }
      pseudo.push(nSubjects * full.kappa - (nSubjects - 1) * leave.kappa);
    }
    if (ok) {
      const mean = pseudo.reduce((a, v) => a + v, 0) / nSubjects;
      se = Math.sqrt(pseudo.reduce((s, v) => s + (v - mean) ** 2, 0) / (nSubjects * (nSubjects - 1)));
    }
  }
  return { nSubjects, nRaters, pBar: full.pBar, pe: full.pe, ...kappaInference(full.kappa, se) };
}

/** One column's category label per row: the trimmed cell text, null when
 *  blank. A numeric code is canonicalised ("1", "1.0" and "01" are the
 *  same rating — two raters' columns routinely format the same scale
 *  differently), while text labels keep their exact text. */
const labelsOf = (c: Column): (string | null)[] =>
  c.cells.map((v) => {
    if (v == null || v.trim() === "") return null;
    const t = v.trim();
    const num = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t) ? Number(t) : NaN;
    return Number.isFinite(num) && Math.abs(num) <= Number.MAX_SAFE_INTEGER ? String(num) : t;
  });

/** Category order: numeric ascending when every label is a number
 *  (rating scales read 1, 2, 3…), else first appearance down the
 *  columns in order — deterministic either way. */
function categoryOrder(all: string[]): string[] {
  const seen = [...new Set(all)];
  if (seen.every((s) => s !== "" && Number.isFinite(Number(s)))) {
    return seen.sort((a, b) => Number(a) - Number(b));
  }
  return seen;
}

const row = (label: string, value: number | null): StatRow => ({ label, value });

/** Two rating columns → Cohen's kappa; three or more → Fleiss'.
 *  Columns without any rating are left out first (the pairedGroups
 *  convention); Cohen uses rows both raters rated, Fleiss rows every
 *  rater rated. */
export async function runKappa(columns: Column[]): Promise<AnalysisOutcome> {
  const rated = columns
    .map((c) => ({ name: c.name, labels: labelsOf(c), column: c }))
    .filter((c) => c.labels.some((v) => v !== null));
  if (rated.length < 2) {
    return { error: "Kappa needs at least 2 columns holding category ratings (one per rater)." };
  }
  const allLabels = rated.flatMap((c) => c.labels.filter((v): v is string => v !== null));
  const categories = categoryOrder(allLabels);
  const catIndex = new Map(categories.map((c, i) => [c, i]));
  const notePrefix = `Categories: ${categories.join(", ")}. `;
  const paradoxNote =
    "Kappa corrects for the agreement expected from the raters' own category totals, so it runs low when one category dominates " +
    "(the prevalence paradox): read it together with the observed agreement, not alone. ";

  if (rated.length === 2) {
    const [a, b] = rated;
    const counts: number[][] = categories.map(() => categories.map(() => 0));
    let n = 0;
    let dropped = 0;
    const rowCount = Math.max(a.labels.length, b.labels.length);
    for (let i = 0; i < rowCount; i++) {
      const la = a.labels[i] ?? null;
      const lb = b.labels[i] ?? null;
      if (la === null || lb === null) {
        if (la !== null || lb !== null) dropped++;
        continue;
      }
      counts[catIndex.get(la)!][catIndex.get(lb)!]++;
      n++;
    }
    if (n === 0) return { error: "Kappa needs at least one row rated by both raters." };
    const s = computeCohenKappa(counts);
    const stats: StatRow[] = [
      row("Cohen's kappa", s.kappa),
      row("Observed agreement (Po)", s.po),
      row("Expected agreement (Pe)", s.pe),
      row("Kappa standard error", s.se),
      row("Kappa 95% CI lower", s.lo),
      row("Kappa 95% CI upper", s.hi),
      row("Z (κ = 0)", s.z),
      { label: "P value (κ = 0)", value: s.p, p: true },
      row("N (pairs)", n),
    ];
    const degenerate =
      s.se === null
        ? " Kappa's standard error could not be computed: every rating fell in a single category (Pe = 1), so there is no variation to scale an interval by."
        : "";
    const numericGroups = rated.filter((c) => c.column.values.length > 0).map((c) => c.column);
    return {
      testType: "kappa",
      subtitle: "Cohen's kappa (two raters)",
      stats,
      groups: numericGroups.length === 2 ? (await describe(numericGroups)).groups : [],
      notes:
        notePrefix +
        `Cohen's kappa measures chance-corrected agreement between “${a.name}” and “${b.name}” over ${n} paired ratings` +
        (dropped > 0 ? ` (${dropped} row${dropped === 1 ? "" : "s"} rated by only one rater left out)` : "") +
        ". " +
        paradoxNote +
        "Weighted kappa for ordered categories is not offered yet; this form treats every disagreement alike." +
        degenerate,
    };
  }

  const k = rated.length;
  const countsBySubject: number[][] = [];
  let dropped = 0;
  const rowCount = Math.max(...rated.map((c) => c.labels.length));
  for (let i = 0; i < rowCount; i++) {
    const labs = rated.map((c) => c.labels[i] ?? null);
    if (labs.some((v) => v === null)) {
      if (labs.some((v) => v !== null)) dropped++;
      continue;
    }
    const counts = categories.map(() => 0);
    for (const lab of labs) counts[catIndex.get(lab!)!]++;
    countsBySubject.push(counts);
  }
  if (countsBySubject.length === 0) return { error: "Kappa needs at least one row rated by every rater." };
  const s = computeFleissKappa(countsBySubject);
  const stats: StatRow[] = [
    row("Fleiss' kappa", s.kappa),
    row("Mean pairwise agreement", s.pBar),
    row("Expected agreement (Pe)", s.pe),
    row("Kappa standard error (jackknife over subjects)", s.se),
    row("Kappa 95% CI lower", s.lo),
    row("Kappa 95% CI upper", s.hi),
    row("Z (κ = 0)", s.z),
    { label: "P value (κ = 0)", value: s.p, p: true },
    row("N (subjects)", s.nSubjects),
    row("Raters per subject (k)", s.nRaters),
  ];
  const degenerate =
    s.se === null
      ? " Kappa's standard error could not be computed (a leave-one-out resample or the full table fell in a single category)."
      : "";
  return {
    testType: "kappa",
    subtitle: `Fleiss' kappa (${k} raters)`,
    stats,
    groups: [],
    notes:
      notePrefix +
      `Fleiss' kappa over ${s.nSubjects} subjects rated by ${k} raters (${rated.map((c) => `“${c.name}”`).join(", ")})` +
      (dropped > 0 ? `; ${dropped} row${dropped === 1 ? "" : "s"} rated by only some raters left out` : "") +
      ". " +
      paradoxNote +
      "Weighted kappa for ordered categories is not offered yet; this form treats every disagreement alike." +
      degenerate,
  };
}
