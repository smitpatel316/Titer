// Perreault & Leigh (1989) nominal inter-coder reliability index I_r (Roadmap S2-480).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parsePerreaultLeighText(raw: string): Result<{ matches: number; total: number; categories: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 3) return { ok: false, error: "Enter 3 integers: matches total categories (e.g. 36 40 2)." };
  const [matches, total, categories] = tokens.map(strictNum);
  if (![matches, total, categories].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "All 3 inputs must be non-negative integers." };
  return { ok: true, matches, total, categories };
}

export function computePerreaultLeigh(input: { matches: number; total: number; categories: number }): Result<{
  irIndex: number; pObserved: number; tableData: TableData;
}> {
  const { matches, total, categories } = input ?? {};
  if (![matches, total, categories].every((v) => Number.isFinite(v) && Number.isInteger(v))) {
    return { ok: false, error: "Require integer matches, total, and categories." };
  }
  if (total <= 0 || matches < 0 || matches > total) return { ok: false, error: "Require 0 <= matches <= total and total > 0." };
  if (categories < 2) return { ok: false, error: "Require nominal categories k >= 2." };
  const pObserved = matches / total;
  const inner = (pObserved - 1 / categories) * (categories / (categories - 1));
  const irIndex = inner <= 0 ? 0 : Math.sqrt(Math.min(1, inner));
  return finiteOk({
    ok: true, irIndex, pObserved,
    tableData: {
      columns: ["Perreault-Leigh Metric", "Value", "Notes"],
      rows: [
        ["Perreault-Leigh I_r", irIndex.toFixed(4), "sqrt(max(0, (P_o - 1/k) * k / (k - 1))), range [0, 1]"],
        ["Observed agreement (P_o)", pObserved.toFixed(4), `${String(matches)} / ${String(total)}`],
        ["Categories (k)", String(categories), "Nominal coding scheme"],
      ],
    },
  });
}
