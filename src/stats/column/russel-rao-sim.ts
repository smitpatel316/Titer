// Russell-Rao joint-presence binary similarity a/(a+b+c+d) (Roadmap S2-424).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseRusselRaoText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d." };
  const [a, b, c, d] = tokens.map(Number);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeRusselRao(input: { a: number; b: number; c: number; d: number }): Result<{
  rrSim: number; rrDist: number; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const m = Math.max(a, b, c, d);
  if (m <= 0) return { ok: false, error: "Total count a + b + c + d must be > 0." };
  const rrSim = (a / m) / (a / m + b / m + c / m + d / m);
  const rrDist = 1 - rrSim;
  return finiteOk({
    ok: true, rrSim, rrDist,
    tableData: {
      columns: ["Russell-Rao Metric", "Value", "Notes"],
      rows: [
        ["Similarity (RR)", rrSim.toFixed(4), "a / (a + b + c + d)"],
        ["Distance (1 - RR)", rrDist.toFixed(4), "Joint-presence complement"],
        ["Counts (a,b,c,d)", `${a}, ${b}, ${c}, ${d}`, "2x2 binary contingency"],
      ],
    },
  });
}
