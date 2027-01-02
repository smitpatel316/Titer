// Rogot & Goldberg (1966) two-category agreement index A1 = a/(2a+b+c) + d/(2d+b+c) (Roadmap S2-469).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseRogotGoldbergText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (2x2 agreement table)." };
  const [a, b, c, d] = tokens.map(strictNum);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeRogotGoldberg(input: { a: number; b: number; c: number; d: number }): Result<{
  rogotA1: number; pPos: number; pNeg: number; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const s = Math.max(a, b, c, d);
  if (s <= 0) return { ok: false, error: "Total count N = a+b+c+d must be > 0." };
  const aa = a / s; const bb = b / s; const cc = c / s; const dd = d / s;
  const denPos = 2 * aa + bb + cc;
  const denNeg = 2 * dd + bb + cc;
  if (denPos <= 0 || denNeg <= 0) {
    return { ok: false, error: "Both (2a+b+c) and (2d+b+c) must be > 0." };
  }
  const pPos = (2 * aa) / denPos;
  const pNeg = (2 * dd) / denNeg;
  const rogotA1 = Math.max(0, Math.min(1, 0.5 * (pPos + pNeg)));
  return finiteOk({
    ok: true, rogotA1, pPos, pNeg,
    tableData: {
      columns: ["Rogot-Goldberg Metric", "Value", "Notes"],
      rows: [
        ["Rogot-Goldberg A1", rogotA1.toFixed(4), "a/(2a+b+c) + d/(2d+b+c) = mean(P_pos, P_neg)"],
        ["Positive agreement (P_pos)", pPos.toFixed(4), "2a / (2a + b + c)"],
        ["Negative agreement (P_neg)", pNeg.toFixed(4), "2d / (2d + b + c)"],
        ["2x2 Counts (a,b,c,d)", `${String(a)}, ${String(b)}, ${String(c)}, ${String(d)}`, "Range [0, 1]"],
      ],
    },
  });
}
