// Yule's Q association coefficient (ad-bc)/(ad+bc) from 2x2 counts (Roadmap S2-426).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseYuleQText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d." };
  const [a, b, c, d] = tokens.map(Number);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeYuleQ(input: { a: number; b: number; c: number; d: number }): Result<{
  yuleQ: number; oddsRatioText: string; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const mx = Math.max(a, b, c, d) || 1; const ad = (a / mx) * (d / mx); const bc = (b / mx) * (c / mx);
  const denom = ad + bc;
  if (!Number.isFinite(denom) || denom <= 0) {
    return { ok: false, error: "Degenerate 2x2 table (ad + bc = 0)." };
  }
  const yuleQ = (ad - bc) / denom;
  const oddsRatioText = bc === 0 ? "Inf (zero discordant product)" : (ad / bc).toFixed(4);
  return finiteOk({
    ok: true, yuleQ, oddsRatioText,
    tableData: {
      columns: ["Yule's Q Metric", "Value", "Notes"],
      rows: [
        ["Yule's Q", yuleQ.toFixed(4), "(ad - bc) / (ad + bc) in [-1, 1]"],
        ["Odds ratio", oddsRatioText, "ad / bc"],
        ["Counts (a,b,c,d)", `${a}, ${b}, ${c}, ${d}`, "2x2 binary contingency"],
      ],
    },
  });
}
