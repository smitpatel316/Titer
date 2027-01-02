// Rosenberg (2005) inverse-variance weighted fail-safe N+ for fixed-effects meta-analysis (Roadmap S2-506).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210 display: never render a small real result as 0.0000.
const fmtSig = (v: number): string =>
  v !== 0 && Math.abs(v) < 0.00005 ? v.toExponential(3) : Math.abs(v) >= 1000000 ? v.toExponential(4) : v.toFixed(4);

// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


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
    const effect = strictNum(cols[0]);
    const variance = strictNum(cols[1]);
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
  failsafeNPlusExact: number;
  failsafeNPlusCeil: number;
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
  for (const s of studies) {
    if (!s || !Number.isFinite(s.effect) || !Number.isFinite(s.variance) || s.variance <= 0) {
      return { ok: false, error: "Every study must have finite effect and variance > 0." };
    }
    if (s.variance < minVar) minVar = s.variance;
  }

  // Scale weights by minVar (so wScaled = minVar / variance <= 1) to prevent overflow on tiny variances
  let sumWScaled = 0;
  let sumWYScaled = 0;
  for (const s of studies) {
    const ws = minVar / s.variance;
    sumWScaled += ws;
    sumWYScaled += ws * s.effect;
  }
  const weightedMean = sumWYScaled / sumWScaled;
  const summarySe = Math.sqrt(minVar / sumWScaled);
  const summaryZ = weightedMean / summarySe;
  const k = studies.length;
  const ratio = (summaryZ * summaryZ) / (zCrit * zCrit);
  const failsafeNPlusExact = ratio <= 1 ? 0 : k * (ratio - 1);
  const failsafeNPlusCeil = failsafeNPlusExact === 0 ? 0 : Math.ceil(failsafeNPlusExact - 1e-12);
  const benchmark5kPlus10 = 5 * k + 10;
  const exceedsBenchmark = failsafeNPlusCeil >= benchmark5kPlus10;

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
        ["Fixed-effects weighted mean / SE", `${fmtSig(weightedMean)} (SE ${fmtSig(summarySe)})`, "Inverse-variance weights w_i = 1 / v_i"],
        ["Summary Z", fmtSig(summaryZ), "weightedMean / summarySe"],
        ["Rosenberg N+ (exact)", Math.abs(failsafeNPlusExact) >= 1000000 ? failsafeNPlusExact.toExponential(4) : failsafeNPlusExact.toFixed(2), "k * ((Z / z_crit)^2 - 1) for null avg-weight studies"],
        ["Rosenberg N+ (ceil)", String(failsafeNPlusCeil), exceedsBenchmark ? `Exceeds 5k + 10 benchmark (${String(benchmark5kPlus10)})` : `Below 5k + 10 benchmark (${String(benchmark5kPlus10)})`],
      ],
    },
  });
}
