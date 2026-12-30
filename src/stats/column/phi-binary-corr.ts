// Phi binary correlation coefficient and chi-square from 2x2 counts (Roadmap S2-428).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parsePhiBinaryText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d." };
  const [a, b, c, d] = tokens.map(Number);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computePhiBinary(input: { a: number; b: number; c: number; d: number }): Result<{
  phi: number; chiSquare: number; n: number; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const r1 = a + b; const r2 = c + d; const c1 = a + c; const c2 = b + d;
  if (r1 <= 0 || r2 <= 0 || c1 <= 0 || c2 <= 0) {
    return { ok: false, error: "All 2x2 row and column marginals must be > 0." };
  }
  const n = r1 + r2;
  const denom = Math.sqrt(r1) * Math.sqrt(r2) * Math.sqrt(c1) * Math.sqrt(c2);
  const phi = Math.max(-1, Math.min(1, (a * d - b * c) / denom));
  const chiSquare = n * phi * phi;
  return finiteOk({
    ok: true, phi, chiSquare, n,
    tableData: {
      columns: ["Phi Binary Metric", "Value", "Notes"],
      rows: [
        ["Phi (φ)", phi.toFixed(4), "(ad - bc) / sqrt((a+b)(c+d)(a+c)(b+d))"],
        ["Chi-square (df=1)", chiSquare.toFixed(4), "n * φ^2 (uncorrected)"],
        ["Total N", String(n), `Counts (${a}, ${b}, ${c}, ${d})`],
      ],
    },
  });
}
