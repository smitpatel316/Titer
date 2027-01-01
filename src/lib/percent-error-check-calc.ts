// Batch 220: Signed percent error of a measurement against a true value, plus true value from a signed percent error.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computePerError(input: { experimentalValue?: number, trueValue?: number }): Result<{ percentError: number; tableData: TableData }> {
  const experimentalValue = input?.experimentalValue ?? 95, trueValue = input?.trueValue ?? 100;
  if (!Number.isFinite(experimentalValue) || experimentalValue < -1000000000000 || experimentalValue > 1000000000000 || !Number.isFinite(trueValue) || trueValue === 0 || trueValue < -1000000000000 || trueValue > 1000000000000)
    return { ok: false, error: "Require experimentalValue in [-1000000000000, 1000000000000], trueValue in [-1000000000000, 1000000000000] excluding 0." };
  const percentError = ((experimentalValue - trueValue) / trueValue) * 100;
  return finiteOk({ ok: true, percentError, tableData: { columns: ["Percent Error", "Value"], rows: [["Percent error (%)", String(Number(percentError.toPrecision(6)))]] } });
}
export function computePerTrue(input: { experimentalValue?: number, percentError?: number }): Result<{ trueValue: number; tableData: TableData }> {
  const experimentalValue = input?.experimentalValue ?? 95, percentError = input?.percentError ?? -5;
  if (!Number.isFinite(experimentalValue) || experimentalValue < -1000000000000 || experimentalValue > 1000000000000 || !Number.isFinite(percentError) || percentError === -100 || percentError < -1000000000 || percentError > 1000000000)
    return { ok: false, error: "Require experimentalValue in [-1000000000000, 1000000000000], percentError in [-1000000000, 1000000000] excluding -100 (below -100 implies a negative true value)." };
  if (experimentalValue === 0) return { ok: false, error: "A zero experimental value cannot imply a true value from percent error (percent error is undefined at true value 0)." };
  const trueValue = experimentalValue / (1 + percentError / 100);
  return finiteOk({ ok: true, trueValue, tableData: { columns: ["True Value", "Value"], rows: [["True value", String(Number(trueValue.toPrecision(6)))]] } });
}
