// Batch 222: Seconds per breath from respiratory rate (60 / rate), plus rate from breath period.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeRpePeriod(input: { ratePerMin?: number }): Result<{ periodSeconds: number; tableData: TableData }> {
  const ratePerMin = input?.ratePerMin ?? 15;
  if (!(ratePerMin > 0 && ratePerMin <= 300))
    return { ok: false, error: "Require ratePerMin in (0, 300]." };
  const periodSeconds = 60 / ratePerMin;
  if (periodSeconds > 600) return { ok: false, error: "Implied breath period exceeds the supported maximum 600 s." };
  return finiteOk({ ok: true, periodSeconds, tableData: { columns: ["Respiratory Period", "Value"], rows: [["Breath period (s/breath)", fmt(periodSeconds)]] } });
}
export function computeRpeRate(input: { periodSeconds?: number }): Result<{ ratePerMin: number; tableData: TableData }> {
  const periodSeconds = input?.periodSeconds ?? 4;
  if (!(periodSeconds > 0 && periodSeconds <= 600))
    return { ok: false, error: "Require periodSeconds in (0, 600]." };
  const ratePerMin = 60 / periodSeconds;
  if (ratePerMin > 300) return { ok: false, error: "Implied respiratory rate exceeds the supported maximum 300 breaths/min." };
  return finiteOk({ ok: true, ratePerMin, tableData: { columns: ["Respiratory Period", "Value"], rows: [["Respiratory rate (breaths/min)", fmt(ratePerMin)]] } });
}
