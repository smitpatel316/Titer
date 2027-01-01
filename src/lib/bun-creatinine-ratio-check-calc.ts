// Batch 221: BUN-to-creatinine ratio, plus BUN implied by a ratio and creatinine.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeBcrRatio(input: { bunMgDl?: number, creatinineMgDl?: number }): Result<{ ratio: number; tableData: TableData }> {
  const bunMgDl = input?.bunMgDl ?? 20, creatinineMgDl = input?.creatinineMgDl ?? 1;
  if (!Number.isFinite(bunMgDl) || bunMgDl < 0 || bunMgDl > 10000 || !Number.isFinite(creatinineMgDl) || creatinineMgDl <= 0 || creatinineMgDl > 1000)
    return { ok: false, error: "Require bunMgDl in [0, 10000], creatinineMgDl in (0, 1000]." };
  const ratio = bunMgDl / creatinineMgDl;
  return finiteOk({ ok: true, ratio, tableData: { columns: ["BUN/Creatinine ratio", "Value"], rows: [["BUN/Creatinine ratio", String(Number(ratio.toPrecision(6)))]] } });
}
export function computeBcrBun(input: { ratio?: number, creatinineMgDl?: number }): Result<{ bunMgDl: number; tableData: TableData }> {
  const ratio = input?.ratio ?? 20, creatinineMgDl = input?.creatinineMgDl ?? 1;
  if (!Number.isFinite(ratio) || ratio < 0 || ratio > 1000000 || !Number.isFinite(creatinineMgDl) || creatinineMgDl <= 0 || creatinineMgDl > 1000)
    return { ok: false, error: "Require ratio in [0, 1000000], creatinineMgDl in (0, 1000]." };
  const bunMgDl = ratio * creatinineMgDl;
  if (bunMgDl > 10000) return { ok: false, error: "Implied BUN exceeds the supported maximum 10000 mg/dL." };
  return finiteOk({ ok: true, bunMgDl, tableData: { columns: ["BUN (mg/dL)", "Value"], rows: [["BUN (mg/dL)", String(Number(bunMgDl.toPrecision(6)))]] } });
}
