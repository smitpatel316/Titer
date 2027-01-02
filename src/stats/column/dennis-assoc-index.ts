// Dennis (1965) binary association (ad - bc) / sqrt(N*(a+b)*(a+c)) (Roadmap S2-450).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseDennisAssocText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (2x2 table cells)." };
  const [a, b, c, d] = tokens.map(strictNum);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeDennisAssoc(input: { a: number; b: number; c: number; d: number }): Result<{
  dennisD: number; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const s = Math.max(a, b, c, d);
  if (s <= 0) return { ok: false, error: "Require a+b > 0 and a+c > 0." };
  // Sweep210: D is homogeneous of degree 1/2, so compute on counts scaled
  // by max cell and multiply by sqrt(s); a=d=1e200 otherwise overflows
  // a*d to Infinity (correct D = 1e100/sqrt(2)).
  const aa = a / s; const bb = b / s; const cc = c / s; const dd = d / s;
  const nn = aa + bb + cc + dd;
  const r1 = aa + bb; const c1 = aa + cc;
  if (r1 <= 0 || c1 <= 0) return { ok: false, error: "Require a+b > 0 and a+c > 0." };
  const n = nn * s;
  const dennisD = Math.sqrt(s) * ((aa * dd - bb * cc) / (Math.sqrt(nn) * Math.sqrt(r1) * Math.sqrt(c1)));
  return finiteOk({
    ok: true, dennisD,
    tableData: {
      columns: ["Dennis Association Metric", "Value", "Notes"],
      rows: [
        ["Dennis index (D)", dennisD.toFixed(4), "(ad - bc) / sqrt(N*(a+b)*(a+c))"],
        ["2x2 Counts (a,b,c,d)", `${a}, ${b}, ${c}, ${d}`, Number.isFinite(n) ? `N = ${String(n)}` : "N exceeds finite range (scaled computation)"],
      ],
    },
  });
}
