// Batch 224: Water intake per kilogram from total water volume and body weight, plus total water volume from intake per kilogram and body weight.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeWipPerKg(input: { totalWaterMl?: number, bodyWeightKg?: number }): Result<{ waterMlPerKg: number; tableData: TableData }> {
  const totalWaterMl = input?.totalWaterMl ?? 2100, bodyWeightKg = input?.bodyWeightKg ?? 70;
  if (!(totalWaterMl >= 0 && totalWaterMl <= 100000 && bodyWeightKg > 0 && bodyWeightKg <= 1000))
    return { ok: false, error: "Require total water in [0, 100000] mL and body weight in (0, 1000] kg." };
  let waterMlPerKg = totalWaterMl / bodyWeightKg;
  if (waterMlPerKg > 100000 * (1 + 1e-9)) return { ok: false, error: "Implied water intake per kg exceeds the supported maximum 100000." };
  waterMlPerKg = Math.min(waterMlPerKg, 100000);
  return finiteOk({ ok: true, waterMlPerKg, tableData: { columns: ["Water Intake per kg", "Value"], rows: [["Water intake (mL/kg)", fmt(waterMlPerKg)]] } });
}
export function computeWipTotal(input: { waterMlPerKg?: number, bodyWeightKg?: number }): Result<{ totalWaterMl: number; tableData: TableData }> {
  const waterMlPerKg = input?.waterMlPerKg ?? 30, bodyWeightKg = input?.bodyWeightKg ?? 70;
  if (!(waterMlPerKg >= 0 && waterMlPerKg <= 100000 && bodyWeightKg > 0 && bodyWeightKg <= 1000))
    return { ok: false, error: "Require water intake in [0, 100000] mL/kg and body weight in (0, 1000] kg." };
  let totalWaterMl = waterMlPerKg * bodyWeightKg;
  if (totalWaterMl > 100000 * (1 + 1e-9)) return { ok: false, error: "Implied total water volume exceeds the supported maximum 100000." };
  totalWaterMl = Math.min(totalWaterMl, 100000);
  return finiteOk({ ok: true, totalWaterMl, tableData: { columns: ["Water Intake per kg", "Value"], rows: [["Total water (mL)", fmt(totalWaterMl)]] } });
}
