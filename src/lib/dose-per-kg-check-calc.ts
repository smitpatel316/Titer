// Batch 220: Total dose from a mg/kg order and body weight, plus mg/kg from a total dose.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeDpkTotal(input: { doseMgPerKg?: number, weightKg?: number }): Result<{ totalDoseMg: number; tableData: TableData }> {
  const doseMgPerKg = input?.doseMgPerKg ?? 15, weightKg = input?.weightKg ?? 70;
  if (!Number.isFinite(doseMgPerKg) || doseMgPerKg < 0 || doseMgPerKg > 1000000 || !Number.isFinite(weightKg) || weightKg < 0 || weightKg > 10000)
    return { ok: false, error: "Require doseMgPerKg in [0, 1000000], weightKg in [0, 10000]." };
  const totalDoseMg = doseMgPerKg * weightKg;
  return finiteOk({ ok: true, totalDoseMg, tableData: { columns: ["Total Dose", "Value"], rows: [["Total dose (mg)", String(Number(totalDoseMg.toPrecision(6)))]] } });
}
export function computeDpkPerKg(input: { totalDoseMg?: number, weightKg?: number }): Result<{ doseMgPerKg: number; tableData: TableData }> {
  const totalDoseMg = input?.totalDoseMg ?? 1050, weightKg = input?.weightKg ?? 70;
  if (!Number.isFinite(totalDoseMg) || totalDoseMg < 0 || totalDoseMg > 1000000000000 || !Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 10000)
    return { ok: false, error: "Require totalDoseMg in [0, 1000000000000], weightKg in (0, 10000]." };
  const doseMgPerKg = totalDoseMg / weightKg;
  return finiteOk({ ok: true, doseMgPerKg, tableData: { columns: ["mg/kg", "Value"], rows: [["Dose (mg/kg)", String(Number(doseMgPerKg.toPrecision(6)))]] } });
}
