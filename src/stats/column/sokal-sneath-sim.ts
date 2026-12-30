// Sokal-Sneath-1 binary similarity a/(a+2(b+c)) (Roadmap S2-427).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseSokalSneathText(raw: string): Result<{ a: number; b: number; c: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 3) return { ok: false, error: "Enter 3 non-negative integers: a b c (shared, unique A, unique B)." };
  const [a, b, c] = tokens.map(Number);
  if (![a, b, c].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c must be non-negative integers." };
  return { ok: true, a, b, c };
}

export function computeSokalSneath(input: { a: number; b: number; c: number }): Result<{
  ssSim: number; ssDist: number; tableData: TableData;
}> {
  const { a, b, c } = input ?? {};
  if (![a, b, c].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c." };
  }
  const m = Math.max(a, b, c);
  if (m <= 0) return { ok: false, error: "At least one of a, b, c must be > 0." };
  const ssSim = (a / m) / (a / m + 2 * (b / m + c / m));
  const ssDist = 1 - ssSim;
  return finiteOk({
    ok: true, ssSim, ssDist,
    tableData: {
      columns: ["Sokal-Sneath-1 Metric", "Value", "Notes"],
      rows: [
        ["Similarity (SS1)", ssSim.toFixed(4), "a / (a + 2(b + c))"],
        ["Distance (1 - SS1)", ssDist.toFixed(4), "Double-weighted mismatches"],
        ["Counts (a,b,c)", `${a}, ${b}, ${c}`, "Shared, Unique A, Unique B"],
      ],
    },
  });
}
