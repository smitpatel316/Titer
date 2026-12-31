// Binary Jaccard distance (b+c)/(a+b+c) and similarity a/(a+b+c) (Roadmap S2-432).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseJaccardBinaryText(raw: string): Result<{ a: number; b: number; c: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 3) return { ok: false, error: "Enter 3 non-negative integers: a b c (shared, unique A, unique B)." };
  const [a, b, c] = tokens.map(Number);
  if (![a, b, c].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c must be non-negative integers." };
  return { ok: true, a, b, c };
}

export function computeJaccardBinary(input: { a: number; b: number; c: number }): Result<{
  jaccardDist: number; jaccardSim: number; tableData: TableData;
}> {
  const { a, b, c } = input ?? {};
  if (![a, b, c].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c." };
  }
  const m = Math.max(a, b, c);
  if (m <= 0) return { ok: false, error: "At least one of a, b, c must be > 0." };
  const [as, bs, cs] = [a / m, b / m, c / m];
  const denom = as + bs + cs;
  const jaccardDist = (bs + cs) / denom;
  const jaccardSim = as / denom;
  return finiteOk({
    ok: true, jaccardDist, jaccardSim,
    tableData: {
      columns: ["Binary Jaccard Metric", "Value", "Notes"],
      rows: [
        ["Jaccard distance", jaccardDist.toFixed(4), "(b + c) / (a + b + c)"],
        ["Jaccard similarity", jaccardSim.toFixed(4), "a / (a + b + c)"],
        ["Counts (a,b,c)", `${a}, ${b}, ${c}`, "Shared, Unique A, Unique B"],
      ],
    },
  });
}
