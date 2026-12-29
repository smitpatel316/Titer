// Siegel repeated-median regression: median of per-point median slopes,
// 50% breakdown robust line fit with OLS contrast (Roadmap S2-222).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseXyRowsText(raw: string): Result<{ x: number[]; y: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,;\t\s]+/).filter(Boolean);
    if (parts.length !== 2) return { ok: false, error: `Row ${i + 1} must be: x, y.` };
    const bad = parts.some((t) => /^[+-]?(nan|inf(inity)?)$/i.test(t) || !Number.isFinite(Number(t)));
    if (bad) {
      // Only an explicit x,y header may be skipped; a corrupt first data
      // row must fail loudly, never be swallowed as a header.
      if (i === 0 && /^x$/i.test(parts[0]) && /^y$/i.test(parts[1])) continue;
      return { ok: false, error: `Row ${i + 1} contains an invalid value.` };
    }
    x.push(Number(parts[0]));
    y.push(Number(parts[1]));
  }
  if (x.length < 4) return { ok: false, error: "Provide at least 4 x,y rows." };
  return { ok: true, x, y };
}

function median(sorted: number[]): number {
  const m = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[m] : sorted[m - 1] / 2 + sorted[m] / 2;
}

export interface RepeatedMedianResult {
  n: number;
  slope: number;
  intercept: number;
  olsSlope: number;
  residualMad: number;
  tableData: TableData;
}

export function computeRepeatedMedian(input: { x: number[]; y: number[] }): Result<RepeatedMedianResult> {
  const { x, y } = input ?? ({} as never);
  if (!Array.isArray(x) || !Array.isArray(y) || x.length !== y.length || x.length < 4) {
    return { ok: false, error: "Provide equal-length x and y arrays with at least 4 points." };
  }
  if (x.length > 400) return { ok: false, error: "At most 400 points are supported (O(n^2) pairwise slopes)." };
  if ([...x, ...y].some((v) => !Number.isFinite(v))) return { ok: false, error: "All values must be finite." };
  if (new Set(x).size < 2) return { ok: false, error: "x must take at least 2 distinct values." };
  const n = x.length;
  const perPoint: number[] = [];
  for (let i = 0; i < n; i++) {
    const slopes: number[] = [];
    for (let j = 0; j < n; j++) {
      if (j === i || x[j] === x[i]) continue;
      slopes.push((y[j] - y[i]) / (x[j] - x[i]));
    }
    if (slopes.length) perPoint.push(median(slopes.sort((a, b) => a - b)));
  }
  const slope = median(perPoint.sort((a, b) => a - b));
  const intercept = median(y.map((yi, i) => yi - slope * x[i]).sort((a, b) => a - b));
  const mx = x.reduce((a, b) => a + b, 0) / n;
  const my = y.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; }
  const olsSlope = sxy / sxx;
  const residuals = y.map((yi, i) => Math.abs(yi - (intercept + slope * x[i]))).sort((a, b) => a - b);
  const residualMad = 1.4826 * median(residuals);
  if (![slope, intercept, olsSlope, residualMad].every(Number.isFinite)) {
    return { ok: false, error: "Result is not finite; check input magnitudes." };
  }
  const tableData: TableData = {
    columns: ["Repeated-median regression", "Value"],
    rows: [
      ["N", String(n)],
      ["Slope (repeated median)", slope.toPrecision(6)],
      ["Intercept", intercept.toPrecision(6)],
      ["Slope (OLS, for contrast)", olsSlope.toPrecision(6)],
      ["Residual MAD (scaled)", residualMad.toPrecision(6)],
    ],
  };
  return { ok: true, n, slope, intercept, olsSlope, residualMad, tableData };
}
