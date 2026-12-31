// Batch 219: CFU/mL from colony count, dilution factor and plated volume, plus colonies needed for a target CFU/mL.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeAgcCfu(input: { colonies?: number; dilutionFactor?: number; volumeMl?: number }): Result<{ cfuPerMl: number; note: string; tableData: TableData }> {
  const colonies = input?.colonies ?? 85, dilutionFactor = input?.dilutionFactor ?? 10000, volumeMl = input?.volumeMl ?? 0.1;
  if (!Number.isFinite(colonies) || !Number.isInteger(colonies) || colonies < 0 || colonies > 100000 || !Number.isFinite(dilutionFactor) || dilutionFactor <= 0 || dilutionFactor > 1e12 || !Number.isFinite(volumeMl) || volumeMl <= 0 || volumeMl > 1000)
    return { ok: false, error: "Require integer colonies in [0, 100000], dilutionFactor in (0, 1e12], volumeMl in (0, 1000]." };
  const cfuPerMl = (colonies * dilutionFactor) / volumeMl;
  // Zero colonies is a detection limit (< 1 colony worth), not a
  // measured 0 CFU/mL.
  const note = colonies === 0 ? `below detection limit (< ${(dilutionFactor / volumeMl).toExponential(3)} CFU/mL)` : colonies > 300 ? "TNTC (>300, dilute further)" : colonies >= 30 ? "countable (30-300)" : "below countable range (<30)";
  return finiteOk({ ok: true, cfuPerMl, note, tableData: { columns: ["Agar Plate Colony Count", "Value"], rows: [["CFU/mL", cfuPerMl.toExponential(3)], ["Countable range (30-300)", colonies >= 30 && colonies <= 300 ? "yes" : "no"], ["Note", note]] } });
}
export function computeAgcColonies(input: { targetCfuPerMl?: number; dilutionFactor?: number; volumeMl?: number }): Result<{ colonies: number; tableData: TableData }> {
  const targetCfuPerMl = input?.targetCfuPerMl ?? 1000000, dilutionFactor = input?.dilutionFactor ?? 10000, volumeMl = input?.volumeMl ?? 0.1;
  if (!Number.isFinite(targetCfuPerMl) || targetCfuPerMl < 0 || targetCfuPerMl > 1e15 || !Number.isFinite(dilutionFactor) || dilutionFactor <= 0 || dilutionFactor > 1e12 || !Number.isFinite(volumeMl) || volumeMl <= 0 || volumeMl > 1000)
    return { ok: false, error: "Require targetCfuPerMl in [0, 1e15], dilutionFactor in (0, 1e12], volumeMl in (0, 1000]." };
  const colonies = (targetCfuPerMl * volumeMl) / dilutionFactor;
  return finiteOk({ ok: true, colonies, tableData: { columns: ["Colonies Needed", "Value"], rows: [["Expected colonies", String(Number(colonies.toPrecision(6)))]] } });
}
