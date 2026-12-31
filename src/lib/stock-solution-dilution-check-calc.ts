// Batch 219: Stock volume and diluent for a target concentration/volume (C1V1=C2V2), plus dilution factor.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

const concOk = (x: number) => Number.isFinite(x) && x > 0 && x <= 1e12;
export function computeStkVolume(input: { stockConc?: number; targetConc?: number; targetVolumeMl?: number }): Result<{ stockVolumeMl: number; diluentMl: number; tableData: TableData }> {
  const stockConc = input?.stockConc ?? 100, targetConc = input?.targetConc ?? 10, targetVolumeMl = input?.targetVolumeMl ?? 50;
  if (!concOk(stockConc) || !concOk(targetConc) || targetConc > stockConc || !Number.isFinite(targetVolumeMl) || targetVolumeMl <= 0 || targetVolumeMl > 1e6)
    return { ok: false, error: "Require concentrations in (0, 1e12] with target <= stock, targetVolumeMl in (0, 1e6]." };
  // Ratio first: target<=stock so the ratio is <=1 and the volume
  // is representable even when target*volume overflows.
  const ratioFirst = (targetConc / stockConc) * targetVolumeMl;
  // Ratio can underflow to 0 for a representable volume (CR
  // #1031); target*volume is bounded by 1e12*1e6=1e18, so the
  // multiplication-first fallback cannot overflow.
  const stockVolumeMl = ratioFirst !== 0 ? ratioFirst : (targetConc * targetVolumeMl) / stockConc;
  const diluentMl = targetVolumeMl - stockVolumeMl;
  return finiteOk({ ok: true, stockVolumeMl, diluentMl, tableData: { columns: ["Stock Solution Dilution", "Value"], rows: [["Stock volume (mL)", String(Number(stockVolumeMl.toPrecision(6)))], ["Diluent (mL)", String(Number(diluentMl.toPrecision(6)))]] } });
}
export function computeStkFactor(input: { stockConc?: number; targetConc?: number }): Result<{ dilutionFactor: number; tableData: TableData }> {
  const stockConc = input?.stockConc ?? 100, targetConc = input?.targetConc ?? 10;
  if (!concOk(stockConc) || !concOk(targetConc) || targetConc > stockConc)
    return { ok: false, error: "Require concentrations in (0, 1e12] with target <= stock." };
  const dilutionFactor = stockConc / targetConc;
  return finiteOk({ ok: true, dilutionFactor, tableData: { columns: ["Dilution Factor", "Value"], rows: [["Dilution factor (x)", String(Number(dilutionFactor.toPrecision(6)))]] } });
}
