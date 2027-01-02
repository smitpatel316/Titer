// Holley-Guilford G agreement index ((a+d) - (b+c)) / (a+b+c+d) (Roadmap S2-456).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseHolleyGuilfordText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (2x2 table cells)." };
  const [a, b, c, d] = tokens.map(strictNum);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeHolleyGuilford(input: { a: number; b: number; c: number; d: number }): Result<{
  gIndex: number; pObserved: number; tableData: TableData;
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
  const gIndex = ((aa + dd) - (bb + cc)) / nn;
  return finiteOk({
    ok: true, gIndex, pObserved,
    tableData: {
      columns: ["Holley-Guilford G Metric", "Value", "Notes"],
      rows: [
        ["Holley-Guilford G index", gIndex.toFixed(4), "((a+d) - (b+c)) / N = 2*P_o - 1"],
        ["Observed agreement (P_o)", pObserved.toFixed(4), "(a + d) / N"],
        ["2x2 Counts (a,b,c,d)", `${a}, ${b}, ${c}, ${d}`, "Range [-1, +1]"],
      ],
    },
  });
}
