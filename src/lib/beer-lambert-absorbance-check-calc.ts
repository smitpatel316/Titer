// Batch 220: Absorbance from molar absorptivity, concentration and path length, plus concentration from absorbance.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeBlaAbs(input: { molarAbsorptivity?: number, concentrationM?: number, pathLengthCm?: number }): Result<{ absorbance: number; tableData: TableData }> {
  const molarAbsorptivity = input?.molarAbsorptivity ?? 10000, concentrationM = input?.concentrationM ?? 0.00005, pathLengthCm = input?.pathLengthCm ?? 1;
  if (!Number.isFinite(molarAbsorptivity) || molarAbsorptivity <= 0 || molarAbsorptivity > 1000000000 || !Number.isFinite(concentrationM) || concentrationM < 0 || concentrationM > 1000 || !Number.isFinite(pathLengthCm) || pathLengthCm <= 0 || pathLengthCm > 1000)
    return { ok: false, error: "Require molarAbsorptivity in (0, 1000000000], concentrationM in [0, 1000], pathLengthCm in (0, 1000]." };
  const absorbance = molarAbsorptivity * concentrationM * pathLengthCm;
  return finiteOk({ ok: true, absorbance, tableData: { columns: ["Absorbance", "Value"], rows: [["Absorbance", String(Number(absorbance.toPrecision(6)))]] } });
}
export function computeBlaConc(input: { absorbance?: number, molarAbsorptivity?: number, pathLengthCm?: number }): Result<{ concentrationM: number; tableData: TableData }> {
  const absorbance = input?.absorbance ?? 0.5, molarAbsorptivity = input?.molarAbsorptivity ?? 10000, pathLengthCm = input?.pathLengthCm ?? 1;
  if (!Number.isFinite(absorbance) || absorbance < 0 || absorbance > 1000000 || !Number.isFinite(molarAbsorptivity) || molarAbsorptivity <= 0 || molarAbsorptivity > 1000000000 || !Number.isFinite(pathLengthCm) || pathLengthCm <= 0 || pathLengthCm > 1000)
    return { ok: false, error: "Require absorbance in [0, 1000000], molarAbsorptivity in (0, 1000000000], pathLengthCm in (0, 1000]." };
  // Magnitude ordering: any single order can under/overflow an
  // intermediate while the concentration is representable
  // (1e-300/1e-200/1e-200 -> 1e100; 1e-320/(1e9*1e-320) -> 1e-9).
  const concCandidates = [(absorbance / molarAbsorptivity) / pathLengthCm, (absorbance / pathLengthCm) / molarAbsorptivity, absorbance / (molarAbsorptivity * pathLengthCm)];
  const concentrationM = concCandidates.find((v) => Number.isFinite(v) && (absorbance === 0 || v !== 0)) ?? concCandidates[0];
  return finiteOk({ ok: true, concentrationM, tableData: { columns: ["Concentration", "Value"], rows: [["Concentration (M)", concentrationM.toExponential(3)]] } });
}
