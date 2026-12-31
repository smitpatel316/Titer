// Batch 219: Loading dose from volume of distribution and target concentration, plus target concentration from a loading dose.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

const vdOk = (x: number) => Number.isFinite(x) && x > 0 && x <= 1e6;
export function computeLdvDose(input: { vdL?: number; targetMgL?: number }): Result<{ loadingDoseMg: number; tableData: TableData }> {
  const vdL = input?.vdL ?? 50, targetMgL = input?.targetMgL ?? 10;
  if (!vdOk(vdL) || !Number.isFinite(targetMgL) || targetMgL < 0 || targetMgL > 1e9)
    return { ok: false, error: "Require vdL in (0, 1e6], targetMgL in [0, 1e9]." };
  const loadingDoseMg = vdL * targetMgL;
  return finiteOk({ ok: true, loadingDoseMg, tableData: { columns: ["Loading Dose", "Value"], rows: [["Loading dose (mg)", String(Number(loadingDoseMg.toPrecision(6)))]] } });
}
export function computeLdvTarget(input: { loadingDoseMg?: number; vdL?: number }): Result<{ targetMgL: number; tableData: TableData }> {
  const loadingDoseMg = input?.loadingDoseMg ?? 500, vdL = input?.vdL ?? 50;
  if (!Number.isFinite(loadingDoseMg) || loadingDoseMg < 0 || loadingDoseMg > 1e12 || !vdOk(vdL))
    return { ok: false, error: "Require loadingDoseMg in [0, 1e12], vdL in (0, 1e6]." };
  const targetMgL = loadingDoseMg / vdL;
  return finiteOk({ ok: true, targetMgL, tableData: { columns: ["Target Concentration", "Value"], rows: [["Target (mg/L)", String(Number(targetMgL.toPrecision(6)))]] } });
}
