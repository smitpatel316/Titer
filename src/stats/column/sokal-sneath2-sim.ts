// Sokal-Sneath-2 binary similarity 2(a+d)/(2(a+d)+b+c) and distance (Roadmap S2-434).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseSokalSneath2Text(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (2x2 match table)." };
  const [a, b, c, d] = tokens.map(Number);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeSokalSneath2(input: { a: number; b: number; c: number; d: number }): Result<{
  ss2Sim: number; ss2Dist: number; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const m = Math.max(a, b, c, d);
  if (m <= 0) return { ok: false, error: "At least one of a, b, c, d must be > 0." };
  const num = 2 * (a / m + d / m);
  const denom = num + b / m + c / m;
  const ss2Sim = num / denom;
  const ss2Dist = 1 - ss2Sim;
  return finiteOk({
    ok: true, ss2Sim, ss2Dist,
    tableData: {
      columns: ["Sokal-Sneath-2 Metric", "Value", "Notes"],
      rows: [
        ["Sokal-Sneath-2 similarity", ss2Sim.toFixed(4), "2(a+d) / (2(a+d) + b + c)"],
        ["Sokal-Sneath-2 distance", ss2Dist.toFixed(4), "1 - similarity"],
        ["2x2 Counts (a,b,c,d)", `${a}, ${b}, ${c}, ${d}`, "Presence-absence counts"],
      ],
    },
  });
}
