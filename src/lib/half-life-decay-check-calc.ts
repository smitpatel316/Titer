// Batch 219: Amount remaining after elapsed half-lives, plus time to reach a target remaining fraction.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

const hlOk = (x: number) => Number.isFinite(x) && x > 0 && x <= 1e6;
export function computeHldRemaining(input: { initialAmount?: number; halfLifeHours?: number; elapsedHours?: number }): Result<{ remaining: number; fractionRemaining: number; tableData: TableData }> {
  const initialAmount = input?.initialAmount ?? 100, halfLifeHours = input?.halfLifeHours ?? 6, elapsedHours = input?.elapsedHours ?? 12;
  if (!Number.isFinite(initialAmount) || initialAmount < 0 || initialAmount > 1e15 || !hlOk(halfLifeHours) || !Number.isFinite(elapsedHours) || elapsedHours < 0 || elapsedHours > 1e7)
    return { ok: false, error: "Require initialAmount in [0, 1e15], halfLifeHours in (0, 1e6], elapsedHours in [0, 1e7]." };
  const fractionRemaining = Math.pow(0.5, elapsedHours / halfLifeHours);
  const remaining = initialAmount * fractionRemaining;
  return finiteOk({ ok: true, remaining, fractionRemaining, tableData: { columns: ["Half-Life Decay", "Value"], rows: [["Remaining amount", String(Number(remaining.toPrecision(6)))], ["Fraction remaining", String(Number(fractionRemaining.toPrecision(6)))]] } });
}
export function computeHldTime(input: { halfLifeHours?: number; targetFractionPct?: number }): Result<{ hours: number; tableData: TableData }> {
  const halfLifeHours = input?.halfLifeHours ?? 6, targetFractionPct = input?.targetFractionPct ?? 25;
  if (!hlOk(halfLifeHours) || !Number.isFinite(targetFractionPct) || targetFractionPct <= 0 || targetFractionPct > 100)
    return { ok: false, error: "Require halfLifeHours in (0, 1e6], targetFractionPct in (0, 100]." };
  const hours = halfLifeHours * -Math.log2(targetFractionPct / 100) + 0; // +0 normalizes -0 at 100%
  return finiteOk({ ok: true, hours, tableData: { columns: ["Time to Target", "Value"], rows: [["Time (h)", String(Number(hours.toPrecision(6)))]] } });
}
