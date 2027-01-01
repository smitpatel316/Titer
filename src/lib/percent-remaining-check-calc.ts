// Batch 223: Percent remaining from remaining and initial amounts, plus remaining amount from percent and initial amount.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));
// Bounded percent/proportion strictly below its cap must not display as
// exactly the cap (100 / 1) at 6 sig figs; keep enough digits (sweep204 odds).
const fmtBounded = (x: number): string => String(Number(x.toPrecision(15)));

export function computePrcPercent(input: { remainingAmount?: number, initialAmount?: number }): Result<{ percentRemaining: number; tableData: TableData }> {
  const remainingAmount = input?.remainingAmount ?? 30, initialAmount = input?.initialAmount ?? 200;
  if (!(initialAmount > 0 && initialAmount <= 1000000000000 && remainingAmount >= 0 && remainingAmount <= initialAmount))
    return { ok: false, error: "Require 0 <= remaining amount <= initial amount <= 1000000000000 with initial amount > 0." };
  const percentRemaining = 100 * remainingAmount / initialAmount;
  return finiteOk({ ok: true, percentRemaining, tableData: { columns: ["Percent Remaining", "Value"], rows: [["Percent remaining (%)", fmtBounded(percentRemaining)]] } });
}
export function computePrcRemaining(input: { percentRemaining?: number, initialAmount?: number }): Result<{ remainingAmount: number; tableData: TableData }> {
  const percentRemaining = input?.percentRemaining ?? 15, initialAmount = input?.initialAmount ?? 200;
  if (!(percentRemaining >= 0 && percentRemaining <= 100 && initialAmount > 0 && initialAmount <= 1000000000000))
    return { ok: false, error: "Require percent remaining in [0, 100] and initial amount in (0, 1000000000000]." };
  const remainingAmount = percentRemaining * initialAmount / 100;
  return finiteOk({ ok: true, remainingAmount, tableData: { columns: ["Percent Remaining", "Value"], rows: [["Remaining amount", fmt(remainingAmount)]] } });
}
