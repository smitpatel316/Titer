// Faith (1983) binary similarity (a + 0.5*d) / (a + b + c + d) and distance (Roadmap S2-449).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseFaithBinaryText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (2x2 table cells)." };
  const [a, b, c, d] = tokens.map(strictNum);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeFaithBinary(input: { a: number; b: number; c: number; d: number }): Result<{
  faithSim: number; faithDist: number; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const n = a + b + c + d;
  if (n <= 0) return { ok: false, error: "Total count N = a+b+c+d must be > 0." };
  const faithSim = (a + 0.5 * d) / n;
  const faithDist = 1 - faithSim;
  return finiteOk({
    ok: true, faithSim, faithDist,
    tableData: {
      columns: ["Faith Binary Metric", "Value", "Notes"],
      rows: [
        ["Faith similarity", faithSim.toFixed(4), "(a + 0.5*d) / (a + b + c + d)"],
        ["Faith distance", faithDist.toFixed(4), "1 - Faith similarity"],
        ["2x2 Counts (a,b,c,d)", `${a}, ${b}, ${c}, ${d}`, `N = ${String(n)}`],
      ],
    },
  });
}
