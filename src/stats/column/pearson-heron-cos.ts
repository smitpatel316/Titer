// Pearson & Heron (1913) cosine tetrachoric approximation cos(pi * sqrt(bc) / (sqrt(ad) + sqrt(bc))) (Roadmap S2-473).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parsePearsonHeronText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (2x2 contingency table)." };
  const [a, b, c, d] = tokens.map(strictNum);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computePearsonHeronCos(input: { a: number; b: number; c: number; d: number }): Result<{
  qCos: number; angleRad: number; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const s = Math.max(a, b, c, d);
  if (s <= 0) return { ok: false, error: "Total count N = a+b+c+d must be > 0." };
  const aa = a / s; const bb = b / s; const cc = c / s; const dd = d / s;
  const radAD = Math.sqrt(aa) * Math.sqrt(dd);
  const radBC = Math.sqrt(bb) * Math.sqrt(cc);
  const denom = radAD + radBC;
  if (denom <= 0) {
    return { ok: false, error: "Degenerate table: both sqrt(a*d) and sqrt(b*c) are zero." };
  }
  const angleRad = Math.PI * (radBC / denom);
  const qCos = Math.max(-1, Math.min(1, Math.cos(angleRad)));
  return finiteOk({
    ok: true, qCos, angleRad,
    tableData: {
      columns: ["Pearson-Heron Metric", "Value", "Notes"],
      rows: [
        ["Cosine tetrachoric (Q_cos)", qCos.toFixed(4), "cos(pi * sqrt(bc) / (sqrt(ad) + sqrt(bc))), range [-1, +1]"],
        ["Angle (radians)", angleRad.toFixed(4), "0 for perfect positive, pi for perfect negative"],
        ["2x2 Counts (a,b,c,d)", `${String(a)}, ${String(b)}, ${String(c)}, ${String(d)}`, "Pearson & Heron (1913) approximation"],
      ],
    },
  });
}
