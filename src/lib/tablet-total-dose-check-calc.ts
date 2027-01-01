// Batch 222: Total dose from a whole tablet count and strength per tablet, plus strength per tablet from a total and count.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeTtdTotal(input: { tabletCount?: number, strengthMgPerTablet?: number }): Result<{ totalDoseMg: number; tableData: TableData }> {
  const tabletCount = input?.tabletCount ?? 2, strengthMgPerTablet = input?.strengthMgPerTablet ?? 250;
  if (!(Number.isInteger(tabletCount) && tabletCount >= 1 && tabletCount <= 10000 && strengthMgPerTablet >= 0 && strengthMgPerTablet <= 10000))
    return { ok: false, error: "Require tabletCount an integer in [1, 10000] and strengthMgPerTablet in [0, 10000]." };
  const totalDoseMg = tabletCount * strengthMgPerTablet;
  return finiteOk({ ok: true, totalDoseMg, tableData: { columns: ["Tablet Total Dose", "Value"], rows: [["Total dose (mg)", fmt(totalDoseMg)]] } });
}
export function computeTtdStrength(input: { totalDoseMg?: number, tabletCount?: number }): Result<{ strengthMgPerTablet: number; tableData: TableData }> {
  const totalDoseMg = input?.totalDoseMg ?? 500, tabletCount = input?.tabletCount ?? 2;
  if (!(totalDoseMg >= 0 && totalDoseMg <= 100000000 && Number.isInteger(tabletCount) && tabletCount >= 1 && tabletCount <= 10000))
    return { ok: false, error: "Require totalDoseMg in [0, 100000000] and tabletCount an integer in [1, 10000]." };
  const strengthMgPerTablet = totalDoseMg / tabletCount;
  if (strengthMgPerTablet > 10000) return { ok: false, error: "Implied strength exceeds the supported maximum 10000 mg/tablet." };
  return finiteOk({ ok: true, strengthMgPerTablet, tableData: { columns: ["Tablet Total Dose", "Value"], rows: [["Strength (mg/tablet)", fmt(strengthMgPerTablet)]] } });
}
