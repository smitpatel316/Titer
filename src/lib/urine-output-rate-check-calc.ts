// Batch 221: Urine output in mL/kg/h from volume, weight and collection time, plus volume at a given rate.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeUorRate(input: { urineVolumeMl?: number, weightKg?: number, hours?: number }): Result<{ rateMlKgH: number; tableData: TableData }> {
  const urineVolumeMl = input?.urineVolumeMl ?? 720, weightKg = input?.weightKg ?? 60, hours = input?.hours ?? 12;
  if (!Number.isFinite(urineVolumeMl) || urineVolumeMl < 0 || urineVolumeMl > 1000000 || !Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 1000 || !Number.isFinite(hours) || hours <= 0 || hours > 10000)
    return { ok: false, error: "Require urineVolumeMl in [0, 1000000], weightKg in (0, 1000], hours in (0, 10000]." };
  // Ordering candidates: weight*hours can underflow while the rate
  // is representable (1e-200 mL / 1e-200 kg / 1e-200 h -> 1e200).
  const rateCandidates = [(urineVolumeMl / weightKg) / hours, (urineVolumeMl / hours) / weightKg, urineVolumeMl / (weightKg * hours)];
  const rateMlKgH = rateCandidates.find((v) => Number.isFinite(v) && (urineVolumeMl === 0 || v !== 0)) ?? rateCandidates[0];
  return finiteOk({ ok: true, rateMlKgH, tableData: { columns: ["Urine output (mL/kg/h)", "Value"], rows: [["Urine output (mL/kg/h)", String(Number(rateMlKgH.toPrecision(6)))]] } });
}
export function computeUorVolume(input: { rateMlKgH?: number, weightKg?: number, hours?: number }): Result<{ urineVolumeMl: number; tableData: TableData }> {
  const rateMlKgH = input?.rateMlKgH ?? 1, weightKg = input?.weightKg ?? 60, hours = input?.hours ?? 12;
  if (!Number.isFinite(rateMlKgH) || rateMlKgH < 0 || rateMlKgH > 1000 || !Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 1000 || !Number.isFinite(hours) || hours <= 0 || hours > 10000)
    return { ok: false, error: "Require rateMlKgH in [0, 1000], weightKg in (0, 1000], hours in (0, 10000]." };
  const volCandidates = [(rateMlKgH * weightKg) * hours, (rateMlKgH * hours) * weightKg, rateMlKgH * (weightKg * hours)];
  const urineVolumeMl = volCandidates.find((v) => Number.isFinite(v) && (rateMlKgH === 0 || v !== 0)) ?? volCandidates[0];
  return finiteOk({ ok: true, urineVolumeMl, tableData: { columns: ["Urine volume (mL)", "Value"], rows: [["Urine volume (mL)", String(Number(urineVolumeMl.toPrecision(6)))]] } });
}
