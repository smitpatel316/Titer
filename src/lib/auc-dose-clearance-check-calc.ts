// Batch 218: linear-PK AUC = dose / clearance and inverse.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const pos = (x: number) => Number.isFinite(x) && x > 0 && x <= 1e12;

export function computeAucFromDose(input: { doseMg?: number; clearanceLh?: number }): Result<{ aucMgHPerL: number; tableData: TableData }> {
  const dose = input?.doseMg ?? 500, cl = input?.clearanceLh ?? 5;
  if (!pos(dose) || !pos(cl)) return { ok: false, error: "Require doseMg and clearanceLh > 0." };
  const aucMgHPerL = dose / cl;
  return finiteOk({ ok: true, aucMgHPerL, tableData: { columns: ["AUC from Dose", "Value"], rows: [["AUC (mg-h/L)", String(Number(aucMgHPerL.toPrecision(4)))], ["Dose (mg)", String(dose)], ["Clearance (L/h)", String(cl)]] } });
}

export function computeAucClearance(input: { doseMg?: number; aucMgHPerL?: number }): Result<{ clearanceLh: number; tableData: TableData }> {
  const dose = input?.doseMg ?? 500, auc = input?.aucMgHPerL ?? 100;
  if (!pos(dose) || !pos(auc)) return { ok: false, error: "Require doseMg and aucMgHPerL > 0." };
  const clearanceLh = dose / auc;
  return finiteOk({ ok: true, clearanceLh, tableData: { columns: ["Clearance from AUC", "Value"], rows: [["Clearance (L/h)", String(Number(clearanceLh.toPrecision(4)))], ["Dose (mg)", String(dose)], ["AUC (mg-h/L)", String(auc)]] } });
}
