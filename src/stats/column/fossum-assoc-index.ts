// Fossum (1966) binary association N*(a - 0.5)^2 / ((a+b)(a+c)) (Roadmap S2-451).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseFossumAssocText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (2x2 table cells)." };
  const [a, b, c, d] = tokens.map(strictNum);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeFossumAssoc(input: { a: number; b: number; c: number; d: number }): Result<{
  fossumF: number; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const s = Math.max(a, b, c, d);
  if (s <= 0) return { ok: false, error: "Require a+b > 0 and a+c > 0." };
  // Sweep210: F is homogeneous of degree 1 (apart from the 0.5 continuity
  // offset, which scales to 0.5/s); compute scaled, then multiply by s so
  // a=b=1e308 yields F ~ 1e308 instead of overflowing N.
  const aa = a / s; const bb = b / s; const cc = c / s; const dd = d / s;
  const nn = aa + bb + cc + dd;
  const r1 = aa + bb; const c1 = aa + cc;
  if (r1 <= 0 || c1 <= 0) return { ok: false, error: "Require a+b > 0 and a+c > 0." };
  const n = nn * s;
  const num = aa - 0.5 / s;
  const fossumF = s * ((num / r1) * (num / c1) * nn);
  return finiteOk({
    ok: true, fossumF,
    tableData: {
      columns: ["Fossum Association Metric", "Value", "Notes"],
      rows: [
        ["Fossum index", fossumF.toFixed(4), "N*(a - 0.5)^2 / ((a+b)(a+c))"],
        ["2x2 Counts (a,b,c,d)", `${a}, ${b}, ${c}, ${d}`, Number.isFinite(n) ? `N = ${String(n)}` : "N exceeds finite range (scaled computation)"],
      ],
    },
  });
}
