// Bangdiwala (1985) B-statistic for 2x2 observer agreement (a^2 + d^2) / ((a+b)(a+c) + (c+d)(b+d)) (Roadmap S2-464).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseBangdiwalaText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (2x2 rater table)." };
  const [a, b, c, d] = tokens.map(strictNum);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeBangdiwalaB(input: { a: number; b: number; c: number; d: number }): Result<{
  bangdiwalaB: number; pObserved: number; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const s = Math.max(a, b, c, d);
  if (s <= 0) return { ok: false, error: "Total count N = a+b+c+d must be > 0." };
  const aa = a / s; const bb = b / s; const cc = c / s; const dd = d / s;
  const nn = aa + bb + cc + dd;
  const num = aa * aa + dd * dd;
  const den = (aa + bb) * (aa + cc) + (cc + dd) * (bb + dd);
  if (den <= 0) {
    return { ok: false, error: "Degenerate table: diagonal marginal rectangle area is zero." };
  }
  const bangdiwalaB = Math.max(0, Math.min(1, num / den));
  const pObserved = (aa + dd) / nn;
  return finiteOk({
    ok: true, bangdiwalaB, pObserved,
    tableData: {
      columns: ["Bangdiwala B Metric", "Value", "Notes"],
      rows: [
        ["Bangdiwala B-statistic", bangdiwalaB.toFixed(4), "(a^2 + d^2) / ((a+b)(a+c) + (c+d)(b+d))"],
        ["Observed agreement (P_o)", pObserved.toFixed(4), "(a + d) / N"],
        ["2x2 Counts (a,b,c,d)", `${String(a)}, ${String(b)}, ${String(c)}, ${String(d)}`, "Agreement chart area ratio in [0, 1]"],
      ],
    },
  });
}
