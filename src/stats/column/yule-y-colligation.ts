// Yule's Y coefficient of colligation (sqrt(ad)-sqrt(bc))/(sqrt(ad)+sqrt(bc)) (Roadmap S2-433).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseYuleYText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (2x2 table cells)." };
  const [a, b, c, d] = tokens.map(Number);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeYuleY(input: { a: number; b: number; c: number; d: number }): Result<{
  yuleY: number; oddsRatio: number | null; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const p = Math.sqrt(a) * Math.sqrt(d);
  const q = Math.sqrt(b) * Math.sqrt(c);
  const mx = Math.max(p, q);
  if (mx <= 0) return { ok: false, error: "Require sqrt(a*d) + sqrt(b*c) > 0." };
  const yuleY = Math.max(-1, Math.min(1, (p / mx - q / mx) / (p / mx + q / mx)));
  const orRaw = q > 0 ? (p / q) * (p / q) : null;
  const oddsRatio = orRaw !== null && Number.isFinite(orRaw) ? orRaw : null;
  return finiteOk({
    ok: true, yuleY, oddsRatio,
    tableData: {
      columns: ["Yule's Y Metric", "Value", "Notes"],
      rows: [
        ["Yule's Y colligation", yuleY.toFixed(4), "(sqrt(ad) - sqrt(bc)) / (sqrt(ad) + sqrt(bc))"],
        ["Odds ratio (ad/bc)", oddsRatio === null ? "Inf (b*c = 0 or overflow)" : oddsRatio.toFixed(4), "Undefined if b*c = 0"],
        ["2x2 Counts (a,b,c,d)", `${a}, ${b}, ${c}, ${d}`, "Cell counts"],
      ],
    },
  });
}
