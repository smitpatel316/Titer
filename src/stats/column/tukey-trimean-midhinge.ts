// Tukey resistant location/spread summary: midhinge, trimean, Gastwirth & fences (Roadmap S2-315).
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseTukeySeriesText(raw: string): Result<{ values: number[] }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length < 4) {
    return { ok: false, error: "Enter at least 4 finite numbers." };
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

function quantile(sorted: number[], p: number): number {
  const pos = p * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (pos - lo) * (sorted[hi] - sorted[lo]);
}

export interface TukeySummaryResult {
  n: number;
  q1: number;
  median: number;
  q3: number;
  iqr: number;
  midhinge: number;
  trimean: number;
  gastwirth: number;
  innerOutliers: number;
  outerOutliers: number;
  tableData: TableData;
}

export function computeTukeyTrimeanMidhinge(input: {
  values: number[];
}): Result<TukeySummaryResult> {
  const values = input?.values;
  if (!Array.isArray(values) || values.length < 4) {
    return { ok: false, error: "Provide at least 4 finite observations." };
  }
  if (values.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All observations must be finite numbers." };
  }
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const q1 = quantile(sorted, 0.25);
  const median = quantile(sorted, 0.5);
  const q3 = quantile(sorted, 0.75);
  const iqr = q3 - q1;
  const midhinge = (q1 + q3) / 2;
  const trimean = (q1 + 2 * median + q3) / 4;
  const p33 = quantile(sorted, 1 / 3);
  const p67 = quantile(sorted, 2 / 3);
  const gastwirth = 0.3 * p33 + 0.4 * median + 0.3 * p67;

  const innerLo = q1 - 1.5 * iqr;
  const innerHi = q3 + 1.5 * iqr;
  const outerLo = q1 - 3 * iqr;
  const outerHi = q3 + 3 * iqr;
  let innerOutliers = 0;
  let outerOutliers = 0;
  for (const v of sorted) {
    if (v < outerLo || v > outerHi) outerOutliers++;
    else if (v < innerLo || v > innerHi) innerOutliers++;
  }

  const tableData: TableData = {
    columns: ["Tukey Resistant Metric", "Value", "Formula / Fence"],
    rows: [
      ["Q1 / Median / Q3", `${q1.toFixed(3)} / ${median.toFixed(3)} / ${q3.toFixed(3)}`, `IQR = ${iqr.toFixed(3)}`],
      ["Midhinge / Trimean", `${midhinge.toFixed(3)} / ${trimean.toFixed(3)}`, "(Q1+Q3)/2, (Q1+2M+Q3)/4"],
      ["Gastwirth Location", gastwirth.toFixed(3), "0.3·P33 + 0.4·M + 0.3·P67"],
      ["Outliers (Inner / Outer)", `${innerOutliers} / ${outerOutliers}`, "1.5×IQR / 3×IQR"],
    ],
  };

  return finiteOk({ ok: true, n, q1, median, q3, iqr, midhinge, trimean, gastwirth, innerOutliers, outerOutliers, tableData });
}
