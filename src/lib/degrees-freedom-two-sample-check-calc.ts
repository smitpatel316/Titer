// Batch 224: Pooled two-sample degrees of freedom as first plus second sample size minus two, plus second sample size from degrees of freedom and first sample size.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeDftDegrees(input: { firstSampleSize?: number, secondSampleSize?: number }): Result<{ degreesOfFreedom: number; tableData: TableData }> {
  const firstSampleSize = input?.firstSampleSize ?? 12, secondSampleSize = input?.secondSampleSize ?? 14;
  if (!(Number.isInteger(firstSampleSize) && Number.isInteger(secondSampleSize) && firstSampleSize >= 2 && secondSampleSize >= 2 && firstSampleSize <= 1000000000 && secondSampleSize <= 1000000000))
    return { ok: false, error: "Require whole sample sizes in [2, 1000000000] (pooled variance needs at least 2 per sample)." };
  const degreesOfFreedom = firstSampleSize + secondSampleSize - 2;
  return finiteOk({ ok: true, degreesOfFreedom, tableData: { columns: ["Degrees of Freedom (Two Sample)", "Value"], rows: [["Degrees of freedom", String(degreesOfFreedom)]] } });
}
export function computeDftSecond(input: { degreesOfFreedom?: number, firstSampleSize?: number }): Result<{ secondSampleSize: number; tableData: TableData }> {
  const degreesOfFreedom = input?.degreesOfFreedom ?? 24, firstSampleSize = input?.firstSampleSize ?? 12;
  if (!(Number.isInteger(degreesOfFreedom) && Number.isInteger(firstSampleSize) && degreesOfFreedom >= 2 && degreesOfFreedom <= 1999999998 && firstSampleSize >= 2 && firstSampleSize <= 1000000000 && degreesOfFreedom - firstSampleSize + 2 >= 2 && degreesOfFreedom - firstSampleSize + 2 <= 1000000000))
    return { ok: false, error: "Require whole degrees of freedom in [2, 1999999998], a whole first sample size in [2, 1000000000], and an implied second sample size in [2, 1000000000]." };
  const secondSampleSize = degreesOfFreedom - firstSampleSize + 2;
  return finiteOk({ ok: true, secondSampleSize, tableData: { columns: ["Degrees of Freedom (Two Sample)", "Value"], rows: [["Second sample size", String(secondSampleSize)]] } });
}
