// Batch 219: Maintenance infusion rate from clearance and target steady-state concentration, plus steady state from a rate.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

const clOk = (x: number) => Number.isFinite(x) && x > 0 && x <= 1e6;
export function computeMdrRate(input: { clearanceLh?: number; targetMgL?: number }): Result<{ rateMgH: number; dailyMg: number; tableData: TableData }> {
  const clearanceLh = input?.clearanceLh ?? 5, targetMgL = input?.targetMgL ?? 10;
  if (!clOk(clearanceLh) || !Number.isFinite(targetMgL) || targetMgL < 0 || targetMgL > 1e9)
    return { ok: false, error: "Require clearanceLh in (0, 1e6], targetMgL in [0, 1e9]." };
  const rateMgH = clearanceLh * targetMgL;
  const dailyMg = rateMgH * 24;
  return finiteOk({ ok: true, rateMgH, dailyMg, tableData: { columns: ["Maintenance Dose Rate", "Value"], rows: [["Rate (mg/h)", String(Number(rateMgH.toPrecision(6)))], ["Daily dose (mg/day)", String(Number(dailyMg.toPrecision(6)))]] } });
}
export function computeMdrTarget(input: { rateMgH?: number; clearanceLh?: number }): Result<{ targetMgL: number; tableData: TableData }> {
  const rateMgH = input?.rateMgH ?? 50, clearanceLh = input?.clearanceLh ?? 5;
  if (!Number.isFinite(rateMgH) || rateMgH < 0 || rateMgH > 1e12 || !clOk(clearanceLh))
    return { ok: false, error: "Require rateMgH in [0, 1e12], clearanceLh in (0, 1e6]." };
  const targetMgL = rateMgH / clearanceLh;
  return finiteOk({ ok: true, targetMgL, tableData: { columns: ["Steady State", "Value"], rows: [["Css (mg/L)", String(Number(targetMgL.toPrecision(6)))]] } });
}
