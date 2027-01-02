// Gower & Legendre (1986) parametric binary similarity (a+d) / (a+d + theta*(b+c)) (Roadmap S2-471).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210 display: never render a small real result as 0.0000.
const fmtSig = (v: number): string =>
  v !== 0 && Math.abs(v) < 0.00005 ? v.toExponential(3) : Math.abs(v) >= 1000000 ? v.toExponential(4) : v.toFixed(4);

// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseGowerLegendreText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (2x2 binary table)." };
  const [a, b, c, d] = tokens.map(strictNum);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeGowerLegendre(input: { a: number; b: number; c: number; d: number; theta?: number }): Result<{
  gowerLegendre: number; theta: number; tableData: TableData;
}> {
  const a = input?.a; const b = input?.b; const c = input?.c; const d = input?.d;
  const theta = input?.theta ?? 1.5;
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  if (!Number.isFinite(theta) || theta <= 0) {
    return { ok: false, error: "Mismatch weight theta must be finite and > 0." };
  }
  const s = Math.max(a, b, c, d);
  if (s <= 0) return { ok: false, error: "Total count N = a+b+c+d must be > 0." };
  const aa = a / s; const bb = b / s; const cc = c / s; const dd = d / s;
  const num = aa + dd;
  // Sweep210: scale theta by max(1, theta) so theta=1.7e308 with
  // a=d=0, b=c=1 yields S = 0 instead of an overflowing denominator.
  const tScale = Math.max(1, theta);
  const den = num / tScale + (theta / tScale) * (bb + cc);
  if (den <= 0) {
    return { ok: false, error: "Denominator (a+d) + theta*(b+c) must be finite and > 0." };
  }
  const gowerLegendre = Math.max(0, Math.min(1, (num / tScale) / den));
  return finiteOk({
    ok: true, gowerLegendre, theta,
    tableData: {
      columns: ["Gower-Legendre Metric", "Value", "Notes"],
      rows: [
        ["Gower-Legendre S(theta)", fmtSig(gowerLegendre), "(a+d) / (a+d + theta*(b+c)), range [0, 1]"],
        ["Mismatch weight (theta)", fmtSig(theta), "theta=1 Simple Matching; 2 Rogers-Tanimoto; 0.5 Sokal-Sneath-1"],
        ["2x2 Counts (a,b,c,d)", `${String(a)}, ${String(b)}, ${String(c)}, ${String(d)}`, "Parametric matching family"],
      ],
    },
  });
}
