// Patten (1962) redundancy R and evenness 1 - R (Roadmap S2-406).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parsePattenText(raw: string): Result<{ counts: number[] }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length < 2) return { ok: false, error: "Enter at least 2 non-negative integer counts." };
  const counts: number[] = [];
  for (const t of toks) {
    const v = Number(t);
    if (!Number.isFinite(v) || !Number.isInteger(v) || v < 0) return { ok: false, error: `Invalid integer count "${t}".` };
    counts.push(v);
  }
  const pos = counts.filter((c) => c > 0);
  const scale = pos.reduce((m, c) => Math.max(m, c), 0);
  const scaledTotal = scale > 0 ? pos.reduce((s, c) => s + c / scale, 0) : 0;
  if (pos.length < 2 || Math.log(scale) + Math.log(scaledTotal) <= Math.log(pos.length)) return { ok: false, error: "Require >=2 positive taxa and total N > S_obs." };
  return { ok: true, counts };
}

export function computePattenEvenness(input: { counts: number[] }): Result<{
  redundancyR: number; evenness: number; shannonH: number; hMax: number; hMin: number; tableData: TableData;
}> {
  const counts = input?.counts;
  if (!Array.isArray(counts) || counts.length < 2 || counts.some((v) => !Number.isFinite(v) || !Number.isInteger(v) || v < 0)) {
    return { ok: false, error: "Provide at least 2 non-negative finite integer counts." };
  }
  const pos = counts.filter((c) => c > 0);
  const sObs = pos.length;
  const scale = pos.reduce((m, c) => Math.max(m, c), 0);
  const scaled = scale > 0 ? pos.map((c) => c / scale) : [];
  const scaledTotal = scaled.reduce((s, c) => s + c, 0);
  const logN = scale > 0 ? Math.log(scale) + Math.log(scaledTotal) : -Infinity;
  if (sObs < 2 || logN <= Math.log(sObs)) return { ok: false, error: "Require >=2 positive taxa and total N > S_obs." };
  const totalN = scaledTotal * scale;
  let shannonH = 0;
  for (const c of scaled) { const p = c / scaledTotal; shannonH -= p * Math.log(p); }
  const hMax = Math.log(sObs);
  const q = Math.exp(Math.log(sObs - 1) - logN);
  const hMin = -(1 - q) * Math.log1p(-q) + q * logN;
  if (!Number.isFinite(hMax - hMin) || hMax <= hMin) return { ok: false, error: "Degenerate entropy range (H_max <= H_min)." };
  const redundancyR = Math.max(0, Math.min(1, (hMax - shannonH) / (hMax - hMin)));
  const evenness = 1 - redundancyR;
  return finiteOk({
    ok: true, redundancyR, evenness, shannonH, hMax, hMin,
    tableData: {
      columns: ["Patten Redundancy Metric", "Value", "Notes"],
      rows: [
        ["Redundancy R", redundancyR.toFixed(4), "(H_max - H') / (H_max - H_min)"],
        ["Evenness (1 - R)", evenness.toFixed(4), Number.isFinite(totalN) ? `S=${sObs}, N=${totalN}` : `S=${sObs}, N~10^${(logN / Math.LN10).toFixed(1)}`],
        ["H' / H_max / H_min", `${shannonH.toFixed(3)} / ${hMax.toFixed(3)} / ${hMin.toFixed(3)}`, "Natural log nats"],
      ],
    },
  });
}
