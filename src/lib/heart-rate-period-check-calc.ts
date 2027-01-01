// Batch 223: Seconds per beat from heart rate in beats per minute, plus heart rate from seconds per beat.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeHrpPeriod(input: { heartRateBpm?: number }): Result<{ periodSeconds: number; tableData: TableData }> {
  const heartRateBpm = input?.heartRateBpm ?? 60;
  if (!(heartRateBpm >= 1 && heartRateBpm <= 300))
    return { ok: false, error: "Require heart rate in [1, 300] bpm." };
  const periodSeconds = 60 / heartRateBpm;
  return finiteOk({ ok: true, periodSeconds, tableData: { columns: ["Heart Rate Period", "Value"], rows: [["Period (seconds/beat)", fmt(periodSeconds)]] } });
}
export function computeHrpRate(input: { periodSeconds?: number }): Result<{ heartRateBpm: number; tableData: TableData }> {
  const periodSeconds = input?.periodSeconds ?? 1;
  if (!(periodSeconds >= 0.2 && periodSeconds <= 60))
    return { ok: false, error: "Require period in [0.2, 60] seconds per beat." };
  const heartRateBpm = 60 / periodSeconds;
  return finiteOk({ ok: true, heartRateBpm, tableData: { columns: ["Heart Rate Period", "Value"], rows: [["Heart rate (bpm)", fmt(heartRateBpm)]] } });
}
