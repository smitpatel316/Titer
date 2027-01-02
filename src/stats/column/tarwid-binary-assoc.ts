// Tarwid (1960) normalized co-occurrence association (N*a - (a+b)(a+c)) / (N*a + (a+b)(a+c)) (Roadmap S2-460).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseTarwidText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (2x2 co-occurrence table)." };
  const [a, b, c, d] = tokens.map(strictNum);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeTarwidAssoc(input: { a: number; b: number; c: number; d: number }): Result<{
  tarwid: number; obsFrac: number; expFrac: number; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const s = Math.max(a, b, c, d);
  if (s <= 0) return { ok: false, error: "Total count N = a+b+c+d must be > 0." };
  const aa = a / s; const bb = b / s; const cc = c / s; const dd = d / s;
  const nn = aa + bb + cc + dd;
  const obsFrac = aa / nn;
  const expFrac = ((aa + bb) / nn) * ((aa + cc) / nn);
  const denom = obsFrac + expFrac;
  if (denom <= 0) return { ok: false, error: "Degenerate table: both observed and expected co-occurrence are zero." };
  const tarwid = Math.max(-1, Math.min(1, (obsFrac - expFrac) / denom));
  return finiteOk({
    ok: true, tarwid, obsFrac, expFrac,
    tableData: {
      columns: ["Tarwid Co-Occurrence Metric", "Value", "Notes"],
      rows: [
        ["Tarwid index (T)", tarwid.toFixed(4), "(O - E) / (O + E), range [-1, +1)"],
        ["Observed co-occurrence (a/N)", obsFrac.toFixed(4), "Joint positive proportion"],
        ["Expected co-occurrence (E/N)", expFrac.toFixed(4), "((a+b)/N) * ((a+c)/N)"],
        ["2x2 Counts (a,b,c,d)", `${String(a)}, ${String(b)}, ${String(c)}, ${String(d)}`, "0 under independence"],
      ],
    },
  });
}
