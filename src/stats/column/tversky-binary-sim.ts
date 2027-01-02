// Tversky (1977) asymmetric binary similarity a / (a + alpha*b + beta*c) (Roadmap S2-467).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210 display: never render a small real result as 0.0000.
const fmtSig = (v: number): string =>
  v !== 0 && Math.abs(v) < 0.00005 ? v.toExponential(3) : Math.abs(v) >= 1000000 ? v.toExponential(4) : v.toFixed(4);

// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseTverskyText(raw: string): Result<{ a: number; b: number; c: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 3) return { ok: false, error: "Enter 3 non-negative integers: a b c (shared, prototype-only, variant-only)." };
  const [a, b, c] = tokens.map(strictNum);
  if (![a, b, c].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c must be non-negative integers." };
  return { ok: true, a, b, c };
}

export function computeTverskySim(input: { a: number; b: number; c: number; alpha?: number; beta?: number }): Result<{
  tversky: number; alpha: number; beta: number; tableData: TableData;
}> {
  const a = input?.a;
  const b = input?.b;
  const c = input?.c;
  const alpha = input?.alpha ?? 0.5;
  const beta = input?.beta ?? 0.5;
  if (![a, b, c].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c." };
  }
  if (!Number.isFinite(alpha) || alpha < 0 || !Number.isFinite(beta) || beta < 0) {
    return { ok: false, error: "Weights alpha and beta must be finite and >= 0." };
  }
  const s = Math.max(a, b, c);
  if (s <= 0) return { ok: false, error: "At least one of a, b, c must be > 0." };
  const aa = a / s; const bb = b / s; const cc = c / s;
  // Sweep210: scale weights by max(1, alpha, beta) so alpha=beta=1.7e308
  // yields T ~ 0 instead of an overflowing denominator error.
  const wScale = Math.max(1, alpha, beta);
  const denom = aa / wScale + (alpha / wScale) * bb + (beta / wScale) * cc;
  if (denom <= 0) {
    return { ok: false, error: "Denominator a + alpha*b + beta*c must be finite and > 0." };
  }
  const tversky = Math.max(0, Math.min(1, (aa / wScale) / denom));
  return finiteOk({
    ok: true, tversky, alpha, beta,
    tableData: {
      columns: ["Tversky Similarity Metric", "Value", "Notes"],
      rows: [
        ["Tversky index T(alpha, beta)", fmtSig(tversky), "a / (a + alpha*b + beta*c), range [0, 1]"],
        ["Weights (alpha, beta)", `${fmtSig(alpha)}, ${fmtSig(beta)}`, "alpha=beta=1 Jaccard; 0.5/0.5 Dice"],
        ["Counts (a, b, c)", `${String(a)}, ${String(b)}, ${String(c)}`, "Shared, X-only, Y-only features"],
      ],
    },
  });
}
