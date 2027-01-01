// Batch 221: Percent weight change from initial to final weight, plus final weight at a given percent change.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeWcpPercent(input: { initialWeightKg?: number, finalWeightKg?: number }): Result<{ changePercent: number; tableData: TableData }> {
  const initialWeightKg = input?.initialWeightKg ?? 80, finalWeightKg = input?.finalWeightKg ?? 76;
  if (!Number.isFinite(initialWeightKg) || initialWeightKg <= 0 || initialWeightKg > 1000 || !Number.isFinite(finalWeightKg) || finalWeightKg <= 0 || finalWeightKg > 1000)
    return { ok: false, error: "Require initialWeightKg in (0, 1000], finalWeightKg in (0, 1000]." };
  const changePercent = 100 * (finalWeightKg - initialWeightKg) / initialWeightKg;
  return finiteOk({ ok: true, changePercent, tableData: { columns: ["Weight change (%)", "Value"], rows: [["Weight change (%)", String(Number(changePercent.toPrecision(6)))]] } });
}
export function computeWcpFinal(input: { initialWeightKg?: number, changePercent?: number }): Result<{ finalWeightKg: number; tableData: TableData }> {
  const initialWeightKg = input?.initialWeightKg ?? 80, changePercent = input?.changePercent ?? -5;
  if (!Number.isFinite(initialWeightKg) || initialWeightKg <= 0 || initialWeightKg > 1000 || !Number.isFinite(changePercent) || changePercent <= -100 || changePercent > 10000)
    return { ok: false, error: "Require initialWeightKg in (0, 1000], changePercent in (-100, 10000]." };
  const finalWeightKg = initialWeightKg * (1 + changePercent / 100);
  if (finalWeightKg > 1000) return { ok: false, error: "Implied final weight exceeds the supported maximum 1000 kg." };
  return finiteOk({ ok: true, finalWeightKg, tableData: { columns: ["Final weight (kg)", "Value"], rows: [["Final weight (kg)", String(Number(finalWeightKg.toPrecision(6)))]] } });
}
