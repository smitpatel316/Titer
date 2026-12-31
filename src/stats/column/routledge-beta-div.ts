// Routledge (1977) beta diversity beta_R = S^2/(2r + S) - 1 (Roadmap S2-399).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseRoutledgeText(raw: string): Result<{ totalSpeciesS: number; overlapPairsR: number }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length !== 2) return { ok: false, error: "Enter 2 integers: S (total species) r (overlapping pairs)." };
  const [s, r] = toks.map(Number);
  if (![s, r].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "S and r must be non-negative integers." };
  }
  if (s < 2 || (s > 0 && r / s > (s - 1) / 2)) return { ok: false, error: "Require S >= 2 and 0 <= r <= S(S-1)/2." };
  return { ok: true, totalSpeciesS: s, overlapPairsR: r };
}

export function computeRoutledgeBeta(input: { totalSpeciesS: number; overlapPairsR: number }): Result<{
  betaR: number; maxPairs: number; overlapFrac: number; tableData: TableData;
}> {
  const s = input?.totalSpeciesS; const r = input?.overlapPairsR;
  if (![s, r].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "S and r must be non-negative finite integers." };
  }
  const maxPairs = s * ((s - 1) / 2);
  if (s < 2 || s > 1e154 || r / s > (s - 1) / 2) return { ok: false, error: "Require 2 <= S <= 1e154 (representable pair count) and 0 <= r <= S(S-1)/2." };
  const betaR = s / (2 * (r / s) + 1) - 1;
  const overlapFrac = (r / s) / ((s - 1) / 2);
  return finiteOk({
    ok: true, betaR, maxPairs, overlapFrac,
    tableData: {
      columns: ["Routledge Beta Metric", "Value", "Notes"],
      rows: [
        ["beta_R", betaR.toFixed(4), "S^2 / (2r + S) - 1"],
        ["Overlap fraction", overlapFrac.toFixed(4), `r=${r} / ${maxPairs}`],
        ["Total species S", String(s), "Routledge (1977)"],
      ],
    },
  });
}
