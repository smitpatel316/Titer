// Batch 222: Total culture media volume from volume per well, well count and overage percent, plus volume per well from a total.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeCmvTotal(input: { volumePerWellMl?: number, wells?: number, overagePercent?: number }): Result<{ totalVolumeMl: number; tableData: TableData }> {
  const volumePerWellMl = input?.volumePerWellMl ?? 2, wells = input?.wells ?? 24, overagePercent = input?.overagePercent ?? 10;
  if (!(volumePerWellMl >= 0 && volumePerWellMl <= 1000 && Number.isInteger(wells) && wells >= 1 && wells <= 100000 && overagePercent >= 0 && overagePercent <= 200))
    return { ok: false, error: "Require volumePerWellMl in [0, 1000], wells an integer in [1, 100000], overagePercent in [0, 200]." };
  const totalVolumeMl = volumePerWellMl * wells * (1 + overagePercent / 100);
  return finiteOk({ ok: true, totalVolumeMl, tableData: { columns: ["Culture Media Volume", "Value"], rows: [["Total volume (mL)", fmt(totalVolumeMl)]] } });
}
export function computeCmvPerWell(input: { totalVolumeMl?: number, wells?: number, overagePercent?: number }): Result<{ volumePerWellMl: number; tableData: TableData }> {
  const totalVolumeMl = input?.totalVolumeMl ?? 52.8, wells = input?.wells ?? 24, overagePercent = input?.overagePercent ?? 10;
  if (!(totalVolumeMl >= 0 && totalVolumeMl <= 1000000000 && Number.isInteger(wells) && wells >= 1 && wells <= 100000 && overagePercent >= 0 && overagePercent <= 200))
    return { ok: false, error: "Require totalVolumeMl in [0, 1000000000], wells an integer in [1, 100000], overagePercent in [0, 200]." };
  const volumePerWellMl = totalVolumeMl / (wells * (1 + overagePercent / 100));
  if (volumePerWellMl > 1000) return { ok: false, error: "Implied volume per well exceeds the supported maximum 1000 mL." };
  return finiteOk({ ok: true, volumePerWellMl, tableData: { columns: ["Culture Media Volume", "Value"], rows: [["Volume per well (mL)", fmt(volumePerWellMl)]] } });
}
