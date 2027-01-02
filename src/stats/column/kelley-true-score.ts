// Kelley (1927) regressed true score, SEM, SEE, and normal CI (Roadmap S2-487).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


const Z_BY_CONF: Record<string, number> = {
  "0.90": 1.6448536269514722,
  "0.95": 1.959963984540054,
  "0.99": 2.5758293035489004,
};

export function parseKelleyLineText(raw: string): Result<{ observedScore: number; groupMean: number; groupSd: number; reliability: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 numbers: observedScore groupMean groupSd reliability (e.g. 118 100 15 0.88)." };
  const [observedScore, groupMean, groupSd, reliability] = tokens.map(strictNum);
  if (![observedScore, groupMean, groupSd, reliability].every(Number.isFinite)) {
    return { ok: false, error: "All 4 values must be finite numbers." };
  }
  return { ok: true, observedScore, groupMean, groupSd, reliability };
}

export interface KelleyTrueScoreInput {
  observedScore: number;
  groupMean: number;
  groupSd: number;
  reliability: number;
  confidenceLevel: "0.90" | "0.95" | "0.99";
}

export interface KelleyTrueScoreResult {
  observedScore: number;
  groupMean: number;
  groupSd: number;
  reliability: number;
  confidenceLevel: string;
  regressedTrueScore: number;
  regressionShift: number;
  sem: number;
  see: number;
  seeCiLow: number;
  seeCiHigh: number;
  semCiLow: number;
  semCiHigh: number;
  tableData: TableData;
}

export function computeKelleyTrueScore(input: KelleyTrueScoreInput): Result<KelleyTrueScoreResult> {
  const { observedScore, groupMean, groupSd, reliability, confidenceLevel } = input;
  if (!Number.isFinite(observedScore) || !Number.isFinite(groupMean)) {
    return { ok: false, error: "observedScore and groupMean must be finite numbers." };
  }
  if (!Number.isFinite(groupSd) || groupSd <= 0) {
    return { ok: false, error: "groupSd must be a finite number > 0." };
  }
  if (!Number.isFinite(reliability) || reliability < 0 || reliability > 1) {
    return { ok: false, error: "reliability (r_xx) must be in [0, 1]." };
  }
  const z = Object.hasOwn(Z_BY_CONF, confidenceLevel) ? Z_BY_CONF[confidenceLevel] : undefined;
  if (z === undefined) {
    return { ok: false, error: "confidenceLevel must be '0.90', '0.95', or '0.99'." };
  }
  const regressedTrueScore = reliability * observedScore + (1 - reliability) * groupMean;
  const regressionShift = regressedTrueScore - observedScore;
  const sem = groupSd * Math.sqrt(1 - reliability);
  const see = groupSd * Math.sqrt(reliability * (1 - reliability));
  const seeCiLow = regressedTrueScore - z * see;
  const seeCiHigh = regressedTrueScore + z * see;
  const semCiLow = observedScore - z * sem;
  const semCiHigh = observedScore + z * sem;

  return finiteOk({
    ok: true,
    observedScore,
    groupMean,
    groupSd,
    reliability,
    confidenceLevel,
    regressedTrueScore,
    regressionShift,
    sem,
    see,
    seeCiLow,
    seeCiHigh,
    semCiLow,
    semCiHigh,
    tableData: {
      columns: ["Kelley True-Score Metric", "Value", "Notes"],
      rows: [
        ["Observed score (X)", observedScore.toFixed(4), "Raw score"],
        ["Group mean (mu) & SD", `${groupMean.toFixed(4)} (SD ${groupSd.toFixed(4)})`, "Reference distribution"],
        ["Reliability (r_xx)", reliability.toFixed(4), "Internal/test-retest reliability"],
        ["Regressed true score (T_hat)", regressedTrueScore.toFixed(4), `Shift from X: ${regressionShift >= 0 ? "+" : ""}${regressionShift.toFixed(4)}`],
        ["Standard Error of Measurement (SEM)", sem.toFixed(4), "SD * sqrt(1 - r_xx)"],
        ["Standard Error of Estimation (SEE)", see.toFixed(4), "SD * sqrt(r_xx * (1 - r_xx))"],
        [`Kelley ${Math.round(Number(confidenceLevel) * 100)}% CI (T_hat +/- z*SEE)`, `[${seeCiLow.toFixed(4)}, ${seeCiHigh.toFixed(4)}]`, "Asymmetric around X, centered on T_hat"],
        [`Classical ${Math.round(Number(confidenceLevel) * 100)}% CI (X +/- z*SEM)`, `[${semCiLow.toFixed(4)}, ${semCiHigh.toFixed(4)}]`, "Symmetric around X"],
      ],
    },
  });
}
