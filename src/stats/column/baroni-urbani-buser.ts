// Baroni-Urbani & Buser binary similarity (a+sqrt(ad))/(a+b+c+sqrt(ad)) (Roadmap S2-429).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseBubText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d." };
  const [a, b, c, d] = tokens.map(Number);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeBubSim(input: { a: number; b: number; c: number; d: number }): Result<{
  bubSim: number; bubDist: number; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const mx = Math.max(a, b, c, d) || 1; const [sa, sb, sc, sd] = [a / mx, b / mx, c / mx, d / mx];
  const rad = Math.sqrt(sa * sd);
  const denom = sa + sb + sc + rad;
  if (!Number.isFinite(denom) || denom <= 0) return { ok: false, error: "Denominator a + b + c + sqrt(ad) must be > 0." };
  const bubSim = (sa + rad) / denom;
  const bubDist = 1 - bubSim;
  return finiteOk({
    ok: true, bubSim, bubDist,
    tableData: {
      columns: ["Baroni-Urbani & Buser", "Value", "Notes"],
      rows: [
        ["Similarity (BUB)", bubSim.toFixed(4), "(a + sqrt(ad)) / (a + b + c + sqrt(ad))"],
        ["Distance (1 - BUB)", bubDist.toFixed(4), "1 - BUB similarity"],
        ["Counts (a,b,c,d)", `${a}, ${b}, ${c}, ${d}`, "2x2 binary contingency"],
      ],
    },
  });
}
