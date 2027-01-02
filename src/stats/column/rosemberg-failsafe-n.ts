// Rosenberg (2005) inverse-variance weighted fail-safe N+ for fixed-effects meta-analysis (Roadmap S2-506).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

const Z_BY_ALPHA: Record<string, number> = {
  "0.05": 1.959963984540054,
  "0.01": 2.5758293035489004,
  "0.001": 3.2905267314919255,
};

export interface StudyEffectVar {
  effect: number;
  variance: number;
}

export function parseRosenbergStudiesText(raw: string): Result<{ studies: StudyEffectVar[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return { ok: false, error: "Enter at least 2 studies: effect variance (one study per line)." };
  if (lines.length > 2000) return { ok: false, error: "At most 2000 studies supported." };
  const studies: StudyEffectVar[] = [];
  for (let i = 0; i < lines.length; i++) {
    const cols = lines[i].split(/[\s,;]+/).filter(Boolean);
    if (cols.length !== 2) return { ok: false, error: `Row ${i + 1} must have 2 numbers: effect variance.` };
    const effect = Number(cols[0]);
    const variance = Number(cols[1]);
    if (!Number.isFinite(effect) || !Number.isFinite(variance) || variance <= 0) {
      return { ok: false, error: `Row ${i + 1} must have finite effect and variance > 0.` };
    }
    studies.push({ effect, variance });
  }
  return { ok: true, studies };
}

export interface RosenbergFailsafeNInput {
  studies: StudyEffectVar[];
  alpha: "0.05" | "0.01" | "0.001";
}

export interface RosenbergFailsafeNResult {
  studyCount: number;
  alpha: string;
  weightedMean: number;
  summarySe: number;
  summaryZ: number;
  failsafeNPlusExact: number | null;
  failsafeNPlusCeil: number | null;
  benchmark5kPlus10: number;
  exceedsBenchmark: boolean;
  tableData: TableData;
}

export function computeRosenbergFailsafeN(input: RosenbergFailsafeNInput): Result<RosenbergFailsafeNResult> {
  const { studies, alpha } = input;
  if (!Array.isArray(studies) || studies.length < 2 || studies.length > 2000) {
    return { ok: false, error: "studies must contain 2 to 2000 { effect, variance } items." };
  }
  const zCrit = Object.hasOwn(Z_BY_ALPHA, alpha) ? Z_BY_ALPHA[alpha] : undefined;
  if (zCrit === undefined) return { ok: false, error: "alpha must be '0.05', '0.01', or '0.001'." };

  let minVar = Infinity;
  let maxAbsEffect = 0;
  for (const s of studies) {
    if (!s || !Number.isFinite(s.effect) || !Number.isFinite(s.variance) || s.variance <= 0) {
      return { ok: false, error: "Every study must have finite effect and variance > 0." };
    }
    if (s.variance < minVar) minVar = s.variance;
    if (Math.abs(s.effect) > maxAbsEffect) maxAbsEffect = Math.abs(s.effect);
  }

  // Scale weights by minVar (so wScaled = minVar / variance <= 1) to
  // prevent overflow on tiny variances, and effects by max |effect| so
  // effect = variance = 1e308 (x2) still yields mean 1e308 instead of
  // overflowing sum(w*y) (sweep210).
  const effectScale = maxAbsEffect > 0 ? maxAbsEffect : 1;
  let sumWScaled = 0;
  let sumWYScaled = 0;
  for (const s of studies) {
    const ws = minVar / s.variance;
    sumWScaled += ws;
    sumWYScaled += ws * (s.effect / effectScale);
  }
  const weightedMean = effectScale * (sumWYScaled / sumWScaled);
  const summarySe = Math.sqrt(minVar / sumWScaled);
  const summaryZ = weightedMean / summarySe;
  const k = studies.length;
  const zRatio = Math.abs(summaryZ) / zCrit;
  // N+ = k*(zRatio^2 - 1); when that exceeds the finite range report
  // null (it certainly exceeds the 5k+10 benchmark) instead of Infinity.
  let failsafeNPlusExact: number | null;
  let failsafeNPlusCeil: number | null;
  if (zRatio <= 1) {
    failsafeNPlusExact = 0;
    failsafeNPlusCeil = 0;
  } else if (zRatio > Math.sqrt(Number.MAX_VALUE / k)) {
    failsafeNPlusExact = null;
    failsafeNPlusCeil = null;
  } else {
    failsafeNPlusExact = k * (zRatio * zRatio - 1);
    // Relative epsilon: a tiny positive exact N+ must ceil to 1, not 0.
    failsafeNPlusCeil = Math.ceil(failsafeNPlusExact * (1 - 1e-12));
  }
  const benchmark5kPlus10 = 5 * k + 10;
  const exceedsBenchmark = failsafeNPlusCeil === null || failsafeNPlusCeil > benchmark5kPlus10;
  const benchmarkLabel = failsafeNPlusCeil === null
    ? `Exceeds 5k + 10 benchmark (${String(benchmark5kPlus10)})`
    : failsafeNPlusCeil > benchmark5kPlus10
      ? `Exceeds 5k + 10 benchmark (${String(benchmark5kPlus10)})`
      : failsafeNPlusCeil === benchmark5kPlus10
        ? `Meets 5k + 10 benchmark exactly (${String(benchmark5kPlus10)}; equal, not exceeding)`
        : `Below 5k + 10 benchmark (${String(benchmark5kPlus10)})`;

  return finiteOk({
    ok: true,
    studyCount: k,
    alpha,
    weightedMean,
    summarySe,
    summaryZ,
    failsafeNPlusExact,
    failsafeNPlusCeil,
    benchmark5kPlus10,
    exceedsBenchmark,
    tableData: {
      columns: ["Rosenberg Weighted Fail-Safe N+ Metric", "Value", "Notes"],
      rows: [
        ["Studies (k) / Two-sided alpha", `${String(k)} / ${alpha}`, `z_crit = ${zCrit.toFixed(4)}`],
        ["Fixed-effects weighted mean / SE", `${weightedMean.toFixed(4)} (SE ${summarySe.toFixed(4)})`, "Inverse-variance weights w_i = 1 / v_i"],
        ["Summary Z", summaryZ.toFixed(4), "weightedMean / summarySe"],
        ["Rosenberg N+ (exact)", failsafeNPlusExact === null ? "undefined (overflow)" : failsafeNPlusExact.toFixed(2), "k * ((Z / z_crit)^2 - 1) for null avg-weight studies"],
        ["Rosenberg N+ (ceil)", failsafeNPlusCeil === null ? "undefined (overflow)" : String(failsafeNPlusCeil), benchmarkLabel],
      ],
    },
  });
}
