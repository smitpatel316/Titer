// Batch 227: Fluid intake per kilogram from total fluid intake and body weight, plus total fluid intake from intake per kilogram and body weight.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeFipPerKg(input: { totalFluidMl?: number, bodyWeightKg?: number }): Result<{ fluidPerKgMl: number; tableData: TableData }> {
  const totalFluidMl = input?.totalFluidMl ?? 2100, bodyWeightKg = input?.bodyWeightKg ?? 70;
  if (!(totalFluidMl >= 0 && totalFluidMl <= 1000000000 && bodyWeightKg > 0 && bodyWeightKg <= 10000 && totalFluidMl / bodyWeightKg <= 1000000))
    return { ok: false, error: "Require total fluid intake in [0, 1000000000] mL, body weight in (0, 10000] kg, and an implied intake <= 1000000 mL/kg." };
  const fluidPerKgMl = totalFluidMl / bodyWeightKg;
  return finiteOk({ ok: true, fluidPerKgMl, tableData: { columns: ["Fluid Intake per kg", "Value"], rows: [["Fluid intake (mL/kg)", fmt(fluidPerKgMl)]] } });
}
export function computeFipTotal(input: { fluidPerKgMl?: number, bodyWeightKg?: number }): Result<{ totalFluidMl: number; tableData: TableData }> {
  const fluidPerKgMl = input?.fluidPerKgMl ?? 30, bodyWeightKg = input?.bodyWeightKg ?? 70;
  if (!(fluidPerKgMl >= 0 && fluidPerKgMl <= 1000000 && bodyWeightKg > 0 && bodyWeightKg <= 10000 && fluidPerKgMl * bodyWeightKg <= 1000000000))
    return { ok: false, error: "Require fluid intake in [0, 1000000] mL/kg, body weight in (0, 10000] kg, and an implied total intake <= 1000000000 mL." };
  const totalFluidMl = fluidPerKgMl * bodyWeightKg;
  return finiteOk({ ok: true, totalFluidMl, tableData: { columns: ["Fluid Intake per kg", "Value"], rows: [["Total fluid intake (mL)", fmt(totalFluidMl)]] } });
}
