// Batch 220: Albumin-corrected calcium (Payne), plus measured calcium implied by a corrected value.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeCcaCorrected(input: { measuredCalciumMgDl?: number, albuminGDl?: number }): Result<{ correctedCalciumMgDl: number; tableData: TableData }> {
  const measuredCalciumMgDl = input?.measuredCalciumMgDl ?? 8.5, albuminGDl = input?.albuminGDl ?? 2.5;
  if (!Number.isFinite(measuredCalciumMgDl) || measuredCalciumMgDl < 0 || measuredCalciumMgDl > 100 || !Number.isFinite(albuminGDl) || albuminGDl < 0 || albuminGDl > 20)
    return { ok: false, error: "Require measuredCalciumMgDl in [0, 100], albuminGDl in [0, 20]." };
  const rawCorrected = measuredCalciumMgDl + 0.8 * (4.0 - albuminGDl);
  const correctedCalciumMgDl = rawCorrected < 0 && rawCorrected > -1e-9 ? 0 : rawCorrected;
  if (correctedCalciumMgDl < 0) return { ok: false, error: "Payne correction gives a negative calcium for this combination; check measured calcium/albumin." };
  return finiteOk({ ok: true, correctedCalciumMgDl, tableData: { columns: ["Corrected Calcium", "Value"], rows: [["Corrected calcium (mg/dL)", String(Number(correctedCalciumMgDl.toPrecision(6)))]] } });
}
export function computeCcaMeasured(input: { correctedCalciumMgDl?: number, albuminGDl?: number }): Result<{ measuredCalciumMgDl: number; tableData: TableData }> {
  const correctedCalciumMgDl = input?.correctedCalciumMgDl ?? 9.7, albuminGDl = input?.albuminGDl ?? 2.5;
  if (!Number.isFinite(correctedCalciumMgDl) || correctedCalciumMgDl < 0 || correctedCalciumMgDl > 100 || !Number.isFinite(albuminGDl) || albuminGDl < 0 || albuminGDl > 20)
    return { ok: false, error: "Require correctedCalciumMgDl in [0, 100], albuminGDl in [0, 20]." };
  const rawMeasured = correctedCalciumMgDl - 0.8 * (4.0 - albuminGDl);
  const measuredCalciumMgDl = rawMeasured < 0 && rawMeasured > -1e-9 ? 0 : rawMeasured;
  if (measuredCalciumMgDl < 0) return { ok: false, error: "Implied measured calcium is negative for this combination; check corrected calcium/albumin." };
  return finiteOk({ ok: true, measuredCalciumMgDl, tableData: { columns: ["Measured Calcium", "Value"], rows: [["Measured calcium (mg/dL)", String(Number(measuredCalciumMgDl.toPrecision(6)))]] } });
}
