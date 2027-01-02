// Digby (1983) tetrachoric correlation approximation ((ad)^(3/4)-(bc)^(3/4))/((ad)^(3/4)+(bc)^(3/4)) (Roadmap S2-452).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseDigbyTetText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (2x2 table cells)." };
  const [a, b, c, d] = tokens.map(strictNum);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeDigbyTet(input: { a: number; b: number; c: number; d: number }): Result<{
  digbyH: number; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const adZero = a === 0 || d === 0;
  const bcZero = b === 0 || c === 0;
  if (adZero && bcZero) return { ok: false, error: "Require a*d > 0 or b*c > 0." };
  const digbyH = bcZero
    ? 1
    : adZero
      ? -1
      : Math.tanh(0.375 * (Math.log(a) + Math.log(d) - Math.log(b) - Math.log(c)));
  return finiteOk({
    ok: true, digbyH,
    tableData: {
      columns: ["Digby Tetrachoric Metric", "Value", "Notes"],
      rows: [
        ["Digby's H (tetrachoric approx)", digbyH.toFixed(4), "((ad)^(3/4) - (bc)^(3/4)) / ((ad)^(3/4) + (bc)^(3/4))"],
        ["2x2 Counts (a,b,c,d)", `${a}, ${b}, ${c}, ${d}`, "Range [-1, +1]"],
      ],
    },
  });
}
