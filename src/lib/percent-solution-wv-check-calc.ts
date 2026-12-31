// Batch 219: Percent weight/volume to mg/mL conversion, plus grams needed for a volume at a given % w/v.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

const pctOk = (x: number) => Number.isFinite(x) && x >= 0 && x <= 1000;
export function computePswMgMl(input: { percentWv?: number }): Result<{ mgPerMl: number; tableData: TableData }> {
  const percentWv = input?.percentWv ?? 5;
  if (!pctOk(percentWv)) return { ok: false, error: "Require percentWv in [0, 1000]." };
  const mgPerMl = percentWv * 10;
  return finiteOk({ ok: true, mgPerMl, tableData: { columns: ["Percent Solution (w/v)", "Value"], rows: [["Concentration (mg/mL)", String(Number(mgPerMl.toPrecision(6)))], ["Concentration (g/100 mL)", String(Number(percentWv.toPrecision(6)))]] } });
}
export function computePswGrams(input: { percentWv?: number; volumeMl?: number }): Result<{ grams: number; tableData: TableData }> {
  const percentWv = input?.percentWv ?? 5, volumeMl = input?.volumeMl ?? 200;
  if (!pctOk(percentWv) || !Number.isFinite(volumeMl) || volumeMl <= 0 || volumeMl > 1e7)
    return { ok: false, error: "Require percentWv in [0, 1000], volumeMl in (0, 1e7]." };
  const grams = (percentWv / 100) * volumeMl;
  return finiteOk({ ok: true, grams, tableData: { columns: ["Grams Needed", "Value"], rows: [["Solute (g)", String(Number(grams.toPrecision(6)))]] } });
}
