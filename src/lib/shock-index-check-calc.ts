// Batch 221: Shock index (heart rate / systolic BP), plus heart rate implied by a shock index.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeShiIndex(input: { heartRateBpm?: number, systolicBpMmHg?: number }): Result<{ shockIndex: number; tableData: TableData }> {
  const heartRateBpm = input?.heartRateBpm ?? 90, systolicBpMmHg = input?.systolicBpMmHg ?? 120;
  if (!Number.isFinite(heartRateBpm) || heartRateBpm <= 0 || heartRateBpm > 400 || !Number.isFinite(systolicBpMmHg) || systolicBpMmHg <= 0 || systolicBpMmHg > 400)
    return { ok: false, error: "Require heartRateBpm in (0, 400], systolicBpMmHg in (0, 400]." };
  const shockIndex = heartRateBpm / systolicBpMmHg;
  return finiteOk({ ok: true, shockIndex, tableData: { columns: ["Shock index", "Value"], rows: [["Shock index", String(Number(shockIndex.toPrecision(6)))]] } });
}
export function computeShiHr(input: { shockIndex?: number, systolicBpMmHg?: number }): Result<{ heartRateBpm: number; tableData: TableData }> {
  const shockIndex = input?.shockIndex ?? 0.75, systolicBpMmHg = input?.systolicBpMmHg ?? 120;
  if (!Number.isFinite(shockIndex) || shockIndex <= 0 || shockIndex > 10 || !Number.isFinite(systolicBpMmHg) || systolicBpMmHg <= 0 || systolicBpMmHg > 400)
    return { ok: false, error: "Require shockIndex in (0, 10], systolicBpMmHg in (0, 400]." };
  const heartRateBpm = shockIndex * systolicBpMmHg;
  if (heartRateBpm > 400) return { ok: false, error: "Implied heart rate exceeds the supported maximum 400 bpm." };
  return finiteOk({ ok: true, heartRateBpm, tableData: { columns: ["Heart rate (bpm)", "Value"], rows: [["Heart rate (bpm)", String(Number(heartRateBpm.toPrecision(6)))]] } });
}
