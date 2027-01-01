// Batch 222: Odds from a probability p / (1 - p) for p strictly between 0 and 1, plus probability from odds.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));
// Probability from finite odds is strictly below 1; 6 sig figs would display
// large-odds results as exactly "1", so keep enough digits to stay below 1.
const fmtProbability = (x: number): string => String(Number(x.toPrecision(15)));

export function computeOfpOdds(input: { probability?: number }): Result<{ odds: number; tableData: TableData }> {
  const probability = input?.probability ?? 0.75;
  if (!(probability >= 0 && probability < 1))
    return { ok: false, error: "Require probability in [0, 1)." };
  const odds = probability / (1 - probability);
  if (odds > 1000000000000) return { ok: false, error: "Implied odds exceed the supported maximum 1000000000000." };
  return finiteOk({ ok: true, odds, tableData: { columns: ["Odds from Probability", "Value"], rows: [["Odds", fmt(odds)]] } });
}
export function computeOfpProbability(input: { odds?: number }): Result<{ probability: number; tableData: TableData }> {
  const odds = input?.odds ?? 3;
  if (!(odds >= 0 && odds <= 1000000000000))
    return { ok: false, error: "Require odds in [0, 1000000000000]." };
  const probability = odds / (1 + odds);
  return finiteOk({ ok: true, probability, tableData: { columns: ["Odds from Probability", "Value"], rows: [["Probability", fmtProbability(probability)]] } });
}
