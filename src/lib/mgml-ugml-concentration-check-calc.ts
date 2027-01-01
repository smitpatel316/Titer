// Batch 222: Convert concentration between mg/mL and ug/mL (1 mg/mL = 1000 ug/mL), both directions.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeCucUgPerMl(input: { mgPerMl?: number }): Result<{ ugPerMl: number; tableData: TableData }> {
  const mgPerMl = input?.mgPerMl ?? 1.5;
  if (!(mgPerMl >= 0 && mgPerMl <= 1000000))
    return { ok: false, error: "Require mgPerMl in [0, 1000000]." };
  const ugPerMl = mgPerMl * 1000;
  return finiteOk({ ok: true, ugPerMl, tableData: { columns: ["Concentration mg/mL to ug/mL", "Value"], rows: [["Concentration (ug/mL)", fmt(ugPerMl)]] } });
}
export function computeCucMgPerMl(input: { ugPerMl?: number }): Result<{ mgPerMl: number; tableData: TableData }> {
  const ugPerMl = input?.ugPerMl ?? 1500;
  if (!(ugPerMl >= 0 && ugPerMl <= 1000000000))
    return { ok: false, error: "Require ugPerMl in [0, 1000000000]." };
  const mgPerMl = ugPerMl / 1000;
  return finiteOk({ ok: true, mgPerMl, tableData: { columns: ["Concentration mg/mL to ug/mL", "Value"], rows: [["Concentration (mg/mL)", fmt(mgPerMl)]] } });
}
