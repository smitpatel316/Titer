// First-order Jackknife richness estimator (Roadmap S2-382).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseJackknife1Text(raw: string): Result<{ counts: number[] }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length < 2) return { ok: false, error: "Enter at least 2 non-negative integer counts." };
  const counts: number[] = [];
  for (const t of toks) {
    const v = Number(t);
    if (!Number.isFinite(v) || !Number.isInteger(v) || v < 0) return { ok: false, error: `Invalid integer count "${t}".` };
    counts.push(v);
  }
  if (!counts.some((c) => c > 0)) return { ok: false, error: "At least one count must be > 0." };
  return { ok: true, counts };
}

export function computeJackknife1Richness(input: { counts: number[]; nSamples?: number }): Result<{
  sObs: number; uniques: number; nSamples: number; jack1: number; se: number | null; completenessPct: number; tableData: TableData;
}> {
  const counts = input?.counts; const k = input?.nSamples ?? 10;
  if (!Array.isArray(counts) || counts.length < 2 || counts.some((v) => !Number.isFinite(v) || !Number.isInteger(v) || v < 0)) {
    return { ok: false, error: "Provide at least 2 non-negative finite integer counts." };
  }
  if (!Number.isFinite(k) || !Number.isInteger(k) || k < 2) return { ok: false, error: "Sample count k must be an integer >= 2." };
  const pos = counts.filter((c) => c > 0);
  if (pos.length === 0) return { ok: false, error: "At least one taxon must be > 0." };
  if (pos.reduce((m, v) => Math.max(m, v), -Infinity) > k) return { ok: false, error: `Incidence counts cannot exceed k=${k} samples.` };
  const sObs = pos.length;
  const uniques = pos.filter((c) => c === 1).length;
  const adj = (uniques * (k - 1)) / k;
  const jack1 = sObs + adj;
  // The exact jackknife-1 variance (Heltshe & Forrester) needs the
  // per-sample distribution of uniques, which species incidence
  // counts alone do not determine; do not fabricate an SE.
  const se: number | null = null;
  const completenessPct = jack1 > 0 ? Math.min(100, (sObs / jack1) * 100) : 100;
  return finiteOk({ ok: true, sObs, uniques, nSamples: k, jack1, se, completenessPct, tableData: {
    columns: ["Jackknife-1 Metric", "Value", "Notes"],
    rows: [
      ["Jackknife-1 Richness", jack1.toFixed(2), `k=${k} samples; SE needs per-sample unique counts`],
      ["Observed / Uniques (f₁)", `${sObs} / ${uniques}`, `Completeness ${completenessPct.toFixed(1)}%`],
    ],
  }});
}
