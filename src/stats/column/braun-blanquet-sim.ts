// Braun-Blanquet similarity a/max(a+b,a+c) and Simpson overlap a/min(a+b,a+c) (Roadmap S2-436).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseBraunBlanquetText(raw: string): Result<{ a: number; b: number; c: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 3) return { ok: false, error: "Enter 3 non-negative integers: a b c (shared, unique A, unique B)." };
  const [a, b, c] = tokens.map(Number);
  if (![a, b, c].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c must be non-negative integers." };
  return { ok: true, a, b, c };
}

export function computeBraunBlanquet(input: { a: number; b: number; c: number }): Result<{
  bbSim: number; simpsonOverlap: number; bbDist: number; tableData: TableData;
}> {
  const { a, b, c } = input ?? {};
  if (![a, b, c].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c." };
  }
  if (a + b <= 0 || a + c <= 0) return { ok: false, error: "Both sets must be non-empty (a + b > 0 and a + c > 0)." };
  const m = Math.max(a, b, c);
  const [as, bs, cs] = [a / m, b / m, c / m];
  const n1 = as + bs; const n2 = as + cs;
  const bbSim = as / Math.max(n1, n2);
  const simpsonOverlap = as / Math.min(n1, n2);
  const bbDist = 1 - bbSim;
  return finiteOk({
    ok: true, bbSim, simpsonOverlap, bbDist,
    tableData: {
      columns: ["Braun-Blanquet Metric", "Value", "Notes"],
      rows: [
        ["Braun-Blanquet similarity", bbSim.toFixed(4), "a / max(a+b, a+c)"],
        ["Simpson overlap", simpsonOverlap.toFixed(4), "a / min(a+b, a+c)"],
        ["Braun-Blanquet distance", bbDist.toFixed(4), "1 - BB similarity"],
        ["Counts (a,b,c)", `${a}, ${b}, ${c}`, "Shared, Unique A, Unique B"],
      ],
    },
  });
}
