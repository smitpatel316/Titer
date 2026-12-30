// Dice (Sørensen presence-absence) distance and similarity (Roadmap S2-421).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseDiceDistText(raw: string): Result<{ sharedA: number; uniqueB: number; uniqueC: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 3) return { ok: false, error: "Enter 3 non-negative integers: a (shared), b (unique A), c (unique B)." };
  const [a, b, c] = tokens.map(Number);
  if (![a, b, c].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c must be non-negative integers." };
  return { ok: true, sharedA: a, uniqueB: b, uniqueC: c };
}

export function computeDiceDistance(input: { sharedA: number; uniqueB: number; uniqueC: number }): Result<{
  diceDist: number; diceSim: number; tableData: TableData;
}> {
  const a = input?.sharedA; const b = input?.uniqueB; const c = input?.uniqueC;
  if (![a, b, c].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers sharedA, uniqueB, uniqueC." };
  }
  const denom = 2 * a + b + c;
  if (denom <= 0) return { ok: false, error: "At least one of a, b, c must be > 0." };
  const diceDist = (b + c) / denom;
  const diceSim = (2 * a) / denom;
  return finiteOk({
    ok: true, diceDist, diceSim,
    tableData: {
      columns: ["Dice Presence-Absence", "Value", "Notes"],
      rows: [
        ["Dice distance", diceDist.toFixed(4), "(b + c) / (2a + b + c)"],
        ["Dice similarity", diceSim.toFixed(4), "2a / (2a + b + c)"],
        ["Counts (a, b, c)", `${a}, ${b}, ${c}`, "Shared, Unique A, Unique B"],
      ],
    },
  });
}
