// Batch 219: Odds ratio with log-OR standard error from a 2x2 table, plus risk ratio and risk difference.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

const cellOk = (x: number) => Number.isFinite(x) && x > 0 && x <= 1e12;
function cells(input: { a?: number; b?: number; c?: number; d?: number }) {
  return { a: input?.a ?? 30, b: input?.b ?? 70, c: input?.c ?? 20, d: input?.d ?? 80 };
}
export function computeOrrOr(input: { a?: number; b?: number; c?: number; d?: number }): Result<{ oddsRatio: number; seLogOr: number; tableData: TableData }> {
  const { a, b, c, d } = cells(input);
  if (![a, b, c, d].every(cellOk)) return { ok: false, error: "Require every cell in (0, 1e12]; zero cells need a continuity correction first." };
  const oddsRatio = (a / b) / (c / d);
  const seLogOr = Math.sqrt(1 / a + 1 / b + 1 / c + 1 / d);
  return finiteOk({ ok: true, oddsRatio, seLogOr, tableData: { columns: ["Odds Ratio (2x2)", "Value"], rows: [["Odds ratio", oddsRatio.toFixed(4)], ["SE log OR", seLogOr.toFixed(4)]] } });
}
export function computeOrrRisk(input: { a?: number; b?: number; c?: number; d?: number }): Result<{ riskRatio: number; riskDiffPct: number; tableData: TableData }> {
  const { a, b, c, d } = cells(input);
  if (![a, b, c, d].every(cellOk)) return { ok: false, error: "Require every cell in (0, 1e12]." };
  const riskExposed = a / (a + b), riskUnexposed = c / (c + d);
  const riskRatio = riskExposed / riskUnexposed;
  const riskDiffPct = (riskExposed - riskUnexposed) * 100;
  return finiteOk({ ok: true, riskRatio, riskDiffPct, tableData: { columns: ["Risk Ratio (2x2)", "Value"], rows: [["Risk ratio", riskRatio.toFixed(4)], ["Risk difference (pp)", riskDiffPct.toFixed(2)]] } });
}
