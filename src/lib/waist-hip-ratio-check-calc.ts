// Batch 225: Waist-hip ratio from waist and hip circumferences, plus waist circumference from ratio and hip circumference.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeWhrRatio(input: { waistCm?: number, hipCm?: number }): Result<{ waistHipRatio: number; tableData: TableData }> {
  const waistCm = input?.waistCm ?? 84, hipCm = input?.hipCm ?? 100;
  if (!(waistCm >= 0 && waistCm <= 1000 && hipCm > 0 && hipCm <= 1000 && waistCm / hipCm <= 10))
    return { ok: false, error: "Require waist circumference in [0, 1000] cm, hip circumference in (0, 1000] cm, and an implied ratio <= 10." };
  const waistHipRatio = waistCm / hipCm;
  return finiteOk({ ok: true, waistHipRatio, tableData: { columns: ["Waist-Hip Ratio", "Value"], rows: [["Waist-hip ratio", fmt(waistHipRatio)]] } });
}
export function computeWhrWaist(input: { waistHipRatio?: number, hipCm?: number }): Result<{ waistCm: number; tableData: TableData }> {
  const waistHipRatio = input?.waistHipRatio ?? 0.84, hipCm = input?.hipCm ?? 100;
  if (!(waistHipRatio >= 0 && waistHipRatio <= 10 && hipCm > 0 && hipCm <= 1000 && waistHipRatio * hipCm <= 1000))
    return { ok: false, error: "Require waist-hip ratio in [0, 10], hip circumference in (0, 1000] cm, and an implied waist circumference <= 1000 cm." };
  const waistCm = waistHipRatio * hipCm;
  return finiteOk({ ok: true, waistCm, tableData: { columns: ["Waist-Hip Ratio", "Value"], rows: [["Waist circumference (cm)", fmt(waistCm)]] } });
}
