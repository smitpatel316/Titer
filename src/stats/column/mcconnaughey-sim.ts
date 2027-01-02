// McConnaughey (1964) binary similarity (a^2 - b*c) / ((a+b)*(a+c)) = a/(a+b) + a/(a+c) - 1 (Roadmap S2-461).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseMcConnaugheyText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (2x2 binary table)." };
  const [a, b, c, d] = tokens.map(strictNum);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeMcConnaughey(input: { a: number; b: number; c: number; d: number }): Result<{
  mcconnaughey: number; pRow: number; pCol: number; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const s = Math.max(a, b, c, d);
  if (s <= 0) return { ok: false, error: "Total count N = a+b+c+d must be > 0." };
  const aa = a / s; const bb = b / s; const cc = c / s;
  const r1 = aa + bb;
  const c1 = aa + cc;
  if (r1 <= 0 || c1 <= 0) {
    return { ok: false, error: "Positive marginals (a+b) and (a+c) must both be > 0." };
  }
  const pRow = aa / r1;
  const pCol = aa / c1;
  const mcconnaughey = Math.max(-1, Math.min(1, pRow + pCol - 1));
  return finiteOk({
    ok: true, mcconnaughey, pRow, pCol,
    tableData: {
      columns: ["McConnaughey Metric", "Value", "Notes"],
      rows: [
        ["McConnaughey similarity (M)", mcconnaughey.toFixed(4), "(a^2 - bc) / ((a+b)(a+c)), range [-1, +1]"],
        ["Row positive share a/(a+b)", pRow.toFixed(4), "Conditional match given row positive"],
        ["Col positive share a/(a+c)", pCol.toFixed(4), "Conditional match given col positive"],
        ["2x2 Counts (a,b,c,d)", `${String(a)}, ${String(b)}, ${String(c)}, ${String(d)}`, "d does not enter M"],
      ],
    },
  });
}
