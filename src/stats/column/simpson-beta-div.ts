// Simpson turnover beta-diversity and Baselga nestedness partitioning (Roadmap S2-437).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseSimpsonBetaText(raw: string): Result<{ a: number; b: number; c: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 3) return { ok: false, error: "Enter 3 non-negative integers: a b c (shared, unique A, unique B)." };
  const [a, b, c] = tokens.map(Number);
  if (![a, b, c].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c must be non-negative integers." };
  return { ok: true, a, b, c };
}

export function computeSimpsonBeta(input: { a: number; b: number; c: number }): Result<{
  betaSim: number; betaSne: number; betaSor: number; tableData: TableData;
}> {
  const { a, b, c } = input ?? {};
  if (![a, b, c].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c." };
  }
  const scale = Math.max(a, b, c);
  if (scale <= 0) return { ok: false, error: "Require a + min(b, c) > 0 (both sites non-empty)." };
  const [A, B, C] = [a / scale, b / scale, c / scale];
  const minBC = Math.min(B, C);
  const simDenom = A + minBC;
  const sorDenom = 2 * A + B + C;
  if (simDenom <= 0 || sorDenom <= 0) {
    return { ok: false, error: "Require a + min(b, c) > 0 (both sites non-empty)." };
  }
  const betaSim = minBC / simDenom;
  const betaSor = (B + C) / sorDenom;
  const betaSne = Math.max(0, betaSor - betaSim);
  return finiteOk({
    ok: true, betaSim, betaSne, betaSor,
    tableData: {
      columns: ["Simpson Beta-Diversity Metric", "Value", "Notes"],
      rows: [
        ["Simpson turnover (β_sim)", betaSim.toFixed(4), "min(b,c) / (a + min(b,c))"],
        ["Nestedness-resultant (β_sne)", betaSne.toFixed(4), "β_sor - β_sim (Baselga 2010)"],
        ["Sørensen total (β_sor)", betaSor.toFixed(4), "(b + c) / (2a + b + c)"],
        ["Counts (a,b,c)", `${a}, ${b}, ${c}`, "Shared, Unique A, Unique B"],
      ],
    },
  });
}
