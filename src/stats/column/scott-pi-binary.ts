// Scott's Pi inter-rater agreement for 2x2 binary ratings (Roadmap S2-457).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseScottPiText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (2x2 rater agreement table)." };
  const [a, b, c, d] = tokens.map(strictNum);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeScottPi(input: { a: number; b: number; c: number; d: number }): Result<{
  scottPi: number; pObserved: number; pExpected: number; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const s = Math.max(a, b, c, d);
  if (s <= 0) return { ok: false, error: "Total count N = a+b+c+d must be > 0." };
  const aa = a / s; const bb = b / s; const cc = c / s; const dd = d / s;
  const nn = aa + bb + cc + dd;
  const pObserved = (aa + dd) / nn;
  const pPos = (2 * aa + bb + cc) / (2 * nn);
  const pNeg = 1 - pPos;
  const pExpected = pPos * pPos + pNeg * pNeg;
  const denom = 2 * pPos * pNeg;
  if (denom <= 0) return { ok: false, error: "Degenerate marginals: both categories must have non-zero pooled prevalence." };
  const scottPi = Math.max(-1, Math.min(1, (pObserved - pExpected) / denom));
  return finiteOk({
    ok: true, scottPi, pObserved, pExpected,
    tableData: {
      columns: ["Scott's Pi Metric", "Value", "Notes"],
      rows: [
        ["Scott's Pi (π)", scottPi.toFixed(4), "(P_o - P_e) / (1 - P_e)"],
        ["Observed agreement (P_o)", pObserved.toFixed(4), "(a + d) / N"],
        ["Chance agreement (P_e)", pExpected.toFixed(4), "p_pos^2 + p_neg^2 (pooled marginals)"],
        ["2x2 Counts (a,b,c,d)", `${a}, ${b}, ${c}, ${d}`, "Range [-1, +1]"],
      ],
    },
  });
}
