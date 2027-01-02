// Batch 226: Residual from observed and predicted values, plus observed value from predicted value and residual.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
// Exact integer results must not round at 6 sig figs (sweep208:
// 1234567 -> "1234570"); non-integers keep 6 sig figs.
const fmt = (x: number): string => Number.isInteger(x) ? String(x) : String(Number(x.toPrecision(6)));

export function computeRvcResidual(input: { observedValue?: number, predictedValue?: number }): Result<{ residualValue: number; tableData: TableData }> {
  const observedValue = input?.observedValue ?? 12, predictedValue = input?.predictedValue ?? 10;
  if (!(Math.abs(observedValue) <= 1000000000000 && Math.abs(predictedValue) <= 1000000000000 && Math.abs(observedValue - predictedValue) <= 1000000000000))
    return { ok: false, error: "Require observed and predicted values in [-1000000000000, 1000000000000] and an implied residual in [-1000000000000, 1000000000000]." };
  const residualValue = observedValue - predictedValue;
  return finiteOk({ ok: true, residualValue, tableData: { columns: ["Residual Value", "Value"], rows: [["Residual value", fmt(residualValue)]] } });
}
export function computeRvcObserved(input: { predictedValue?: number, residualValue?: number }): Result<{ observedValue: number; tableData: TableData }> {
  const predictedValue = input?.predictedValue ?? 10, residualValue = input?.residualValue ?? 2;
  if (!(Math.abs(predictedValue) <= 1000000000000 && Math.abs(residualValue) <= 1000000000000 && Math.abs(predictedValue + residualValue) <= 1000000000000))
    return { ok: false, error: "Require predicted value and residual in [-1000000000000, 1000000000000] and an implied observed value in [-1000000000000, 1000000000000]." };
  const observedValue = predictedValue + residualValue;
  return finiteOk({ ok: true, observedValue, tableData: { columns: ["Residual Value", "Value"], rows: [["Observed value", fmt(observedValue)]] } });
}
