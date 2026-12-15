// Gaussian kernel density estimation for the density and ridgeline graphs.
// The bandwidth is Silverman's rule of thumb exactly as R's `bw.nrd0`
// (stats::bw.nrd0, after Silverman 1986, Density Estimation, §3.4.2):
//   h = 0.9 * min(SD, IQR / 1.34) * n^(-0.2)
// with the same fallbacks R uses when that minimum is 0 (the SD, then
// |x[1]|, then 1), so a constant column still gets a finite bandwidth and
// its curve is the spike it should be. The IQR is R's type-7 quantile
// difference, as `IQR()` computes it. The curve is evaluated on a grid
// from min - 3h to max + 3h (R density()'s `cut = 3` default).
import { maxOf, minOf, sd } from "./summary";

/** R's type-7 quantile: h = (n - 1)p + 1 (1-based), linearly interpolated. */
function quantile7(sorted: number[], p: number): number {
  const h = (sorted.length - 1) * p;
  const lo = Math.floor(h);
  return sorted[lo] + (h - lo) * ((sorted[lo + 1] ?? sorted[lo]) - sorted[lo]);
}

/** The Silverman (R `bw.nrd0`) bandwidth of `values`; 0 with fewer than 2. */
export function silvermanBandwidth(values: number[]): number {
  const n = values.length;
  if (n < 2) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const spread = sd(values);
  const iqr = quantile7(sorted, 0.75) - quantile7(sorted, 0.25);
  let lo = Math.min(spread, iqr / 1.34);
  if (lo === 0) lo = spread || Math.abs(values[0]) || 1;
  return 0.9 * lo * n ** -0.2;
}

/** The Gaussian KDE of `values` with bandwidth `h` at each `x`:
 *  f(x) = (1/(n·h)) Σ φ((x−xᵢ)/h). */
export function kdeOnGrid(values: number[], h: number, x: number[]): number[] {
  const norm = 1 / (values.length * h * Math.SQRT2 * Math.sqrt(Math.PI));
  return x.map((at) => {
    let sum = 0;
    for (const v of values) {
      const u = (at - v) / h;
      sum += Math.exp(-0.5 * u * u);
    }
    return norm * sum;
  });
}

/** The Gaussian KDE of `values` with bandwidth `h` on `points` grid points
 *  spanning [min - cut*h, max + cut*h] (R density()'s `cut = 3` grid). */
export function gaussianKde(
  values: number[],
  h: number,
  points: number,
  cut = 3,
): { x: number[]; y: number[] } {
  const lo = minOf(values) - cut * h;
  const hi = maxOf(values) + cut * h;
  const x = Array.from({ length: points }, (_, i) => lo + (i * (hi - lo)) / (points - 1));
  return { x, y: kdeOnGrid(values, h, x) };
}
