// Batch 223: Mean square from sum of squares and whole degrees of freedom, plus sum of squares from mean square and degrees of freedom.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeSsmMean(input: { sumOfSquares?: number, degreesOfFreedom?: number }): Result<{ meanSquare: number; tableData: TableData }> {
  const sumOfSquares = input?.sumOfSquares ?? 120, degreesOfFreedom = input?.degreesOfFreedom ?? 12;
  if (!(sumOfSquares >= 0 && sumOfSquares <= 1000000000000 && Number.isInteger(degreesOfFreedom) && degreesOfFreedom >= 1 && degreesOfFreedom <= 1000000000))
    return { ok: false, error: "Require sum of squares in [0, 1000000000000] and whole degrees of freedom in [1, 1000000000]." };
  const meanSquare = sumOfSquares / degreesOfFreedom;
  return finiteOk({ ok: true, meanSquare, tableData: { columns: ["Sum of Squares Mean", "Value"], rows: [["Mean square", fmt(meanSquare)]] } });
}
export function computeSsmSs(input: { meanSquare?: number, degreesOfFreedom?: number }): Result<{ sumOfSquares: number; tableData: TableData }> {
  const meanSquare = input?.meanSquare ?? 10, degreesOfFreedom = input?.degreesOfFreedom ?? 12;
  if (!(meanSquare >= 0 && meanSquare <= 1000000000000 && Number.isInteger(degreesOfFreedom) && degreesOfFreedom >= 1 && degreesOfFreedom <= 1000000000))
    return { ok: false, error: "Require mean square in [0, 1000000000000] and whole degrees of freedom in [1, 1000000000]." };
  const sumOfSquares = meanSquare * degreesOfFreedom;
  if (sumOfSquares > 1000000000000) return { ok: false, error: "Implied sum of squares exceeds the supported maximum 1000000000000." };
  return finiteOk({ ok: true, sumOfSquares, tableData: { columns: ["Sum of Squares Mean", "Value"], rows: [["Sum of squares", fmt(sumOfSquares)]] } });
}
