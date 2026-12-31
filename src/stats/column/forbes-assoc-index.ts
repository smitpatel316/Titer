// Forbes association coefficient N*a/((a+b)(a+c)) and log2 enrichment (Roadmap S2-439).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseForbesAssocText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (2x2 table cells)." };
  const [a, b, c, d] = tokens.map(Number);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeForbesAssoc(input: { a: number; b: number; c: number; d: number }): Result<{
  forbesF: number; log2Enrich: number | null; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const scale = Math.max(a, b, c, d);
  if (scale <= 0) return { ok: false, error: "Require a+b > 0 and a+c > 0." };
  const [A, B, C, D] = [a / scale, b / scale, c / scale, d / scale];
  const n = a + b + c + d;
  const r1 = A + B;
  const c1 = A + C;
  if (r1 <= 0 || c1 <= 0) return { ok: false, error: "Require a+b > 0 and a+c > 0." };
  // Ratio form: r1*c1 underflows when both marginals are tiny
  // relative to d (a=1,b=c=0,d=1e200 must give F=1e200, not Inf).
  const forbesF = ((A + B + C + D) / r1) * (A / c1);
  const log2Enrich = a > 0 ? Math.log2(forbesF) : null;
  return finiteOk({
    ok: true, forbesF, log2Enrich,
    tableData: {
      columns: ["Forbes Association Metric", "Value", "Notes"],
      rows: [
        ["Forbes coefficient (F)", forbesF.toFixed(4), "N*a / ((a+b)(a+c))"],
        ["log2 enrichment", log2Enrich === null ? "n/a (a=0)" : log2Enrich.toFixed(4), "log2(F), undefined if a=0"],
        ["2x2 Counts (a,b,c,d)", `${a}, ${b}, ${c}, ${d}`, Number.isFinite(n) ? `N = ${n}` : "N exceeds finite range (scaled counts used)"],
      ],
    },
  });
}
