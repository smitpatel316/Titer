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
  const p = Math.sqrt(a) * Math.sqrt(d);
  const q = Math.sqrt(b) * Math.sqrt(c);
  if (p <= 0 && q <= 0) {
    return { ok: false, error: "Degenerate 2x2 table (ad + bc = 0)." };
  }
  const t = Math.min(p, q) / Math.max(p, q);
  const yuleQ = (p >= q ? 1 : -1) * ((1 - t * t) / (1 + t * t));
  const orRaw = q === 0 ? null : (p / q) * (p / q);
  const oddsRatioText = orRaw === null ? "Inf (zero discordant product)" : Number.isFinite(orRaw) ? orRaw.toFixed(4) : ">1e308 (overflow)";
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
