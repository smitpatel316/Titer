// Batch 221: R squared from a correlation r, plus the positive-root r implied by an R squared (sign not recovered).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeCodR2(input: { correlationR?: number }): Result<{ rSquared: number; tableData: TableData }> {
  const correlationR = input?.correlationR ?? 0.8;
  if (!Number.isFinite(correlationR) || correlationR < -1 || correlationR > 1)
    return { ok: false, error: "Require correlationR in [-1, 1]." };
  const rSquared = correlationR * correlationR;
  return finiteOk({ ok: true, rSquared, tableData: { columns: ["R squared", "Value"], rows: [["R squared", String(Number(rSquared.toPrecision(6)))]] } });
}
export function computeCodR(input: { rSquared?: number }): Result<{ correlationR: number; tableData: TableData }> {
  const rSquared = input?.rSquared ?? 0.64;
  if (!Number.isFinite(rSquared) || rSquared < 0 || rSquared > 1)
    return { ok: false, error: "Require rSquared in [0, 1]." };
  const correlationR = Math.sqrt(rSquared);
  return finiteOk({ ok: true, correlationR, tableData: { columns: ["Correlation r (positive root)", "Value"], rows: [["Correlation r (positive root)", String(Number(correlationR.toPrecision(6)))]] } });
}
