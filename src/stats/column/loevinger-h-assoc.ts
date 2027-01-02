// Loevinger (1947) / Mokken scalability coefficient H for 2x2 binary items (Roadmap S2-465).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseLoevingerText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (2x2 item response table)." };
  const [a, b, c, d] = tokens.map(strictNum);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeLoevingerH(input: { a: number; b: number; c: number; d: number }): Result<{
  loevingerH: number; guttmanErrors: number; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const s = Math.max(a, b, c, d);
  if (s <= 0) return { ok: false, error: "Total count N = a+b+c+d must be > 0." };
  const aa = a / s; const bb = b / s; const cc = c / s; const dd = d / s;
  const r1 = aa + bb; const r2 = cc + dd; const c1 = aa + cc; const c2 = bb + dd;
  if (r1 <= 0 || r2 <= 0 || c1 <= 0 || c2 <= 0) {
    return { ok: false, error: "All four 2x2 marginals (a+b, c+d, a+c, b+d) must be > 0." };
  }
  const loevingerH = bb <= cc
    ? (aa / r1) * (dd / c2) - (bb / r1) * (cc / c2)
    : (aa / c1) * (dd / r2) - (cc / c1) * (bb / r2);
  const guttmanErrors = Math.min(b, c);
  return finiteOk({
    ok: true, loevingerH, guttmanErrors,
    tableData: {
      columns: ["Loevinger H Metric", "Value", "Notes"],
      rows: [
        ["Loevinger H", loevingerH.toFixed(4), "1 - E_obs / E_exp = (ad-bc)/min((a+b)(b+d), (a+c)(c+d))"],
        ["Guttman errors (min(b,c))", String(guttmanErrors), "Off-diagonal error count"],
        ["2x2 Counts (a,b,c,d)", `${String(a)}, ${String(b)}, ${String(c)}, ${String(d)}`, "H >= 0.5 strong, 0.4-0.5 medium, 0.3-0.4 weak"],
      ],
    },
  });
}
