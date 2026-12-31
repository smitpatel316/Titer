// Binary Ochiai similarity a / sqrt((a+b)(a+c)) and distance (Roadmap S2-431).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseOchiaiBinaryText(raw: string): Result<{ a: number; b: number; c: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 3) return { ok: false, error: "Enter 3 non-negative integers: a b c (shared, unique A, unique B)." };
  const [a, b, c] = tokens.map(Number);
  if (![a, b, c].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c must be non-negative integers." };
  return { ok: true, a, b, c };
}

export function computeOchiaiBinary(input: { a: number; b: number; c: number }): Result<{
  ochiaiSim: number; ochiaiDist: number; tableData: TableData;
}> {
  const { a, b, c } = input ?? {};
  if (![a, b, c].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c." };
  }
  if (a + b <= 0 || a + c <= 0) return { ok: false, error: "Both sets must be non-empty (a + b > 0 and a + c > 0)." };
  const m = Math.max(a, b, c);
  const [as, bs, cs] = [a / m, b / m, c / m];
  const ochiaiSim = Math.max(0, Math.min(1, as / (Math.sqrt(as + bs) * Math.sqrt(as + cs))));
  const ochiaiDist = 1 - ochiaiSim;
  return finiteOk({
    ok: true, ochiaiSim, ochiaiDist,
    tableData: {
      columns: ["Binary Ochiai Metric", "Value", "Notes"],
      rows: [
        ["Ochiai similarity", ochiaiSim.toFixed(4), "a / sqrt((a+b)(a+c))"],
        ["Ochiai distance", ochiaiDist.toFixed(4), "1 - Ochiai similarity"],
        ["Counts (a,b,c)", `${a}, ${b}, ${c}`, "Shared, Unique A, Unique B"],
      ],
    },
  });
}
