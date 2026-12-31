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
  phi: number; chiSquare: number | null; n: number | null; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  if (a + b <= 0 || c + d <= 0 || a + c <= 0 || b + d <= 0) {
    return { ok: false, error: "All 2x2 row and column marginals must be > 0." };
  }
  const m = Math.max(a, b, c, d);
  const [as, bs, cs, ds] = [a / m, b / m, c / m, d / m];
  const r1 = as + bs; const r2 = cs + ds; const c1 = as + cs; const c2 = bs + ds;
  const ns = r1 + r2;
  const denom = Math.sqrt(r1) * Math.sqrt(r2) * Math.sqrt(c1) * Math.sqrt(c2);
  const phi = Math.max(-1, Math.min(1, (as * ds - bs * cs) / denom));
  // chi2 = n*phi^2 genuinely exceeds the finite range when counts
  // approach MAX_VALUE with |phi| ~ 1; report null (table shows
  // >1.79e308) instead of finiteOk rejecting the valid phi.
  const chiSquareRaw = ns * phi * phi * m;
  const chiSquare = Number.isFinite(chiSquareRaw) ? chiSquareRaw : null;
  const nRaw = a + b + c + d;
  const n = Number.isFinite(nRaw) ? nRaw : null;
  return finiteOk({
    ok: true, phi, chiSquare, n,
    tableData: {
      columns: ["Phi Binary Metric", "Value", "Notes"],
      rows: [
        ["Phi (φ)", phi.toFixed(4), "(ad - bc) / sqrt((a+b)(c+d)(a+c)(b+d))"],
        ["Chi-square (df=1)", chiSquare === null ? ">1.79e308" : chiSquare.toFixed(4), "n * φ^2 (uncorrected)"],
        ["Total N", n === null ? ">1.79e308" : String(n), `Counts (${a}, ${b}, ${c}, ${d})`],
      ],
    },
  });
}
