// Baselga (2010) pairwise beta partitioning (beta_sor, beta_sim, beta_nes) (Roadmap S2-400).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseBaselgaText(raw: string): Result<{ aShared: number; bUnique: number; cUnique: number }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length !== 3) return { ok: false, error: "Enter 3 non-negative integers: a (shared) b c (unique)." };
  const vals = toks.map(Number);
  if (vals.some((v) => !Number.isFinite(v) || !Number.isInteger(v) || v < 0)) {
    return { ok: false, error: "a, b, and c must be non-negative integers." };
  }
  const [aShared, bUnique, cUnique] = vals;
  if (2 * aShared + bUnique + cUnique <= 0 || aShared + Math.min(bUnique, cUnique) <= 0) {
    return { ok: false, error: "Require a + min(b, c) > 0 and 2a + b + c > 0." };
  }
  return { ok: true, aShared, bUnique, cUnique };
}

export function computeBaselgaBeta(input: { aShared: number; bUnique: number; cUnique: number }): Result<{
  betaSor: number; betaSim: number; betaNes: number; tableData: TableData;
}> {
  const a = input?.aShared; const b = input?.bUnique; const c = input?.cUnique;
  if (![a, b, c].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "a, b, and c must be non-negative finite integers." };
  }
  const scale = Math.max(a, b, c);
  const as = scale > 0 ? a / scale : 0; const bs = scale > 0 ? b / scale : 0; const cs = scale > 0 ? c / scale : 0;
  const sorDen = 2 * as + bs + cs;
  const simDen = as + Math.min(bs, cs);
  if (sorDen <= 0 || simDen <= 0) return { ok: false, error: "Require a + min(b, c) > 0 and 2a + b + c > 0." };
  const betaSor = (bs + cs) / sorDen;
  const betaSim = Math.min(bs, cs) / simDen;
  const betaNes = Math.max(0, betaSor - betaSim);
  return finiteOk({
    ok: true, betaSor, betaSim, betaNes,
    tableData: {
      columns: ["Baselga Beta Component", "Value", "Notes"],
      rows: [
        ["beta_sor (total)", betaSor.toFixed(4), "(b + c) / (2a + b + c)"],
        ["beta_sim (turnover)", betaSim.toFixed(4), "min(b, c) / (a + min(b, c))"],
        ["beta_nes (nestedness)", betaNes.toFixed(4), "beta_sor - beta_sim"],
      ],
    },
  });
}
