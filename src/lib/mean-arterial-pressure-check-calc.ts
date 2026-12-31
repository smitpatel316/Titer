// Batch 218: MAP, pulse pressure and shock index.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const bp = (x: number) => Number.isFinite(x) && x > 0 && x <= 400;

export function computeMapCalc(input: { systolicMmHg?: number; diastolicMmHg?: number }): Result<{ mapMmHg: number; pulsePressureMmHg: number; tableData: TableData }> {
  const sys = input?.systolicMmHg ?? 120, dia = input?.diastolicMmHg ?? 80;
  if (!bp(sys) || !bp(dia) || sys <= dia)
    return { ok: false, error: "Require systolic > diastolic, both in (0, 400] mmHg." };
  const mapMmHg = (sys + 2 * dia) / 3;
  const pulsePressureMmHg = sys - dia;
  return finiteOk({ ok: true, mapMmHg, pulsePressureMmHg, tableData: { columns: ["Mean Arterial Pressure", "Value"], rows: [["MAP (mmHg)", mapMmHg.toFixed(1)], ["Pulse pressure (mmHg)", pulsePressureMmHg.toFixed(0)]] } });
}

export function computeMapShockIndex(input: { heartRateBpm?: number; systolicMmHg?: number }): Result<{ shockIndex: number; status: string; tableData: TableData }> {
  const hr = input?.heartRateBpm ?? 90, sys = input?.systolicMmHg ?? 120;
  if (!Number.isFinite(hr) || hr <= 0 || hr > 300 || !bp(sys))
    return { ok: false, error: "Require heartRateBpm in (0, 300] and systolicMmHg in (0, 400]." };
  const shockIndex = hr / sys;
  const status = shockIndex < 0.5 ? "LOW (< 0.5)" : shockIndex < 0.7 ? "NORMAL (0.5-0.7)" : shockIndex < 0.9 ? "BORDERLINE (0.7-0.9)" : "ELEVATED (>= 0.9)";
  return finiteOk({ ok: true, shockIndex, status, tableData: { columns: ["Shock Index", "Value"], rows: [["Shock index (HR/SBP)", shockIndex.toFixed(2)], ["Band", status]] } });
}
