// Batch 220: Target heart rate from age-predicted maximum (220-age) and intensity, plus intensity of a target rate.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeThrTarget(input: { ageYears?: number, intensityPercent?: number }): Result<{ targetHeartRateBpm: number; tableData: TableData }> {
  const ageYears = input?.ageYears ?? 40, intensityPercent = input?.intensityPercent ?? 70;
  if (!Number.isFinite(ageYears) || ageYears < 0 || ageYears > 120 || !Number.isFinite(intensityPercent) || intensityPercent < 0 || intensityPercent > 100)
    return { ok: false, error: "Require ageYears in [0, 120], intensityPercent in [0, 100]." };
  const targetHeartRateBpm = (220 - ageYears) * (intensityPercent / 100);
  return finiteOk({ ok: true, targetHeartRateBpm, tableData: { columns: ["Target Rate", "Value"], rows: [["Target heart rate (bpm)", String(Number(targetHeartRateBpm.toPrecision(6)))]] } });
}
export function computeThrIntensity(input: { ageYears?: number, targetHeartRateBpm?: number }): Result<{ intensityPercent: number; tableData: TableData }> {
  const ageYears = input?.ageYears ?? 40, targetHeartRateBpm = input?.targetHeartRateBpm ?? 126;
  if (!Number.isFinite(ageYears) || ageYears < 0 || ageYears > 120 || !Number.isFinite(targetHeartRateBpm) || targetHeartRateBpm < 0 || targetHeartRateBpm > 300)
    return { ok: false, error: "Require ageYears in [0, 120], targetHeartRateBpm in [0, 300]." };
  if (targetHeartRateBpm > 220 - ageYears) return { ok: false, error: "Target heart rate cannot exceed the age-predicted maximum (220 - age)." };
  const intensityPercent = (targetHeartRateBpm / (220 - ageYears)) * 100;
  return finiteOk({ ok: true, intensityPercent, tableData: { columns: ["Intensity", "Value"], rows: [["Intensity (% of max)", String(Number(intensityPercent.toPrecision(6)))]] } });
}
