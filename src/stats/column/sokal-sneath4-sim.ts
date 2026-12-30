// Sokal-Sneath-4 conditional probability similarity 0.25*(a/(a+b)+a/(a+c)+d/(b+d)+d/(c+d)) (Roadmap S2-440).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseSokalSneath4Text(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (2x2 table cells)." };
  const [a, b, c, d] = tokens.map(Number);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeSokalSneath4(input: { a: number; b: number; c: number; d: number }): Result<{
  ss4Sim: number; ss4Dist: number; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const scale = Math.max(a, b, c, d);
  if (scale <= 0) return { ok: false, error: "All 4 marginals (a+b, a+c, b+d, c+d) must be > 0." };
  const [A, B, C, D] = [a / scale, b / scale, c / scale, d / scale];
  const r1 = A + B; const c1 = A + C; const c2 = B + D; const r2 = C + D;
  if (r1 <= 0 || c1 <= 0 || c2 <= 0 || r2 <= 0) {
    return { ok: false, error: "All 4 marginals (a+b, a+c, b+d, c+d) must be > 0." };
  }
  const ss4Sim = 0.25 * (A / r1 + A / c1 + D / c2 + D / r2);
  const ss4Dist = 1 - ss4Sim;
  return finiteOk({
    ok: true, ss4Sim, ss4Dist,
    tableData: {
      columns: ["Sokal-Sneath-4 Metric", "Value", "Notes"],
      rows: [
        ["Sokal-Sneath-4 similarity", ss4Sim.toFixed(4), "0.25*(a/(a+b)+a/(a+c)+d/(b+d)+d/(c+d))"],
        ["Sokal-Sneath-4 distance", ss4Dist.toFixed(4), "1 - similarity"],
        ["2x2 Counts (a,b,c,d)", `${a}, ${b}, ${c}, ${d}`, "All 4 marginals > 0"],
      ],
    },
  });
}
