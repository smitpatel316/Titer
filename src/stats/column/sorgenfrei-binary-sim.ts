// Sorgenfrei (1959) squared-overlap binary similarity a^2 / ((a+b)(a+c)) (Roadmap S2-463).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseSorgenfreiText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (2x2 binary table)." };
  const [a, b, c, d] = tokens.map(Number);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeSorgenfrei(input: { a: number; b: number; c: number; d: number }): Result<{
  sorgenfrei: number; pRow: number; pCol: number; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const s = Math.max(a, b, c, d);
  if (s <= 0) return { ok: false, error: "Total count N = a+b+c+d must be > 0." };
  const aa = a / s; const bb = b / s; const cc = c / s;
  const r1 = aa + bb;
  const c1 = aa + cc;
  if (r1 <= 0 || c1 <= 0) {
    return { ok: false, error: "Positive marginals (a+b) and (a+c) must both be > 0." };
  }
  const pRow = aa / r1;
  const pCol = aa / c1;
  const sorgenfrei = Math.max(0, Math.min(1, pRow * pCol));
  return finiteOk({
    ok: true, sorgenfrei, pRow, pCol,
    tableData: {
      columns: ["Sorgenfrei Metric", "Value", "Notes"],
      rows: [
        ["Sorgenfrei similarity (S)", sorgenfrei.toFixed(4), "a^2 / ((a+b)(a+c)), range [0, 1]"],
        ["Row positive share a/(a+b)", pRow.toFixed(4), "First conditional overlap factor"],
        ["Col positive share a/(a+c)", pCol.toFixed(4), "Second conditional overlap factor"],
        ["2x2 Counts (a,b,c,d)", `${String(a)}, ${String(b)}, ${String(c)}, ${String(d)}`, "Equals Ochiai^2"],
      ],
    },
  });
}
