// Stiles (1961) Yates-corrected log10 binary association index (Roadmap S2-459).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseStilesText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (2x2 contingency table)." };
  const [a, b, c, d] = tokens.map(strictNum);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeStilesAssoc(input: { a: number; b: number; c: number; d: number }): Result<{
  stilesLog10: number; direction: string; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const s = Math.max(a, b, c, d);
  if (s <= 0) return { ok: false, error: "Total count N = a+b+c+d must be > 0." };
  const aa = a / s; const bb = b / s; const cc = c / s; const dd = d / s;
  const nn = aa + bb + cc + dd;
  const r1 = aa + bb; const r2 = cc + dd; const c1 = aa + cc; const c2 = bb + dd;
  if (r1 <= 0 || r2 <= 0 || c1 <= 0 || c2 <= 0) {
    return { ok: false, error: "All four 2x2 marginals (a+b, c+d, a+c, b+d) must be > 0." };
  }
  const det = aa * dd - bb * cc;
  const diff = Math.abs(det) - nn / (2 * s);
  if (diff <= 0) {
    return { ok: false, error: "Yates-corrected |ad - bc| <= N/2; Stiles log10 association is undefined." };
  }
  const stilesLog10 =
    Math.log10(s) +
    Math.log10(nn) +
    2 * Math.log10(diff) -
    Math.log10(r1) -
    Math.log10(r2) -
    Math.log10(c1) -
    Math.log10(c2);
  const direction = det >= 0 ? "positive (ad >= bc)" : "negative (ad < bc)";
  return finiteOk({
    ok: true, stilesLog10, direction,
    tableData: {
      columns: ["Stiles Association Metric", "Value", "Notes"],
      rows: [
        ["Stiles index (log10)", stilesLog10.toFixed(4), "log10(N*(|ad-bc|-N/2)^2 / ((a+b)(c+d)(a+c)(b+d)))"],
        ["Direction", direction, "Sign of (ad - bc)"],
        ["2x2 Counts (a,b,c,d)", `${String(a)}, ${String(b)}, ${String(c)}, ${String(d)}`, "Yates continuity correction"],
      ],
    },
  });
}
