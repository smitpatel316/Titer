// Intraclass correlation coefficients (ICC) — reliability/agreement of
// numeric ratings when several raters (or methods, or occasions) measure
// the same subjects: one column per rater, one row per subject, complete
// rows only. Pure TypeScript, no R (the bland-altman.ts pattern).
//
// All six Shrout & Fleiss (1979) forms from the two-way ANOVA table
// (MSB between subjects, MSJ between raters/judges, MSE residual error)
// and the one-way within mean square MSW:
//   ICC(1,1) one-way random, single:    (MSB−MSW)/(MSB+(k−1)MSW)
//   ICC(1,k) one-way random, average:   (MSB−MSW)/MSB
//   ICC(2,1) two-way random, absolute:  (MSB−MSE)/(MSB+(k−1)MSE+k(MSJ−MSE)/n)
//   ICC(2,k) two-way random, absolute:  (MSB−MSE)/(MSB+(MSJ−MSE)/n)
//   ICC(3,1) two-way mixed, consistency:(MSB−MSE)/(MSB+(k−1)MSE)
//   ICC(3,k) two-way mixed, consistency:(MSB−MSE)/MSB
// (n subjects, k raters). Confidence intervals invert the F distribution
// of MSB/MSE (resp. MSB/MSW for the one-way forms): with Fl/Fu the lower
// and upper F bounds, the single-measure interval is
// (F−1)/(F+k−1) at each bound and the average-measure interval
// (F−1)/F — exact for the (1,·) and (3,·) forms. For the two-way random
// absolute-agreement forms the denominator mixes MSJ in, so the F bounds
// use a Satterthwaite df* for that denominator combination (the
// McGraw & Wong 1996 approximation) with the observed MSJ/MSE ratio held
// fixed; those two intervals are approximate (in this lane's simulation
// checks their coverage ran 0.92–0.97 across balanced configs, against
// 0.95 nominal for the exact forms) and the report note says so.
import type { AnalysisOutcome, Column, StatRow } from "../types";
import { describe, matchedRowsNote, pairedGroups } from "./base";
import { centralFQuantile } from "../distributions";
import { num } from "../../lib/format";

export interface IccForm {
  icc: number | null;
  lo: number | null;
  hi: number | null;
}

export interface IccStats {
  n: number;
  k: number;
  msBetweenSubjects: number;
  msBetweenRaters: number;
  msError: number;
  msWithin: number;
  /** ICC(1,1) one-way random, single measure. */
  icc11: IccForm;
  /** ICC(1,k) one-way random, average measures. */
  icc1k: IccForm;
  /** ICC(2,1) two-way random, absolute agreement, single measure. */
  icc21: IccForm;
  /** ICC(2,k) two-way random, absolute agreement, average measures. */
  icc2k: IccForm;
  /** ICC(3,1) two-way mixed, consistency, single measure. */
  icc31: IccForm;
  /** ICC(3,k) two-way mixed, consistency, average measures. */
  icc3k: IccForm;
}

const nullForm = (): IccForm => ({ icc: null, lo: null, hi: null });

/** The F-based bounds: Fl = F / Fq(0.975; df1, df2), Fu = F · Fq(0.975; df2, df1). */
function fBounds(f: number, df1: number, df2: number): { fl: number; fu: number } {
  return {
    fl: f / centralFQuantile(0.975, df1, df2),
    fu: f * centralFQuantile(0.975, df2, df1),
  };
}

/** Satterthwaite df for a denominator combination aB·MSB + aE·MSE + aJ·MSJ
 *  (the McGraw & Wong approximation for the absolute-agreement forms). */
function satterthwaiteDf(
  aB: number,
  aE: number,
  aJ: number,
  msb: number,
  mse: number,
  msj: number,
  n: number,
  k: number,
): number {
  const d = aB * msb + aE * mse + aJ * msj;
  const denom =
    (aB * msb) ** 2 / Math.max(n - 1, 1) +
    (aE * mse) ** 2 / Math.max((n - 1) * (k - 1), 1) +
    (aJ * msj) ** 2 / Math.max(k - 1, 1);
  return denom > 0 && d !== 0 ? (d * d) / denom : (n - 1) * (k - 1);
}

/** All six ICC forms for a complete subjects × raters matrix (rows =
 *  subjects, columns = raters; n ≥ 2, k ≥ 2). A form whose denominator
 *  mean square is 0 (no residual variation) collapses to its point
 *  estimate at 1 when subjects vary; when nothing varies at all every
 *  form is null. */
export function computeIcc(matrix: number[][]): IccStats {
  const n = matrix.length;
  const k = n > 0 ? matrix[0].length : 0;
  const grand = matrix.reduce((s, r) => s + r.reduce((a, v) => a + v, 0), 0) / (n * k);
  const rowMean = matrix.map((r) => r.reduce((a, v) => a + v, 0) / k);
  const colMean = Array.from({ length: k }, (_, j) => matrix.reduce((s, r) => s + r[j], 0) / n);
  const ssb = k * rowMean.reduce((s, m) => s + (m - grand) ** 2, 0);
  const ssj = n * colMean.reduce((s, m) => s + (m - grand) ** 2, 0);
  const sst = matrix.reduce((s, r) => s + r.reduce((a, v) => a + (v - grand) ** 2, 0), 0);
  // Clamped at 0: at extreme magnitudes the subtraction can leave a
  // small negative residue for a perfectly additive table, and a
  // negative mean square would poison every form below.
  const sse = Math.max(0, sst - ssb - ssj);
  const msb = ssb / (n - 1);
  const msj = ssj / (k - 1);
  const mse = sse / ((n - 1) * (k - 1));
  const msw = Math.max(0, sst - ssb) / (n * (k - 1));
  const base = { n, k, msBetweenSubjects: msb, msBetweenRaters: msj, msError: mse, msWithin: msw };
  if (!(msb > 0)) {
    // No between-subject variation (every subject's mean is the grand
    // mean): no ICC form is defined — the ratio is 0/0 or negative over 0.
    return { ...base, icc11: nullForm(), icc1k: nullForm(), icc21: nullForm(), icc2k: nullForm(), icc31: nullForm(), icc3k: nullForm() };
  }
  const single = (f: { fl: number; fu: number }): [number, number] => [
    (f.fl - 1) / (f.fl + k - 1),
    (f.fu - 1) / (f.fu + k - 1),
  ];
  const average = (f: { fl: number; fu: number }): [number, number] => [(f.fl - 1) / f.fl, (f.fu - 1) / f.fu];
  const form = (icc: number, bounds: [number, number] | null): IccForm =>
    bounds === null ? { icc, lo: icc, hi: icc } : { icc, lo: bounds[0], hi: bounds[1] };

  // One-way random forms (F = MSB/MSW).
  let icc11: IccForm;
  let icc1k: IccForm;
  if (msw === 0) {
    icc11 = { icc: 1, lo: 1, hi: 1 };
    icc1k = { icc: 1, lo: 1, hi: 1 };
  } else {
    const f = fBounds(msb / msw, n - 1, n * (k - 1));
    icc11 = form((msb - msw) / (msb + (k - 1) * msw), single(f));
    icc1k = form((msb - msw) / msb, average(f));
  }

  // Two-way forms (F = MSB/MSE).
  let icc21: IccForm;
  let icc2k: IccForm;
  let icc31: IccForm;
  let icc3k: IccForm;
  if (mse === 0) {
    // No residual variation: the consistency forms are exactly 1. The
    // absolute-agreement forms still penalise a systematic rater offset
    // (MSJ > 0), so their point values come from the formula at MSE = 0;
    // their F intervals are undefined there (F = ∞) and stay null unless
    // the raters also agree perfectly (MSJ = 0), where they collapse to 1.
    icc31 = { icc: 1, lo: 1, hi: 1 };
    icc3k = { icc: 1, lo: 1, hi: 1 };
    icc21 =
      msj === 0
        ? { icc: 1, lo: 1, hi: 1 }
        : { icc: msb / (msb + (k * msj) / n), lo: null, hi: null };
    icc2k =
      msj === 0
        ? { icc: 1, lo: 1, hi: 1 }
        : { icc: msb / (msb + msj / n), lo: null, hi: null };
  } else {
    const f = msb / mse;
    const j = msj / mse;
    const b31 = fBounds(f, n - 1, (n - 1) * (k - 1));
    icc31 = form((msb - mse) / (msb + (k - 1) * mse), single(b31));
    icc3k = form((msb - mse) / msb, average(b31));
    // Absolute agreement: Satterthwaite df* per form, J = MSJ/MSE fixed.
    const dfStar21 = satterthwaiteDf(1, k - 1 - k / n, k / n, msb, mse, msj, n, k);
    const b21 = fBounds(f, n - 1, dfStar21);
    const t21 = (x: number): number => (x - 1) / (x + k - 1 + (k * (j - 1)) / n);
    icc21 = form((msb - mse) / (msb + (k - 1) * mse + (k * (msj - mse)) / n), [t21(b21.fl), t21(b21.fu)]);
    // ICC(2,k) is the one form whose denominator can cross zero
    // (MSB + (MSJ−MSE)/n ≤ 0 when the residual dwarfs the subject
    // signal): the plug-in ratio then flips sign through a pole and
    // reports values like 11 with an inverted interval. That form is
    // undefined there — report it blank, like the no-signal case.
    // Short of the pole, the lower F bound can still cross it
    // (fl + (j−1)/n ≤ 0): the transform tends to −∞ at the pole, so
    // that bound is unbounded (null), never a large positive number.
    if (msb + (msj - mse) / n <= 0) {
      icc2k = nullForm();
    } else {
      const dfStar2k = satterthwaiteDf(1, -1 / n, 1 / n, msb, mse, msj, n, k);
      const b2k = fBounds(f, n - 1, dfStar2k);
      const t2k = (x: number): number => (x - 1) / (x + (j - 1) / n);
      const point = (msb - mse) / (msb + (msj - mse) / n);
      icc2k =
        b2k.fl + (j - 1) / n <= 0
          ? { icc: point, lo: null, hi: t2k(b2k.fu) }
          : form(point, [t2k(b2k.fl), t2k(b2k.fu)]);
    }
  }
  return { ...base, icc11, icc1k, icc21, icc2k, icc31, icc3k };
}

const row = (label: string, value: number | null): StatRow => ({ label, value });

/** The columns are the raters (or methods/occasions), paired by row:
 *  complete rows only, like the Bland-Altman runner. */
export async function runIcc(columns: Column[]): Promise<AnalysisOutcome> {
  const groups = pairedGroups(columns);
  if (groups.length < 2) {
    return { error: "ICC needs at least 2 columns containing numeric data (one per rater, method or occasion)." };
  }
  const n = groups[0].values.length;
  const k = groups.length;
  if (n < 2) {
    return { error: `ICC needs at least 2 subjects measured by every rater (found ${n} complete row${n === 1 ? "" : "s"}).` };
  }
  const matrix = Array.from({ length: n }, (_, i) => groups.map((g) => g.values[i]));
  const s = computeIcc(matrix);
  const stats: StatRow[] = [
    row("ICC(2,1) two-way random, absolute agreement, single measure", s.icc21.icc),
    row("ICC(2,1) 95% CI lower", s.icc21.lo),
    row("ICC(2,1) 95% CI upper", s.icc21.hi),
    row("ICC(2,k) two-way random, absolute agreement, average measures", s.icc2k.icc),
    row("ICC(2,k) 95% CI lower", s.icc2k.lo),
    row("ICC(2,k) 95% CI upper", s.icc2k.hi),
    row("ICC(3,1) two-way mixed, consistency, single measure", s.icc31.icc),
    row("ICC(3,1) 95% CI lower", s.icc31.lo),
    row("ICC(3,1) 95% CI upper", s.icc31.hi),
    row("ICC(3,k) two-way mixed, consistency, average measures", s.icc3k.icc),
    row("ICC(3,k) 95% CI lower", s.icc3k.lo),
    row("ICC(3,k) 95% CI upper", s.icc3k.hi),
    row("ICC(1,1) one-way random, single measure", s.icc11.icc),
    row("ICC(1,1) 95% CI lower", s.icc11.lo),
    row("ICC(1,1) 95% CI upper", s.icc11.hi),
    row("ICC(1,k) one-way random, average measures", s.icc1k.icc),
    row("ICC(1,k) 95% CI lower", s.icc1k.lo),
    row("ICC(1,k) 95% CI upper", s.icc1k.hi),
    row("Mean square between subjects", s.msBetweenSubjects),
    row("Mean square between raters", s.msBetweenRaters),
    row("Mean square error", s.msError),
    row("Mean square within subjects (one-way)", s.msWithin),
    row("Subjects (n)", n),
    row("Raters / methods (k)", k),
  ];
  const undefinedNote =
    s.icc21.icc === null
      ? " No ICC could be computed: the subjects' means do not vary, so there is no between-subject signal to agree on."
      : "";
  return {
    testType: "icc",
    subtitle: "Intraclass correlation (reliability)",
    stats,
    groups: (await describe(groups)).groups,
    notes:
      `Each column is a rater, method or occasion; each row is a subject. ${matchedRowsNote(columns)} ` +
      "Which form to report: ICC(2,1) when the raters are a sample from a larger pool and absolute agreement matters " +
      "(a systematic rater offset counts against reliability); ICC(3,1) when these exact raters are the only ones of " +
      "interest and consistency is what matters (a fixed offset does not count against it); ICC(1,1) when each subject " +
      "was rated by a different set of raters. The average-measures forms (…,k) describe the reliability of the mean " +
      "of all k ratings together. The ICC(1,·) and ICC(3,·) intervals are exact F intervals; the ICC(2,·) intervals " +
      "use the McGraw & Wong Satterthwaite-df approximation and are approximate. " +
      (s.icc21.icc !== null && s.icc21.icc < 0
        ? `The ICC(2,1) is negative (${num(s.icc21.icc)}) — the raters disagree more than subjects differ, so these ratings carry no usable subject signal.`
        : "") +
      (s.icc21.icc !== null && s.icc2k.icc === null
        ? " The ICC(2,k) could not be computed: the residual variation dwarfs the subject signal, so that form's denominator is not positive."
        : "") +
      (s.icc21.icc !== null && (s.icc21.lo === null || (s.icc2k.icc !== null && s.icc2k.lo === null))
        ? " An ICC(2,·) confidence bound shown blank could not be computed on these data; the point value and any computed bound are reported."
        : "") +
      undefinedNote,
  };
}
