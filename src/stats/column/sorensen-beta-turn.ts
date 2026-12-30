// Baselga (2010) Sørensen beta diversity partition: total, turnover, nestedness (Roadmap S2-420).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseSorensenBetaText(raw: string): Result<{ sharedA: number; uniqueB: number; uniqueC: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 3) return { ok: false, error: "Enter exactly 3 non-negative integers: a b c (shared, unique B, unique C)." };
  const [a, b, c] = tokens.map(Number);
  if (![a, b, c].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c must be non-negative integers." };
  return { ok: true, sharedA: a, uniqueB: b, uniqueC: c };
}

export function computeSorensenBeta(input: { sharedA: number; uniqueB: number; uniqueC: number }): Result<{
  betaSor: number; betaSim: number; betaSne: number; tableData: TableData;
}> {
  const a = input?.sharedA; const b = input?.uniqueB; const c = input?.uniqueC;
  if (![a, b, c].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers sharedA, uniqueB, uniqueC." };
  }
  const sorDenom = 2 * a + b + c;
  if (sorDenom <= 0) return { ok: false, error: "At least one of a, b, c must be > 0." };
  const betaSor = (b + c) / sorDenom;
  const minBC = Math.min(b, c);
  const simDenom = a + minBC;
  const betaSim = simDenom > 0 ? minBC / simDenom : 0;
  const betaSne = Math.max(0, betaSor - betaSim);
  return finiteOk({
    ok: true, betaSor, betaSim, betaSne,
    tableData: {
      columns: ["Sørensen Beta Partition", "Value", "Notes"],
      rows: [
        ["β_SOR (total)", betaSor.toFixed(4), "(b + c) / (2a + b + c)"],
        ["β_SIM (turnover)", betaSim.toFixed(4), "min(b,c) / (a + min(b,c))"],
        ["β_SNE (nestedness)", betaSne.toFixed(4), "β_SOR - β_SIM (Baselga 2010)"],
      ],
    },
  });
}
