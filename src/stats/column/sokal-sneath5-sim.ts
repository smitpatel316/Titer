// Sokal-Sneath-5 geometric mean conditional similarity a*d / sqrt((a+b)(a+c)(b+d)(c+d)) (Roadmap S2-443).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseSokalSneath5Text(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (2x2 table cells)." };
  const [a, b, c, d] = tokens.map(Number);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeSokalSneath5(input: { a: number; b: number; c: number; d: number }): Result<{
  ss5Sim: number; ss5Dist: number; tableData: TableData;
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
  // Square roots of conditional ratios separately: r1*c1
  // underflows when a,b,c are tiny vs d (a=b=c=1,d=1e200 must
  // give ~0.5, not a clamped 1; a=0 must give 0, not 0/0).
  const ss5Sim = Math.max(0, Math.min(1,
    Math.sqrt(A / r1) * Math.sqrt(A / c1) * Math.sqrt(D / c2) * Math.sqrt(D / r2)));
  const ss5Dist = 1 - ss5Sim;
  return finiteOk({
    ok: true, ss5Sim, ss5Dist,
    tableData: {
      columns: ["Sokal-Sneath-5 Metric", "Value", "Notes"],
      rows: [
        ["Sokal-Sneath-5 similarity", ss5Sim.toFixed(4), "a*d / sqrt((a+b)(a+c)(b+d)(c+d))"],
        ["Sokal-Sneath-5 distance", ss5Dist.toFixed(4), "1 - similarity"],
        ["2x2 Counts (a,b,c,d)", `${a}, ${b}, ${c}, ${d}`, "All 4 marginals > 0"],
      ],
    },
  });
}
