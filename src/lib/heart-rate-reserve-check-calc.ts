// Batch 225: Heart rate reserve as maximum minus resting heart rate, plus maximum heart rate from resting rate and reserve.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeHrrReserve(input: { maxHeartRateBpm?: number, restingHeartRateBpm?: number }): Result<{ heartRateReserveBpm: number; tableData: TableData }> {
  const maxHeartRateBpm = input?.maxHeartRateBpm ?? 180, restingHeartRateBpm = input?.restingHeartRateBpm ?? 60;
  if (!(maxHeartRateBpm >= 0 && maxHeartRateBpm <= 300 && restingHeartRateBpm >= 0 && restingHeartRateBpm <= 300 && maxHeartRateBpm >= restingHeartRateBpm))
    return { ok: false, error: "Require maximum and resting heart rates in [0, 300] bpm with maximum >= resting." };
  const heartRateReserveBpm = maxHeartRateBpm - restingHeartRateBpm;
  return finiteOk({ ok: true, heartRateReserveBpm, tableData: { columns: ["Heart Rate Reserve", "Value"], rows: [["Heart rate reserve (bpm)", fmt(heartRateReserveBpm)]] } });
}
export function computeHrrMaximum(input: { restingHeartRateBpm?: number, heartRateReserveBpm?: number }): Result<{ maxHeartRateBpm: number; tableData: TableData }> {
  const restingHeartRateBpm = input?.restingHeartRateBpm ?? 60, heartRateReserveBpm = input?.heartRateReserveBpm ?? 120;
  if (!(restingHeartRateBpm >= 0 && restingHeartRateBpm <= 300 && heartRateReserveBpm >= 0 && heartRateReserveBpm <= 300 && restingHeartRateBpm + heartRateReserveBpm <= 300))
    return { ok: false, error: "Require resting heart rate and reserve in [0, 300] bpm with an implied maximum heart rate <= 300 bpm." };
  const maxHeartRateBpm = restingHeartRateBpm + heartRateReserveBpm;
  return finiteOk({ ok: true, maxHeartRateBpm, tableData: { columns: ["Heart Rate Reserve", "Value"], rows: [["Maximum heart rate (bpm)", fmt(maxHeartRateBpm)]] } });
}
