// Rousseeuw & Croux (1993) 50%-breakdown scale estimators S_n and Q_n (Roadmap S2-313).
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseRousseeuwSeriesText(raw: string): Result<{ values: number[] }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length < 4) {
    return { ok: false, error: "Enter at least 4 finite numbers." };
  }
  if (tokens.length > 2000) {
    return { ok: false, error: "Maximum 2,000 observations supported for O(n²) pairwise scale." };
  }
  const values: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const n = Number(tokens[i]);
    if (!Number.isFinite(n)) {
      return { ok: false, error: `Invalid number "${tokens[i]}" at position ${i + 1}.` };
    }
    values.push(n);
  }
  return finiteOk({ ok: true, values });
}

function lowMedian(sorted: number[]): number {
  return sorted[Math.floor((sorted.length - 1) / 2)];
}

function highMedian(sorted: number[]): number {
  return sorted[Math.floor(sorted.length / 2)];
}

function median(sorted: number[]): number {
  const m = sorted.length;
  return m % 2 === 1 ? sorted[(m - 1) / 2] : (sorted[m / 2 - 1] + sorted[m / 2]) / 2;
}

export interface RousseeuwScaleResult {
  n: number;
  sd: number;
  madNorm: number;
  sn: number;
  qn: number;
  tableData: TableData;
}

export function computeSnQnRousseeuwScale(input: {
  values: number[];
}): Result<RousseeuwScaleResult> {
  const values = input?.values;
  if (!Array.isArray(values) || values.length < 4 || values.length > 2000) {
    return { ok: false, error: "Provide between 4 and 2,000 finite observations." };
  }
  if (values.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All observations must be finite numbers." };
  }
  const n = values.length;
  const mean = values.reduce((s, v) => s + v, 0) / n;
  const sd = Math.sqrt(values.reduce((s, v) => s + (v - mean) * (v - mean), 0) / (n - 1));
  const sorted = [...values].sort((a, b) => a - b);
  const med = median(sorted);
  const absDev = values.map((v) => Math.abs(v - med)).sort((a, b) => a - b);
  const madNorm = 1.4826 * median(absDev);

  // S_n = c_s * 1.1926 * lomed_i (himed_j |x_i - x_j|), j over all n (incl. i)
  const rowMeds: number[] = [];
  const diffs: number[] = [];
  for (let i = 0; i < n; i++) {
    const dRow: number[] = [];
    for (let j = 0; j < n; j++) {
      // Sweep195: himed is over all n differences incl. the zero self-distance;
      // excluding it shifted the order statistic up one at odd n.
      const d = Math.abs(values[i] - values[j]);
      dRow.push(d);
      if (j > i) diffs.push(d);
    }
    dRow.sort((a, b) => a - b);
    rowMeds.push(highMedian(dRow));
  }
  rowMeds.sort((a, b) => a - b);
  // Sweep195: c_n/d_n tables were shifted by two (n=4 used the n=2 factor).
  const snFiniteCorr = n <= 9 ? [0, 0, 0.743, 1.851, 0.954, 1.351, 0.993, 1.198, 1.005, 1.131][n] : n % 2 === 1 ? n / (n - 0.9) : 1;
  const sn = snFiniteCorr * 1.1926 * lowMedian(rowMeds);

  // Q_n = d_n * 2.21914 * diffs_(k), h = floor(n/2)+1, k = h*(h-1)/2
  diffs.sort((a, b) => a - b);
  const h = Math.floor(n / 2) + 1;
  const k = (h * (h - 1)) / 2;
  const dnFiniteCorr = n <= 9 ? [0, 0, 0.399, 0.994, 0.512, 0.844, 0.611, 0.857, 0.669, 0.872][n] : n % 2 === 1 ? n / (n + 1.4) : n / (n + 3.8);
  const qn = dnFiniteCorr * 2.21914 * diffs[k - 1];

  const tableData: TableData = {
    columns: ["Scale Estimator", "Value", "Breakdown"],
    rows: [
      ["Classical SD", sd.toFixed(4), "0%"],
      ["Normal-consistent MAD", madNorm.toFixed(4), "50%"],
      ["Rousseeuw-Croux S_n", sn.toFixed(4), "50% (asymmetric OK)"],
      ["Rousseeuw-Croux Q_n", qn.toFixed(4), "50% (82% efficiency)"],
    ],
  };

  return finiteOk({ ok: true, n, sd, madNorm, sn, qn, tableData });
}
