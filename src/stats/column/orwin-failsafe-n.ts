// Orwin (1983) fail-safe N for effect-size meta-analysis (Roadmap S2-498).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseOrwinText(raw: string): Result<{ studyCount: number; observedMeanEffect: number; criterionEffect: number; missingStudyEffect: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 numbers: k d_obs d_crit d_missing (e.g. 18 0.55 0.20 0)." };
  const [studyCount, observedMeanEffect, criterionEffect, missingStudyEffect] = tokens.map(strictNum);
  if (![studyCount, observedMeanEffect, criterionEffect, missingStudyEffect].every(Number.isFinite)) {
    return { ok: false, error: "All 4 Orwin parameters must be finite numbers." };
  }
  return { ok: true, studyCount, observedMeanEffect, criterionEffect, missingStudyEffect };
}

export interface OrwinFailsafeNInput {
  studyCount: number;
  observedMeanEffect: number;
  criterionEffect: number;
  missingStudyEffect: number;
}

export interface OrwinFailsafeNResult {
  studyCount: number;
  observedMeanEffect: number;
  criterionEffect: number;
  missingStudyEffect: number;
  failsafeNExact: number;
  failsafeNCeil: number;
  ratioToObservedK: number;
  alreadyAtOrBelowCriterion: boolean;
  interpretation: string;
  tableData: TableData;
}

export function computeOrwinFailsafeN(input: OrwinFailsafeNInput): Result<OrwinFailsafeNResult> {
  const { studyCount, observedMeanEffect, criterionEffect, missingStudyEffect } = input;
  if (!Number.isInteger(studyCount) || studyCount < 1 || studyCount > 100000) {
    return { ok: false, error: "studyCount (k) must be an integer between 1 and 100000." };
  }
  if (![observedMeanEffect, criterionEffect, missingStudyEffect].every(Number.isFinite)) {
    return { ok: false, error: "Effect sizes must be finite numbers." };
  }
  const denom = criterionEffect - missingStudyEffect;
  if (Math.abs(denom) <= 1e-12) {
    return { ok: false, error: "criterionEffect (d_c) must differ from missingStudyEffect (d_fs)." };
  }
  const num = observedMeanEffect - criterionEffect;
  const rawN = studyCount * (num / denom);
  // Sweep210: a negative raw N is only "already at/beyond criterion" when
  // d_0 already lies between d_fs and d_c (adding d_fs studies pulls the
  // mean further past the criterion). Otherwise the asymptote d_fs never
  // crosses d_c (e.g. k=10, d_0=.55, d_c=.20, d_fs=.30, rawN=-35), so no
  // finite number of missing studies reaches the criterion: error, not 0.
  const betweenFsAndCrit =
    (observedMeanEffect - missingStudyEffect) * (observedMeanEffect - criterionEffect) <= 0;
  if (rawN < 0 && !betweenFsAndCrit) {
    return { ok: false, error: "No finite Orwin fail-safe N: missing-study effect d_fs does not cross the criterion d_c, so adding such studies can never bring the mean to d_c." };
  }
  const alreadyAtOrBelowCriterion = rawN <= 0;
  const failsafeNExact = alreadyAtOrBelowCriterion ? 0 : rawN;
  // Relative epsilon: an exact N of 1e-13 must ceil to 1, not 0.
  const failsafeNCeil = failsafeNExact === 0 ? 0 : Math.ceil(failsafeNExact * (1 - 1e-12));
  const ratioToObservedK = failsafeNExact / studyCount;
  const interpretation = alreadyAtOrBelowCriterion
    ? "Observed mean effect is already at or beyond criterion (0 missing studies needed)"
    : ratioToObservedK >= 5
      ? "Robust against file-drawer bias (N_fs >= 5k)"
      : ratioToObservedK >= 2
        ? "Moderately robust (2k <= N_fs < 5k)"
        : "Sensitive to missing studies (N_fs < 2k)";

  return finiteOk({
    ok: true,
    studyCount, observedMeanEffect, criterionEffect, missingStudyEffect,
    failsafeNExact, failsafeNCeil, ratioToObservedK, alreadyAtOrBelowCriterion, interpretation,
    tableData: {
      columns: ["Orwin Fail-Safe N Metric", "Value", "Notes"],
      rows: [
        ["Included studies (k)", String(studyCount), "Observed meta-analysis k"],
        ["Observed mean effect (d_0)", observedMeanEffect.toFixed(4), "Weighted or unweighted mean effect"],
        ["Trivial criterion (d_c) / Missing effect (d_fs)", `${criterionEffect.toFixed(4)} / ${missingStudyEffect.toFixed(4)}`, "Target reduction threshold"],
        ["Orwin fail-safe N (exact)", failsafeNExact.toFixed(2), "k * (d_0 - d_c) / (d_c - d_fs)"],
        ["Missing studies required (ceil)", String(failsafeNCeil), `${ratioToObservedK.toFixed(2)}x observed k`],
        ["Robustness interpretation", interpretation, "File-drawer sensitivity summary"],
      ],
    },
  });
}
