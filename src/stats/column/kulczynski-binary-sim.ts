// Binary Kulczynski-2 similarity 0.5*(a/(a+b) + a/(a+c)) and distance (Roadmap S2-435).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseKulczynskiBinaryText(raw: string): Result<{ a: number; b: number; c: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 3) return { ok: false, error: "Enter 3 non-negative integers: a b c (shared, unique A, unique B)." };
  const [a, b, c] = tokens.map(Number);
  if (![a, b, c].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c must be non-negative integers." };
  return { ok: true, a, b, c };
}

export function computeKulczynskiBinary(input: { a: number; b: number; c: number }): Result<{
  k2Sim: number; k2Dist: number; tableData: TableData;
}> {
  const { a, b, c } = input ?? {};
  if (![a, b, c].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c." };
  }
  const n1 = a + b; const n2 = a + c;
  if (n1 <= 0 || n2 <= 0) return { ok: false, error: "Both sets must be non-empty (a + b > 0 and a + c > 0)." };
  const k2Sim = 0.5 * (a / n1 + a / n2);
  const k2Dist = 1 - k2Sim;
  return finiteOk({
    ok: true, k2Sim, k2Dist,
    tableData: {
      columns: ["Binary Kulczynski-2 Metric", "Value", "Notes"],
      rows: [
        ["Kulczynski-2 similarity", k2Sim.toFixed(4), "0.5 * (a/(a+b) + a/(a+c))"],
        ["Kulczynski-2 distance", k2Dist.toFixed(4), "1 - similarity"],
        ["Counts (a,b,c)", `${a}, ${b}, ${c}`, "Shared, Unique A, Unique B"],
      ],
    },
  });
}
