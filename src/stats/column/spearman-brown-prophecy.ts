// Spearman-Brown Prophecy, Required k, Attenuation Correction & ICC Gain (Roadmap S2-208).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface SpearmanBrownResult {
  rPredicted: number;
  iccGain: number;
  requiredK: number;
  rTrueAtten: number;
  tableData: TableData;
}

export function computeSpearmanBrownProphecy(input: {
  r1: number;
  kFactor: number;
  targetR?: number;
  rxyObs?: number;
  rxx?: number;
  ryy?: number;
}): Result<SpearmanBrownResult> {
  const { r1, kFactor } = input ?? {};
  const targetR = input?.targetR ?? 0.9;
  const rxyObs = input?.rxyObs ?? 0.6;
  const rxx = input?.rxx ?? r1;
  const ryy = input?.ryy ?? r1;
  if ([r1, kFactor, targetR, rxyObs, rxx, ryy].some((v) => !Number.isFinite(v)) ||
      r1 <= 0 || r1 >= 1 || kFactor <= 0 || targetR <= 0 || targetR >= 1 ||
      rxx <= 0 || rxx > 1 || ryy <= 0 || ryy > 1 || rxyObs < -1 || rxyObs > 1) {
    return { ok: false, error: "Require r1, targetR in (0, 1), k > 0, rxx/ryy in (0, 1], and rxy in [-1, 1]." };
  }
  const rPredicted = (kFactor * r1) / (1 + (kFactor - 1) * r1);
  const iccGain = rPredicted - r1;
  const requiredK = (targetR * (1 - r1)) / (r1 * (1 - targetR));
  const rTrueAtten = Math.max(-1, Math.min(1, rxyObs / Math.sqrt(rxx * ryy)));

  const tableData: TableData = {
    columns: ["Metric", "Value"],
    rows: [
      [`Predicted r_k (k=${kFactor})`, rPredicted.toFixed(4)],
      ["Reliability gain (r_k − r_1)", `${iccGain >= 0 ? "+" : ""}${iccGain.toFixed(4)}`],
      [`Required k for r=${targetR.toFixed(2)}`, requiredK.toFixed(2)],
      ["Attenuation-corrected r_true", rTrueAtten.toFixed(4)],
    ],
  };

  return { ok: true, rPredicted, iccGain, requiredK, rTrueAtten, tableData };
}