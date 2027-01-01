// Batch 221: Free (unbound) concentration from total concentration and free fraction, plus total from free.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeFdcFree(input: { totalConcentration?: number, freeFractionPercent?: number }): Result<{ freeConcentration: number; tableData: TableData }> {
  const totalConcentration = input?.totalConcentration ?? 100, freeFractionPercent = input?.freeFractionPercent ?? 5;
  if (!Number.isFinite(totalConcentration) || totalConcentration < 0 || totalConcentration > 1000000000000 || !Number.isFinite(freeFractionPercent) || freeFractionPercent < 0 || freeFractionPercent > 100)
    return { ok: false, error: "Require totalConcentration in [0, 1000000000000], freeFractionPercent in [0, 100]." };
  const freeConcentration = totalConcentration * freeFractionPercent / 100;
  return finiteOk({ ok: true, freeConcentration, tableData: { columns: ["Free concentration", "Value"], rows: [["Free concentration", String(Number(freeConcentration.toPrecision(6)))]] } });
}
export function computeFdcTotal(input: { freeConcentration?: number, freeFractionPercent?: number }): Result<{ totalConcentration: number; tableData: TableData }> {
  const freeConcentration = input?.freeConcentration ?? 5, freeFractionPercent = input?.freeFractionPercent ?? 5;
  if (!Number.isFinite(freeConcentration) || freeConcentration < 0 || freeConcentration > 1000000000000 || !Number.isFinite(freeFractionPercent) || freeFractionPercent <= 0 || freeFractionPercent > 100)
    return { ok: false, error: "Require freeConcentration in [0, 1000000000000], freeFractionPercent in (0, 100]." };
  const totalCandidates = [(freeConcentration / freeFractionPercent) * 100, freeConcentration * (100 / freeFractionPercent), freeConcentration * 100 / freeFractionPercent];
  const totalConcentration = totalCandidates.find((v) => Number.isFinite(v) && (freeConcentration === 0 || v !== 0)) ?? totalCandidates[0];
  return finiteOk({ ok: true, totalConcentration, tableData: { columns: ["Total concentration", "Value"], rows: [["Total concentration", String(Number(totalConcentration.toPrecision(6)))]] } });
}
