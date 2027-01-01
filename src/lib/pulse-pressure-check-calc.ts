// Batch 224: Pulse pressure as systolic minus diastolic pressure, plus systolic pressure from diastolic pressure and pulse pressure.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computePprPulse(input: { systolicMmHg?: number, diastolicMmHg?: number }): Result<{ pulsePressureMmHg: number; tableData: TableData }> {
  const systolicMmHg = input?.systolicMmHg ?? 120, diastolicMmHg = input?.diastolicMmHg ?? 80;
  if (!(systolicMmHg >= 0 && systolicMmHg <= 1000 && diastolicMmHg >= 0 && diastolicMmHg <= 1000 && systolicMmHg >= diastolicMmHg))
    return { ok: false, error: "Require systolic and diastolic pressures in [0, 1000] mmHg with systolic >= diastolic." };
  const pulsePressureMmHg = systolicMmHg - diastolicMmHg;
  return finiteOk({ ok: true, pulsePressureMmHg, tableData: { columns: ["Pulse Pressure", "Value"], rows: [["Pulse pressure (mmHg)", fmt(pulsePressureMmHg)]] } });
}
export function computePprSystolic(input: { diastolicMmHg?: number, pulsePressureMmHg?: number }): Result<{ systolicMmHg: number; tableData: TableData }> {
  const diastolicMmHg = input?.diastolicMmHg ?? 80, pulsePressureMmHg = input?.pulsePressureMmHg ?? 40;
  if (!(diastolicMmHg >= 0 && diastolicMmHg <= 1000 && pulsePressureMmHg >= 0 && pulsePressureMmHg <= 1000 && diastolicMmHg + pulsePressureMmHg <= 1000))
    return { ok: false, error: "Require diastolic pressure and pulse pressure in [0, 1000] mmHg with an implied systolic pressure <= 1000 mmHg." };
  const systolicMmHg = diastolicMmHg + pulsePressureMmHg;
  return finiteOk({ ok: true, systolicMmHg, tableData: { columns: ["Pulse Pressure", "Value"], rows: [["Systolic pressure (mmHg)", fmt(systolicMmHg)]] } });
}
