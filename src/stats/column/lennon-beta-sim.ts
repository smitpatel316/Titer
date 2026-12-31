// Lennon/Simpson pairwise beta turnover beta_sim = min(b,c)/(a+min(b,c)) (Roadmap S2-398).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseLennonText(raw: string): Result<{ aShared: number; bUnique: number; cUnique: number }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length !== 3) return { ok: false, error: "Enter 3 non-negative integers: a (shared) b c (unique)." };
  const vals = toks.map(Number);
  if (vals.some((v) => !Number.isFinite(v) || !Number.isInteger(v) || v < 0)) {
    return { ok: false, error: "a, b, and c must be non-negative integers." };
  }
  const [aShared, bUnique, cUnique] = vals;
  if (aShared + Math.min(bUnique, cUnique) <= 0) return { ok: false, error: "Require a + min(b, c) > 0." };
  return { ok: true, aShared, bUnique, cUnique };
}

export function computeLennonBetaSim(input: { aShared: number; bUnique: number; cUnique: number }): Result<{
  betaSim: number; denom: number | null; minUnique: number; tableData: TableData;
}> {
  const a = input?.aShared; const b = input?.bUnique; const c = input?.cUnique;
  if (![a, b, c].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "a, b, and c must be non-negative finite integers." };
  }
  const minUnique = Math.min(b, c);
  const scale = Math.max(a, b, c);
  const denomScaled = scale > 0 ? a / scale + minUnique / scale : 0;
  if (denomScaled <= 0) return { ok: false, error: "Require a + min(b, c) > 0." };
  // Null past the finite range; previously the scaled denom (<=2)
  // was exported/displayed as if it were a + min(b, c).
  const denom = Number.isFinite(a + minUnique) ? a + minUnique : null;
  const betaSim = (minUnique / scale) / denomScaled;
  return finiteOk({
    ok: true, betaSim, denom, minUnique,
    tableData: {
      columns: ["Lennon Beta Metric", "Value", "Notes"],
      rows: [
        ["beta_sim", betaSim.toFixed(4), "min(b, c) / (a + min(b, c))"],
        ["min(b, c)", String(minUnique), `b=${b}, c=${c}`],
        ["Denominator", denom === null ? ">1.79e308" : String(denom), `shared a=${a}`],
      ],
    },
  });
}
