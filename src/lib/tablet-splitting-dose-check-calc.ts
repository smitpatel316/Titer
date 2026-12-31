// Batch 218: split-tablet delivered dose, deviation and days supply.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const pos = (x: number) => Number.isFinite(x) && x > 0 && x <= 1e12;
const frac = (x: number) => Number.isFinite(x) && x > 0 && x <= 1;

export function computeTabSplitDose(input: { tabletMg?: number; fraction?: number; targetMg?: number }): Result<{ deliveredMg: number; deviationPct: number; tableData: TableData }> {
  const tablet = input?.tabletMg ?? 10, f = input?.fraction ?? 0.5, target = input?.targetMg ?? 5;
  if (!pos(tablet) || !frac(f) || !pos(target))
    return { ok: false, error: "Require tabletMg, targetMg > 0 and fraction in (0, 1]." };
  const deliveredMg = tablet * f;
  const deviationPct = ((deliveredMg - target) / target) * 100;
  return finiteOk({ ok: true, deliveredMg, deviationPct, tableData: { columns: ["Split Tablet Dose", "Value"], rows: [["Delivered (mg)", deliveredMg.toFixed(2)], ["Deviation from target %", `${deviationPct.toFixed(1)}%`]] } });
}

export function computeTabSupply(input: { tabletsOnHand?: number; fractionsPerDay?: number; fraction?: number }): Result<{ daysSupply: number; tableData: TableData }> {
  const onHand = input?.tabletsOnHand ?? 30, perDay = input?.fractionsPerDay ?? 2, f = input?.fraction ?? 0.5;
  if (!pos(onHand) || !Number.isInteger(onHand) || !pos(perDay) || !Number.isInteger(perDay) || perDay > 100 || !frac(f))
    return { ok: false, error: "Require integer tabletsOnHand > 0, integer fractionsPerDay in (0, 100], fraction in (0, 1]." };
  const daysSupply = onHand / (perDay * f);
  return finiteOk({ ok: true, daysSupply, tableData: { columns: ["Split Tablet Supply", "Value"], rows: [["Days supply", daysSupply.toFixed(1)]] } });
}
