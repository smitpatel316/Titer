// Anderberg (Sokal-Sneath-1) binary similarity a/(a+2(b+c)) and dissimilarity (Roadmap S2-438).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseAnderbergDissimText(raw: string): Result<{ a: number; b: number; c: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 3) return { ok: false, error: "Enter 3 non-negative integers: a b c (shared, unique A, unique B)." };
  const [a, b, c] = tokens.map(Number);
  if (![a, b, c].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c must be non-negative integers." };
  return { ok: true, a, b, c };
}

export function computeAnderbergDissim(input: { a: number; b: number; c: number }): Result<{
  andSim: number; andDist: number; tableData: TableData;
}> {
  const { a, b, c } = input ?? {};
  if (![a, b, c].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c." };
  }
  const scale = Math.max(a, b, c);
  if (scale <= 0) return { ok: false, error: "At least one of a, b, c must be > 0." };
  const [A, B, C] = [a / scale, b / scale, c / scale];
  const andSim = A / (A + 2 * (B + C));
  const andDist = 1 - andSim;
  return finiteOk({
    ok: true, andSim, andDist,
    tableData: {
      columns: ["Anderberg Binary Metric", "Value", "Notes"],
      rows: [
        ["Anderberg similarity", andSim.toFixed(4), "a / (a + 2(b + c))"],
        ["Anderberg dissimilarity", andDist.toFixed(4), "1 - similarity"],
        ["Counts (a,b,c)", `${a}, ${b}, ${c}`, "Shared, Unique A, Unique B"],
      ],
    },
  });
}
