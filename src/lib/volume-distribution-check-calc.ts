// Batch 224: Apparent volume of distribution from dose and plasma concentration, plus concentration from dose and volume of distribution.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeVodVolume(input: { doseMg?: number, concentrationMgPerL?: number }): Result<{ volumeLiters: number; tableData: TableData }> {
  const doseMg = input?.doseMg ?? 500, concentrationMgPerL = input?.concentrationMgPerL ?? 10;
  if (!(doseMg >= 0 && doseMg <= 1000000 && concentrationMgPerL > 0 && concentrationMgPerL <= 1000000))
    return { ok: false, error: "Require dose in [0, 1000000] mg and concentration in (0, 1000000] mg/L." };
  let volumeLiters = doseMg / concentrationMgPerL;
  if (volumeLiters > 1000000000 * (1 + 1e-9)) return { ok: false, error: "Implied volume of distribution exceeds the supported maximum 1000000000." };
  volumeLiters = Math.min(volumeLiters, 1000000000);
  return finiteOk({ ok: true, volumeLiters, tableData: { columns: ["Volume of Distribution", "Value"], rows: [["Volume of distribution (L)", fmt(volumeLiters)]] } });
}
export function computeVodConcentration(input: { doseMg?: number, volumeLiters?: number }): Result<{ concentrationMgPerL: number; tableData: TableData }> {
  const doseMg = input?.doseMg ?? 500, volumeLiters = input?.volumeLiters ?? 50;
  if (!(doseMg >= 0 && doseMg <= 1000000 && volumeLiters > 0 && volumeLiters <= 1000000000))
    return { ok: false, error: "Require dose in [0, 1000000] mg and volume of distribution in (0, 1000000000] L." };
  let concentrationMgPerL = doseMg / volumeLiters;
  if (concentrationMgPerL > 1000000 * (1 + 1e-9)) return { ok: false, error: "Implied concentration exceeds the supported maximum 1000000." };
  concentrationMgPerL = Math.min(concentrationMgPerL, 1000000);
  return finiteOk({ ok: true, concentrationMgPerL, tableData: { columns: ["Volume of Distribution", "Value"], rows: [["Concentration (mg/L)", fmt(concentrationMgPerL)]] } });
}
