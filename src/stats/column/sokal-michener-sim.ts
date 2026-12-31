// Sokal-Michener simple matching similarity (a+d)/(a+b+c+d) (Roadmap S2-425).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseSokalMichenerText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d." };
  const [a, b, c, d] = tokens.map(Number);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeSokalMichener(input: { a: number; b: number; c: number; d: number }): Result<{
  smSim: number; hammingDist: number; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const mx = Math.max(a, b, c, d) || 1; const [sa, sb, sc, sd] = [a / mx, b / mx, c / mx, d / mx];
  const n = sa + sb + sc + sd;
  if (n <= 0) return { ok: false, error: "Total count a + b + c + d must be > 0." };
  const smSim = (sa + sd) / n;
  const hammingDist = (sb + sc) / n;
  return finiteOk({
    ok: true, smSim, hammingDist,
    tableData: {
      columns: ["Sokal-Michener Metric", "Value", "Notes"],
      rows: [
        ["Simple matching (SM)", smSim.toFixed(4), "(a + d) / (a + b + c + d)"],
        ["Hamming distance", hammingDist.toFixed(4), "(b + c) / (a + b + c + d)"],
        ["Counts (a,b,c,d)", `${a}, ${b}, ${c}, ${d}`, "2x2 binary contingency"],
      ],
    },
  });
}
