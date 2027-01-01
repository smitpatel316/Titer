// Batch 223: Total dose from dose per square metre and body surface area, plus dose per square metre from total and area.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeSadtTotal(input: { doseMgPerM2?: number, bodySurfaceAreaM2?: number }): Result<{ totalDoseMg: number; tableData: TableData }> {
  const doseMgPerM2 = input?.doseMgPerM2 ?? 75, bodySurfaceAreaM2 = input?.bodySurfaceAreaM2 ?? 1.8;
  if (!(doseMgPerM2 >= 0 && doseMgPerM2 <= 1000000 && bodySurfaceAreaM2 > 0 && bodySurfaceAreaM2 <= 10))
    return { ok: false, error: "Require dose in [0, 1000000] mg/m2 and body surface area in (0, 10] m2." };
  const totalDoseMg = doseMgPerM2 * bodySurfaceAreaM2;
  return finiteOk({ ok: true, totalDoseMg, tableData: { columns: ["Surface Area Dose Total", "Value"], rows: [["Total dose (mg)", fmt(totalDoseMg)]] } });
}
export function computeSadtPerM2(input: { totalDoseMg?: number, bodySurfaceAreaM2?: number }): Result<{ doseMgPerM2: number; tableData: TableData }> {
  const totalDoseMg = input?.totalDoseMg ?? 135, bodySurfaceAreaM2 = input?.bodySurfaceAreaM2 ?? 1.8;
  if (!(totalDoseMg >= 0 && totalDoseMg <= 10000000 && bodySurfaceAreaM2 > 0 && bodySurfaceAreaM2 <= 10))
    return { ok: false, error: "Require total dose in [0, 10000000] mg and body surface area in (0, 10] m2." };
  const rawDose = totalDoseMg / bodySurfaceAreaM2;
  if (rawDose > 1000000 * (1 + 1e-9)) return { ok: false, error: "Implied dose exceeds the supported maximum 1000000 mg/m2." };
  const doseMgPerM2 = Math.min(rawDose, 1000000);
  return finiteOk({ ok: true, doseMgPerM2, tableData: { columns: ["Surface Area Dose Total", "Value"], rows: [["Dose (mg/m2)", fmt(doseMgPerM2)]] } });
}
