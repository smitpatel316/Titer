// Bennett, Alpert & Goldstein k-category S-score (k*P_o - 1)/(k - 1) (Roadmap S2-458).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseBennettSText(raw: string): Result<{ matches: number; total: number; categories: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 3) return { ok: false, error: "Enter 3 integers: matches total categories (e.g. 36 40 2)." };
  const [matches, total, categories] = tokens.map(strictNum);
  if (![matches, total, categories].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "All 3 values must be non-negative integers." };
  return { ok: true, matches, total, categories };
}

export function computeBennettS(input: { matches: number; total: number; categories?: number }): Result<{
  sScore: number; pObserved: number; tableData: TableData;
}> {
  const matches = input?.matches;
  const total = input?.total;
  const categories = input?.categories ?? 2;
  if (![matches, total, categories].every((v) => Number.isFinite(v) && Number.isInteger(v))) {
    return { ok: false, error: "Require integer matches, total, and categories." };
  }
  if (total <= 0 || matches < 0 || matches > total) return { ok: false, error: "Require 0 <= matches <= total and total > 0." };
  if (categories < 2) return { ok: false, error: "Require categories k >= 2." };
  const pObserved = matches / total;
  const sScore = (categories * pObserved - 1) / (categories - 1);
  return finiteOk({
    ok: true, sScore, pObserved,
    tableData: {
      columns: ["Bennett S-Score Metric", "Value", "Notes"],
      rows: [
        ["Bennett's S score", sScore.toFixed(4), "(k * P_o - 1) / (k - 1)"],
        ["Observed agreement (P_o)", pObserved.toFixed(4), `${String(matches)} / ${String(total)}`],
        ["Categories (k)", String(categories), "Uniform chance baseline 1/k"],
      ],
    },
  });
}
