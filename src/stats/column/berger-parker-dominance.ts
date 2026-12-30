// Berger-Parker dominance index (Roadmap S2-365).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseBergerParkerText(raw: string): Result<{ counts: number[] }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length < 2) return { ok: false, error: "Enter at least 2 non-negative finite weights." };
  const counts: number[] = [];
  for (const t of toks) {
    const v = Number(t);
    if (!Number.isFinite(v) || v < 0) return { ok: false, error: `Invalid weight "${t}".` };
    counts.push(v);
  }
  if (counts.reduce((s, v) => s + v, 0) <= 0) return { ok: false, error: "Total weight must be > 0." };
  return { ok: true, counts };
}

export function computeBergerParkerDominance(input: { counts: number[] }): Result<{
  dominance: number; reciprocal: number; topSharePct: number; tier: string; tableData: TableData;
}> {
  const counts = input?.counts;
  if (!Array.isArray(counts) || counts.length < 2 || counts.some((v) => !Number.isFinite(v) || v < 0)) {
    return { ok: false, error: "Provide at least 2 non-negative finite weights." };
  }
  let maxVal = 0; for (const v of counts) if (v > maxVal) maxVal = v;
  if (maxVal <= 0) return { ok: false, error: "Total weight must be > 0." };
  // Scaled total: raw sum overflows at ~1e308 weights (dominance 0,
  // reciprocal Infinity, valid input rejected by finiteOk).
  const scaledTotal = counts.reduce((s, v) => s + v / maxVal, 0);
  const dominance = 1 / scaledTotal;
  const reciprocal = scaledTotal;
  const topSharePct = dominance * 100;
  const tier = dominance < 0.25 ? "Low (<0.25)" : dominance < 0.5 ? "Moderate (0.25-0.50)" : "High (>=0.50)";
  return finiteOk({ ok: true, dominance, reciprocal, topSharePct, tier, tableData: {
    columns: ["Berger-Parker Metric", "Value", "Notes"],
    rows: [
      ["Dominance d = N_max / N", dominance.toFixed(4), tier],
      ["Reciprocal (1 / d)", reciprocal.toFixed(3), `Bins=${counts.length}`],
      ["Top Taxon Share", `${topSharePct.toFixed(1)}%`, `Max=${maxVal}`],
    ],
  }});
}
