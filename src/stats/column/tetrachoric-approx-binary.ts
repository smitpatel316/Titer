// Cosine-pi tetrachoric correlation approximation cos(pi / (1 + sqrt(ad/bc))) (Roadmap S2-454).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseTetrachoricApproxText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (2x2 table cells)." };
  const [a, b, c, d] = tokens.map(strictNum);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeTetrachoricApprox(input: { a: number; b: number; c: number; d: number }): Result<{
  rTet: number; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const adZero = a === 0 || d === 0;
  const bcZero = b === 0 || c === 0;
  if (adZero && bcZero) return { ok: false, error: "Require a*d > 0 or b*c > 0." };
  let rTet: number;
  if (bcZero) {
    rTet = 1;
  } else if (adZero) {
    rTet = -1;
  } else {
    const lr = 0.5 * (Math.log(a) + Math.log(d) - Math.log(b) - Math.log(c));
    rTet = lr > 700 ? 1 : lr < -700 ? -1 : Math.cos(Math.PI / (1 + Math.exp(lr)));
  }
  return finiteOk({
    ok: true, rTet,
    tableData: {
      columns: ["Cosine-Pi Tetrachoric Metric", "Value", "Notes"],
      rows: [
        ["Tetrachoric approx (cos-pi)", rTet.toFixed(4), "cos(pi / (1 + sqrt(ad/bc)))"],
        ["2x2 Counts (a,b,c,d)", `${a}, ${b}, ${c}, ${d}`, "Range [-1, +1]"],
      ],
    },
  });
}
