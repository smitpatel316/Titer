// Batch 219: Pooled standard deviation from two groups, plus Cohen d from group means and a pooled SD.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

const sdOk = (x: number) => Number.isFinite(x) && x >= 0 && x <= 1e12;
const nOk = (x: number) => Number.isFinite(x) && Number.isInteger(x) && x >= 2 && x <= 1e9;
export function computePlvPooled(input: { sd1?: number; n1?: number; sd2?: number; n2?: number }): Result<{ pooledSd: number; pooledVariance: number; tableData: TableData }> {
  const sd1 = input?.sd1 ?? 10, n1 = input?.n1 ?? 30, sd2 = input?.sd2 ?? 12, n2 = input?.n2 ?? 30;
  if (!sdOk(sd1) || !sdOk(sd2) || !nOk(n1) || !nOk(n2))
    return { ok: false, error: "Require SDs in [0, 1e12], integer group sizes in [2, 1e9]." };
  const pooledVariance = ((n1 - 1) * sd1 * sd1 + (n2 - 1) * sd2 * sd2) / (n1 + n2 - 2);
  const pooledSd = Math.sqrt(pooledVariance);
  return finiteOk({ ok: true, pooledSd, pooledVariance, tableData: { columns: ["Pooled Variance", "Value"], rows: [["Pooled SD", String(Number(pooledSd.toPrecision(6)))], ["Pooled variance", String(Number(pooledVariance.toPrecision(6)))]] } });
}
export function computePlvD(input: { mean1?: number; mean2?: number; pooledSd?: number }): Result<{ cohenD: number; tableData: TableData }> {
  const mean1 = input?.mean1 ?? 110, mean2 = input?.mean2 ?? 100, pooledSd = input?.pooledSd ?? 10;
  if (!Number.isFinite(mean1) || Math.abs(mean1) > 1e15 || !Number.isFinite(mean2) || Math.abs(mean2) > 1e15 || !sdOk(pooledSd) || pooledSd === 0)
    return { ok: false, error: "Require means within 1e15, pooledSd in (0, 1e12]." };
  const cohenD = (mean1 - mean2) / pooledSd;
  return finiteOk({ ok: true, cohenD, tableData: { columns: ["Cohen d", "Value"], rows: [["Cohen d", String(Number(cohenD.toPrecision(6)))]] } });
}
