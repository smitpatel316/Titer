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
  // Sequential division: eps*path can underflow to 0 and reject a
  // representable concentration (abs 1e-300, eps/path 1e-200 -> 1e100 M).
  const concentrationM = (absorbance / molarAbsorptivity) / pathLengthCm;
  return finiteOk({ ok: true, concentrationM, tableData: { columns: ["Concentration", "Value"], rows: [["Concentration (M)", concentrationM.toExponential(3)]] } });
}
