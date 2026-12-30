// Hurlbert Probability of Interspecific Encounter (PIE) (Roadmap S2-387).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseHurlbertPieText(raw: string): Result<{ counts: number[] }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length < 2) return { ok: false, error: "Enter at least 2 non-negative integer counts." };
  const counts: number[] = [];
  for (const t of toks) {
    const v = Number(t);
    if (!Number.isFinite(v) || !Number.isInteger(v) || v < 0) return { ok: false, error: `Invalid integer count "${t}".` };
    counts.push(v);
  }
  const pos = counts.filter((c) => c > 0);
  const totalN = pos.reduce((s, c) => s + c, 0);
  if (pos.length < 2 || totalN < 2) return { ok: false, error: "Require >=2 positive taxa and total N >= 2." };
  return { ok: true, counts };
}

export function computeHurlbertPie(input: { counts: number[] }): Result<{
  pie: number; simpsonD: number; effectiveSpecies: number | null; sObs: number; totalN: number; tableData: TableData;
}> {
  const counts = input?.counts;
  if (!Array.isArray(counts) || counts.length < 2 || counts.some((v) => !Number.isFinite(v) || !Number.isInteger(v) || v < 0)) {
    return { ok: false, error: "Provide at least 2 non-negative finite integer counts." };
  }
  const pos = counts.filter((c) => c > 0);
  const totalN = pos.reduce((s, c) => s + c, 0);
  if (pos.length < 2 || totalN < 2) return { ok: false, error: "Require >=2 positive taxa and total N >= 2." };
  const simpsonD = pos.reduce((s, c) => { const p = c / totalN; return s + p * p; }, 0);
  const pieRaw = (totalN / (totalN - 1)) * (1 - simpsonD);
  const pie = Math.min(1, pieRaw);
  // All-singleton samples give PIE = 1 exactly; that is a valid
  // result, only ENS = 1/(1-PIE) is undefined there.
  const effectiveSpecies: number | null = pie >= 1 ? null : 1 / (1 - pie);
  return finiteOk({
    ok: true, pie, simpsonD, effectiveSpecies, sObs: pos.length, totalN,
    tableData: {
      columns: ["Hurlbert PIE Metric", "Value", "Notes"],
      rows: [
        ["PIE", pie.toFixed(4), "Unbiased Gini-Simpson"],
        ["Simpson D", simpsonD.toFixed(4), "sum(p_i^2)"],
        ["ENS_PIE", effectiveSpecies === null ? "undefined (PIE = 1)" : effectiveSpecies.toFixed(3), "1 / (1 - PIE)"],
      ],
    },
  });
}
