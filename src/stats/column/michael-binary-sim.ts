// Michael's binary association coefficient 4*(ad-bc)/((a+d)^2+(b+c)^2) (Roadmap S2-441).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseMichaelBinaryText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (2x2 table cells)." };
  const [a, b, c, d] = tokens.map(Number);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeMichaelBinary(input: { a: number; b: number; c: number; d: number }): Result<{
  michaelM: number; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const scale = Math.max(a, b, c, d);
  if (scale <= 0) return { ok: false, error: "At least one of a, b, c, d must be > 0." };
  const [A, B, C, D] = [a / scale, b / scale, c / scale, d / scale];
  const s1 = A + D;
  const s2 = B + C;
  const denom = s1 * s1 + s2 * s2;
  if (denom <= 0) return { ok: false, error: "At least one of a, b, c, d must be > 0." };
  const michaelM = Math.max(-1, Math.min(1, (4 * (A * D - B * C)) / denom));
  return finiteOk({
    ok: true, michaelM,
    tableData: {
      columns: ["Michael Binary Metric", "Value", "Notes"],
      rows: [
        ["Michael's association (M)", michaelM.toFixed(4), "4*(ad-bc) / ((a+d)^2 + (b+c)^2)"],
        ["2x2 Counts (a,b,c,d)", `${a}, ${b}, ${c}, ${d}`, "Range [-1, +1]"],
      ],
    },
  });
}
