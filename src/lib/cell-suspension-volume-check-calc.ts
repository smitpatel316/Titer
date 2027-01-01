// Batch 223: Suspension volume from total cells and concentration, plus concentration from total cells and volume.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeCsusVolume(input: { totalCellsMillion?: number, concentrationMillionPerMl?: number }): Result<{ volumeMl: number; tableData: TableData }> {
  const totalCellsMillion = input?.totalCellsMillion ?? 10, concentrationMillionPerMl = input?.concentrationMillionPerMl ?? 2;
  if (!(totalCellsMillion >= 0 && totalCellsMillion <= 1000000000 && concentrationMillionPerMl > 0 && concentrationMillionPerMl <= 1000000000))
    return { ok: false, error: "Require total cells in [0, 1000000000] and concentration in (0, 1000000000]." };
  const volumeMl = totalCellsMillion / concentrationMillionPerMl;
  if (volumeMl > 1000000) return { ok: false, error: "Implied volume exceeds the supported maximum 1000000 mL." };
  return finiteOk({ ok: true, volumeMl, tableData: { columns: ["Cell Suspension Volume", "Value"], rows: [["Volume (mL)", fmt(volumeMl)]] } });
}
export function computeCsusConcentration(input: { totalCellsMillion?: number, volumeMl?: number }): Result<{ concentrationMillionPerMl: number; tableData: TableData }> {
  const totalCellsMillion = input?.totalCellsMillion ?? 10, volumeMl = input?.volumeMl ?? 5;
  if (!(totalCellsMillion >= 0 && totalCellsMillion <= 1000000000 && volumeMl > 0 && volumeMl <= 1000000))
    return { ok: false, error: "Require total cells in [0, 1000000000] and volume in (0, 1000000] mL." };
  const concentrationMillionPerMl = totalCellsMillion / volumeMl;
  if (concentrationMillionPerMl > 1000000000) return { ok: false, error: "Implied concentration exceeds the supported maximum 1000000000 million/mL." };
  return finiteOk({ ok: true, concentrationMillionPerMl, tableData: { columns: ["Cell Suspension Volume", "Value"], rows: [["Concentration (million/mL)", fmt(concentrationMillionPerMl)]] } });
}
