// Batch 219: Odds ratio with log-OR standard error from a 2x2 table, plus risk ratio and risk difference.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

const cellOk = (x: number) => Number.isFinite(x) && Number.isInteger(x) && x > 0 && x <= 1e12;
function cells(input: { a?: number; b?: number; c?: number; d?: number }) {
  return { a: input?.a ?? 30, b: input?.b ?? 70, c: input?.c ?? 20, d: input?.d ?? 80 };
}
export function computeOrrOr(input: { a?: number; b?: number; c?: number; d?: number }): Result<{ oddsRatio: number | null; seLogOr: number; tableData: TableData }> {
  const { a, b, c, d } = cells(input);
  if (![a, b, c, d].every(cellOk)) return { ok: false, error: "Require every cell an integer in (0, 1e12]; zero cells need a continuity correction first." };
  // Log form plus integer cells: fractional denormal cells could
  // overflow both odds pairwise and reject a representable OR.
  // Null only when the OR itself exceeds the finite range; the
  // >1.79e308 sentinel is a true lower bound (max ~1.797e308).
  const logOr = Math.log(a) - Math.log(b) - Math.log(c) + Math.log(d);
  const orRaw = Math.exp(logOr);
  const oddsRatio = Number.isFinite(orRaw) ? orRaw : null;
  const seLogOr = Math.sqrt(1 / a + 1 / b + 1 / c + 1 / d);
  return finiteOk({ ok: true, oddsRatio, seLogOr, tableData: { columns: ["Odds Ratio (2x2)", "Value"], rows: [["Odds ratio", oddsRatio === null ? ">1.79e308" : String(Number(oddsRatio.toPrecision(6)))], ["SE log OR", String(Number(seLogOr.toPrecision(6)))]] } });
}
export function computeOrrRisk(input: { a?: number; b?: number; c?: number; d?: number }): Result<{ riskRatio: number | null; riskDiffPct: number; tableData: TableData }> {
  const { a, b, c, d } = cells(input);
  if (![a, b, c, d].every(cellOk)) return { ok: false, error: "Require every cell an integer in (0, 1e12]." };
  const riskExposed = a / (a + b), riskUnexposed = c / (c + d);
  // Log-risk form so a representable RR survives a tiny unexposed
  // risk; null only past the finite range (sentinel as above).
  const rrRaw = Math.exp(Math.log(a) - Math.log(a + b) - Math.log(c) + Math.log(c + d));
  const riskRatio = Number.isFinite(rrRaw) ? rrRaw : null;
  const riskDiffPct = (riskExposed - riskUnexposed) * 100;
  return finiteOk({ ok: true, riskRatio, riskDiffPct, tableData: { columns: ["Risk Ratio (2x2)", "Value"], rows: [["Risk ratio", riskRatio === null ? ">1.79e308" : String(Number(riskRatio.toPrecision(6)))], ["Risk difference (pp)", String(Number(riskDiffPct.toPrecision(6)))]] } });
}
