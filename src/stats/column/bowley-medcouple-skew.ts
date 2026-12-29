// Robust skewness: Bowley quartile skew + Hubert-Vandervieren medcouple
// with skewness-adjusted boxplot fences (Roadmap S2-213).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseSkewValuesText(raw: string): Result<{ values: number[] }> {
  const toks = raw.split(/[\s,;\t]+/).map((s) => s.trim()).filter(Boolean);
  if (toks.length < 5) return { ok: false, error: "Provide at least 5 numeric values." };
  const values: number[] = [];
  for (const t of toks) {
    if (/^(nan|inf(inity)?)$/i.test(t)) return { ok: false, error: `Invalid value "${t}".` };
    const v = Number(t);
    if (!Number.isFinite(v)) return { ok: false, error: `Invalid value "${t}".` };
    values.push(v);
  }
  return { ok: true, values };
}

function quantile(sorted: number[], p: number): number {
  const h = (sorted.length - 1) * p;
  const lo = Math.floor(h);
  const hi = Math.ceil(h);
  return lo === hi ? sorted[lo] : sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo]);
}

export interface BowleyMedcoupleResult {
  n: number;
  median: number;
  q1: number;
  q3: number;
  iqr: number;
  bowley: number;
  medcouple: number;
  lowerFence: number;
  upperFence: number;
  outlierCount: number;
  tableData: TableData;
}

export function computeBowleyMedcoupleSkew(input: { values: number[] }): Result<BowleyMedcoupleResult> {
  const values = input?.values;
  if (!Array.isArray(values) || values.length < 5) return { ok: false, error: "Provide at least 5 values." };
  if (values.length > 2000) return { ok: false, error: "Medcouple kernel is O(n^2); provide at most 2000 values." };
  if (values.some((v) => !Number.isFinite(v))) return { ok: false, error: "All values must be finite numbers." };
  // Work on max-abs-scaled values so differences/IQR cannot overflow
  // for huge (or underflow for tiny) finite inputs; Bowley/medcouple
  // are scale-invariant, location outputs are rescaled below.
  const scale = Math.max(...values.map((v) => Math.abs(v)));
  if (!(scale > 0)) return { ok: false, error: "Interquartile range is zero; skewness is undefined for this sample." };
  const sorted = values.map((v) => v / scale).sort((a, b) => a - b);
  const q1 = quantile(sorted, 0.25);
  const median = quantile(sorted, 0.5);
  const q3 = quantile(sorted, 0.75);
  const iqr = q3 - q1;
  if (!(iqr > 0)) return { ok: false, error: "Interquartile range is zero; skewness is undefined for this sample." };
  const bowley = (q3 + q1 - 2 * median) / iqr;

  // Medcouple: median of kernels h(xi,xj) over xi <= median <= xj, xi < xj.
  const kernels: number[] = [];
  for (const xi of sorted) {
    if (xi > median) break;
    for (const xj of sorted) {
      if (xj < median || xj <= xi) continue;
      kernels.push(((xj - median) - (median - xi)) / (xj - xi));
    }
  }
  if (kernels.length === 0) return { ok: false, error: "Medcouple is undefined when all values sit on one side of the median." };
  kernels.sort((a, b) => a - b);
  const medcouple = quantile(kernels, 0.5);

  // Hubert & Vandervieren (2008) adjusted boxplot fences.
  const lowerFence = medcouple >= 0
    ? q1 - 1.5 * Math.exp(-4 * medcouple) * iqr
    : q1 - 1.5 * Math.exp(-3 * medcouple) * iqr;
  const upperFence = medcouple >= 0
    ? q3 + 1.5 * Math.exp(3 * medcouple) * iqr
    : q3 + 1.5 * Math.exp(4 * medcouple) * iqr;
  const outlierCount = sorted.filter((v) => v < lowerFence || v > upperFence).length;

  const tableData: TableData = {
    columns: ["Robust skewness", "Value"],
    rows: [
      ["n / median", `${sorted.length} / ${(median * scale).toFixed(4)}`],
      ["Q1 / Q3 (IQR)", `${(q1 * scale).toFixed(4)} / ${(q3 * scale).toFixed(4)} (${(iqr * scale).toFixed(4)})`],
      ["Bowley quartile skewness", bowley.toFixed(4)],
      ["Medcouple (MC)", medcouple.toFixed(4)],
      ["Adjusted boxplot fences", `${(lowerFence * scale).toFixed(4)} to ${(upperFence * scale).toFixed(4)}`],
      ["Outliers beyond fences", String(outlierCount)],
    ],
  };
  return {
    ok: true, n: sorted.length, median: median * scale, q1: q1 * scale, q3: q3 * scale,
    iqr: iqr * scale, bowley, medcouple, lowerFence: lowerFence * scale,
    upperFence: upperFence * scale, outlierCount, tableData,
  };
}
