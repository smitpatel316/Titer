// Rogers-Tanimoto binary matching similarity (a+d)/(a+d+2(b+c)) (Roadmap S2-423).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseRogersTanimotoText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d." };
  const [a, b, c, d] = tokens.map(Number);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeRogersTanimoto(input: { a: number; b: number; c: number; d: number }): Result<{
  rtSim: number; rtDist: number; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const mx = Math.max(a, b, c, d) || 1; const [sa, sb, sc, sd] = [a / mx, b / mx, c / mx, d / mx];
  const denom = sa + sd + 2 * (sb + sc);
  if (denom <= 0) return { ok: false, error: "Total count a + b + c + d must be > 0." };
  const rtSim = (sa + sd) / denom;
  const rtDist = 1 - rtSim;
  return finiteOk({
    ok: true, rtSim, rtDist,
    tableData: {
      columns: ["Rogers-Tanimoto Metric", "Value", "Notes"],
      rows: [
        ["Similarity (RT)", rtSim.toFixed(4), "(a + d) / (a + d + 2(b + c))"],
        ["Distance (1 - RT)", rtDist.toFixed(4), "Double-weighted mismatches"],
        ["Counts (a,b,c,d)", `${a}, ${b}, ${c}, ${d}`, "2x2 binary contingency"],
      ],
    },
  });
}
