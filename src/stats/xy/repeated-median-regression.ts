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
  // Work in power-of-two-scaled coordinates (exact rescaling) so pairwise
  // differences, OLS sums of squares and residuals cannot overflow or
  // underflow at extreme magnitudes (e.g. x and y both ~1e200, slope 1).
  const pow2Scale = (m: number) => (m > 0 ? Math.pow(2, Math.floor(Math.log2(m))) : 1);
  const xScale = pow2Scale(Math.max(...x.map((v) => Math.abs(v))));
  const yScale = pow2Scale(Math.max(...y.map((v) => Math.abs(v))));
  const xs = x.map((v) => v / xScale);
  const ys = y.map((v) => v / yScale);
  const perPoint: number[] = [];
  for (let i = 0; i < n; i++) {
    const slopes: number[] = [];
    for (let j = 0; j < n; j++) {
      if (j === i || xs[j] === xs[i]) continue;
      slopes.push((ys[j] - ys[i]) / (xs[j] - xs[i]));
    }
    if (slopes.length) perPoint.push(median(slopes.sort((a, b) => a - b)));
  }
  const slopeScaled = median(perPoint.sort((a, b) => a - b));
  // yScale/xScale can overflow (x ~1e-300, y ~1e300); a zero scaled
  // slope must stay 0, not 0 * Infinity (sweep189 E3).
  const rescaleSlope = (v: number) => {
    if (v === 0) return 0;
    // (v * yScale) / xScale with a log fallback, as in BP/White:
    // v * (yScale / xScale) reads 0 when the ratio underflows to 0
    // (x ~1e200, y ~1e-130) although v itself is ~1e300 and the
    // rescaled slope is representable; 0 is finite, so the old
    // finite-check never reached the log fallback on that side.
    const direct = (v * yScale) / xScale;
    return Number.isFinite(direct) && direct !== 0 ? direct
      : Math.sign(v) * Math.exp(Math.log(Math.abs(v)) + Math.log(yScale) - Math.log(xScale));
  };
  const slope = rescaleSlope(slopeScaled);
  const interceptScaled = median(ys.map((yi, i) => yi - slopeScaled * xs[i]).sort((a, b) => a - b));
  const intercept = interceptScaled * yScale;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; }
  const olsSlope = rescaleSlope(sxy / sxx);
  const residuals = ys.map((yi, i) => Math.abs(yi - (interceptScaled + slopeScaled * xs[i]))).sort((a, b) => a - b);
  const residualMad = 1.4826 * median(residuals) * yScale;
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
