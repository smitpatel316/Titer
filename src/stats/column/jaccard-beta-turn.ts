// Baselga (2012) Jaccard beta diversity partition: total, turnover, nestedness (Roadmap S2-414).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseJaccardBetaText(raw: string): Result<{ sharedA: number; uniqueB: number; uniqueC: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 3) return { ok: false, error: "Enter exactly 3 non-negative integers: a b c (shared, unique B, unique C)." };
  const [a, b, c] = tokens.map(Number);
  if (![a, b, c].every((v) => Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "a, b, c must be non-negative integers." };
  }
  return { ok: true, sharedA: a, uniqueB: b, uniqueC: c };
}

export function computeJaccardBeta(input: { sharedA: number; uniqueB: number; uniqueC: number }): Result<{
  betaJac: number; betaJtu: number; betaJne: number; tableData: TableData;
}> {
  const a = input?.sharedA; const b = input?.uniqueB; const c = input?.uniqueC;
  if (![a, b, c].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers sharedA, uniqueB, uniqueC." };
  }
  const totalDenom = a + b + c;
  if (totalDenom <= 0) return { ok: false, error: "At least one of a, b, c must be > 0." };
  const betaJac = (b + c) / totalDenom;
  const minBC = Math.min(b, c);
  const jtuDenom = a + 2 * minBC;
  const betaJtu = jtuDenom > 0 ? (2 * minBC) / jtuDenom : 0;
  const betaJne = Math.max(0, betaJac - betaJtu);
  return finiteOk({
    ok: true, betaJac, betaJtu, betaJne,
    tableData: {
      columns: ["Jaccard Beta Partition", "Value", "Notes"],
      rows: [
        ["β_JAC (total)", betaJac.toFixed(4), "(b + c) / (a + b + c)"],
        ["β_JTU (turnover)", betaJtu.toFixed(4), "2*min(b,c) / (a + 2*min(b,c))"],
        ["β_JNE (nestedness)", betaJne.toFixed(4), "β_JAC - β_JTU (Baselga 2012)"],
      ],
    },
  });
}
