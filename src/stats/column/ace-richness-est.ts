// Abundance-based Coverage Estimator (ACE) (Chao & Lee 1992, Roadmap S2-388).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseAceText(raw: string): Result<{ counts: number[] }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length < 2) return { ok: false, error: "Enter at least 2 non-negative integer counts." };
  const counts: number[] = [];
  for (const t of toks) {
    const v = Number(t);
    if (!Number.isFinite(v) || !Number.isInteger(v) || v < 0) return { ok: false, error: `Invalid integer count "${t}".` };
    counts.push(v);
  }
  if (counts.filter((c) => c > 0).length < 1) return { ok: false, error: "Require at least 1 positive taxon count." };
  return { ok: true, counts };
}

export function computeAceRichness(input: { counts: number[]; rareThreshold?: number }): Result<{
  sAce: number; sObs: number; sAbund: number; sRare: number; nRare: number; cAce: number; gamma2: number; tableData: TableData;
}> {
  const counts = input?.counts;
  const k = input?.rareThreshold ?? 10;
  if (!Array.isArray(counts) || counts.length < 1 || counts.some((v) => !Number.isFinite(v) || !Number.isInteger(v) || v < 0)) {
    return { ok: false, error: "Provide non-negative finite integer counts." };
  }
  if (!Number.isFinite(k) || !Number.isInteger(k) || k < 2) {
    return { ok: false, error: "Rare threshold k must be an integer >= 2." };
  }
  const pos = counts.filter((c) => c > 0);
  if (pos.length < 1) return { ok: false, error: "Require at least 1 positive taxon count." };
  const sObs = pos.length;
  const abund = pos.filter((c) => c > k);
  const rare = pos.filter((c) => c <= k);
  const sAbund = abund.length;
  const sRare = rare.length;
  if (sRare === 0) {
    return finiteOk({
      ok: true, sAce: sAbund, sObs, sAbund, sRare: 0, nRare: 0, cAce: 1, gamma2: 0,
      tableData: {
        columns: ["ACE Richness Metric", "Value", "Notes"],
        rows: [["S_ACE", String(sAbund), "No rare taxa (<= k)"], ["C_ACE", "1.0000", `k=${k}`], ["gamma^2", "0.0000", "S_rare=0"]],
      },
    });
  }
  const nRare = rare.reduce((s, c) => s + c, 0);
  const f1 = rare.filter((c) => c === 1).length;
  const cAce = 1 - f1 / nRare;
  if (cAce <= 0) return { ok: false, error: "All rare taxa are singletons (C_ace = 0); ACE is undefined." };
  if (nRare <= 1) return { ok: false, error: "Require N_rare > 1 for ACE CV estimation." };
  let sumRare = 0;
  for (const c of rare) sumRare += c * (c - 1);
  const gamma2 = Math.max(0, (sRare / cAce) * (sumRare / (nRare * (nRare - 1))) - 1);
  const sAce = sAbund + sRare / cAce + (f1 / cAce) * gamma2;
  return finiteOk({
    ok: true, sAce, sObs, sAbund, sRare, nRare, cAce, gamma2,
    tableData: {
      columns: ["ACE Richness Metric", "Value", "Notes"],
      rows: [
        ["S_ACE", sAce.toFixed(3), `k=${k}, S_obs=${sObs}`],
        ["C_ACE (coverage)", cAce.toFixed(4), `f1=${f1}, N_rare=${nRare}`],
        ["gamma^2 (CV^2)", gamma2.toFixed(4), `S_abund=${sAbund}, S_rare=${sRare}`],
      ],
    },
  });
}
