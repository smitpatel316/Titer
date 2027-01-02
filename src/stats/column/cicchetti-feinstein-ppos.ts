// Cicchetti & Feinstein (1990) specific positive/negative agreement with prevalence & bias indices (Roadmap S2-472).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseCicchettiText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (2x2 rater table)." };
  const [a, b, c, d] = tokens.map(strictNum);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeCicchettiFeinstein(input: { a: number; b: number; c: number; d: number }): Result<{
  pPos: number; pNeg: number; prevalenceIndex: number; biasIndex: number; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const s = Math.max(a, b, c, d);
  if (s <= 0) return { ok: false, error: "Total count N = a+b+c+d must be > 0." };
  const aa = a / s; const bb = b / s; const cc = c / s; const dd = d / s;
  const nn = aa + bb + cc + dd;
  const denPos = 2 * aa + bb + cc;
  const denNeg = 2 * dd + bb + cc;
  if (denPos <= 0 || denNeg <= 0) {
    return { ok: false, error: "Both (2a+b+c) and (2d+b+c) must be > 0 for paired specific agreement." };
  }
  const pPos = (2 * aa) / denPos;
  const pNeg = (2 * dd) / denNeg;
  const prevalenceIndex = Math.abs(aa - dd) / nn;
  const biasIndex = Math.abs(bb - cc) / nn;
  return finiteOk({
    ok: true, pPos, pNeg, prevalenceIndex, biasIndex,
    tableData: {
      columns: ["Cicchetti-Feinstein Metric", "Value", "Notes"],
      rows: [
        ["Positive specific agreement (P_pos)", pPos.toFixed(4), "2a / (2a + b + c)"],
        ["Negative specific agreement (P_neg)", pNeg.toFixed(4), "2d / (2d + b + c)"],
        ["Prevalence index (PI)", prevalenceIndex.toFixed(4), "|a - d| / N (high PI depresses kappa)"],
        ["Bias index (BI)", biasIndex.toFixed(4), "|b - c| / N (high BI inflates kappa)"],
      ],
    },
  });
}
