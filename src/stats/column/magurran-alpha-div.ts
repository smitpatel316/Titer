// Kempton-Taylor interquartile slope Q-statistic (Roadmap S2-411).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseMagurranQText(raw: string): Result<{ counts: number[] }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length < 4) return { ok: false, error: "Enter at least 4 positive species abundances." };
  const counts = tokens.map(Number);
  if (counts.some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "All species abundances must be finite and > 0." };
  }
  return { ok: true, counts };
}

function quantileType7(sorted: number[], p: number): number {
  const h = (sorted.length - 1) * p;
  const lo = Math.floor(h);
  const hi = Math.min(sorted.length - 1, lo + 1);
  return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo]);
}

export function computeMagurranQ(input: { counts: number[] }): Result<{
  qStat: number; r1: number; r2: number; nSpecies: number; tableData: TableData;
}> {
  const counts = input?.counts;
  if (!Array.isArray(counts) || counts.length < 4) {
    return { ok: false, error: "Provide at least 4 positive species abundances." };
  }
  if (counts.some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "All species abundances must be finite and > 0." };
  }
  const sorted = [...counts].sort((a, b) => a - b);
  const r1 = quantileType7(sorted, 0.25);
  const r2 = quantileType7(sorted, 0.75);
  if (!(r2 > r1)) return { ok: false, error: "Interquartile range is degenerate (R2 <= R1)." };
  const logRatio = Math.log(r2) - Math.log(r1);
  if (!Number.isFinite(logRatio) || logRatio <= 0) {
    return { ok: false, error: "Log quartile ratio must be finite and > 0." };
  }
  const qStat = (0.5 * sorted.length) / logRatio;
  return finiteOk({
    ok: true, qStat, r1, r2, nSpecies: sorted.length,
    tableData: {
      columns: ["Kempton-Taylor Q Metric", "Value", "Notes"],
      rows: [
        ["Q statistic", qStat.toFixed(4), "0.5 * S / ln(R2 / R1)"],
        ["R1 (25th pct)", r1.toPrecision(5), "Lower quartile abundance"],
        ["R2 (75th pct)", r2.toPrecision(5), "Upper quartile abundance"],
        ["Species (S)", String(sorted.length), "Type-7 quantile slope"],
      ],
    },
  });
}
