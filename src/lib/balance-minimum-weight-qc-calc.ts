// Batch 218: USP-style balance minimum weight and weighing margin gate.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const pos = (x: number) => Number.isFinite(x) && x > 0 && x <= 1e12;

export function computeBalMinWeight(input: { repeatabilitySdMg?: number; tolerancePct?: number }): Result<{ minWeightMg: number; tableData: TableData }> {
  const sd = input?.repeatabilitySdMg ?? 0.1, tol = input?.tolerancePct ?? 0.1;
  if (!pos(sd) || !pos(tol) || tol > 100)
    return { ok: false, error: "Require repeatabilitySdMg > 0 and tolerancePct in (0, 100]." };
  // Minimum weight where 2*SD / weight <= tolerance (USP <41> form).
  const minWeightMg = (2 * sd) / (tol / 100);
  return finiteOk({ ok: true, minWeightMg, tableData: { columns: ["Balance Minimum Weight", "Value"], rows: [["Minimum weight (mg)", minWeightMg.toFixed(1)], ["Repeatability SD (mg)", String(sd)], ["Tolerance %", String(tol)]] } });
}

export function computeBalWeighingGate(input: { sampleMg?: number; minWeightMg?: number }): Result<{ marginPct: number; status: string; tableData: TableData }> {
  const sample = input?.sampleMg ?? 250, min = input?.minWeightMg ?? 200;
  if (!pos(sample) || !pos(min)) return { ok: false, error: "Require sampleMg and minWeightMg > 0." };
  const marginPct = ((sample - min) / min) * 100;
  const status = sample >= min ? "PASS (sample at or above minimum weight)" : "BELOW MINIMUM (increase sample or use finer balance)";
  return finiteOk({ ok: true, marginPct, status, tableData: { columns: ["Weighing Gate", "Value"], rows: [["Margin %", `${marginPct.toFixed(1)}%`], ["Status", status]] } });
}
