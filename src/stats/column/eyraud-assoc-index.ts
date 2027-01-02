// Eyraud (1936) binary association N^2*(ad - bc)/((a+b)(a+c)(b+d)(c+d)) (Roadmap S2-453).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseEyraudAssocText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (2x2 table cells)." };
  const [a, b, c, d] = tokens.map(strictNum);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeEyraudAssoc(input: { a: number; b: number; c: number; d: number }): Result<{
  eyraudE: number; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const s = Math.max(a, b, c, d);
  if (s <= 0) return { ok: false, error: "All 4 marginals (a+b, a+c, b+d, c+d) must be > 0." };
  const aa = a / s; const bb = b / s; const cc = c / s; const dd = d / s;
  const r1 = aa + bb; const c1 = aa + cc; const c2 = bb + dd; const r2 = cc + dd;
  if (r1 <= 0 || c1 <= 0 || c2 <= 0 || r2 <= 0) {
    return { ok: false, error: "All 4 marginals (a+b, a+c, b+d, c+d) must be > 0." };
  }
  const nn = aa + bb + cc + dd;
  // Sweep210: log-magnitude form. With a=1, b=c=0, d=1e200 the scaled
  // marginals r1=c1=1e-200, so r1*c1 underflows to 0 and the direct form
  // returns Infinity; the true E ~ 1e200 is representable.
  const det = aa * dd - bb * cc;
  const logMag = 2 * Math.log(nn) + Math.log(Math.abs(det)) - Math.log(r1) - Math.log(c1) - Math.log(c2) - Math.log(r2);
  const eyraudE = det === 0 ? 0 : Math.sign(det) * Math.exp(logMag);
  return finiteOk({
    ok: true, eyraudE,
    tableData: {
      columns: ["Eyraud Association Metric", "Value", "Notes"],
      rows: [
        ["Eyraud index (E)", eyraudE.toFixed(4), "N^2*(ad - bc) / ((a+b)(a+c)(b+d)(c+d))"],
        ["2x2 Counts (a,b,c,d)", `${a}, ${b}, ${c}, ${d}`, "All 4 marginals > 0"],
      ],
    },
  });
}
