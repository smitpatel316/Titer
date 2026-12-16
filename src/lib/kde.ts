// Gaussian kernel density estimation for the density and ridgeline graphs.
// The bandwidth is Silverman's rule of thumb exactly as R's `bw.nrd0`
// (stats::bw.nrd0, after Silverman 1986, Density Estimation, §3.4.2):
//   h = 0.9 * min(SD, IQR / 1.34) * n^(-0.2)
// with the same fallbacks R uses when that minimum is 0 (the SD, then
// |x[1]|, then 1), so a constant column still gets a finite bandwidth and
// its curve is the spike it should be. The IQR is R's type-7 quantile
// difference, as `IQR()` computes it. The curve is evaluated on a grid
// from min - 3h to max + 3h (R density()'s `cut = 3` default).
//
// Two guards beyond R (sweep 128):
//  - Extreme magnitudes are scaled by the largest magnitude before any
//    arithmetic and rescaled after, so [1e308, 1e308] and [-1e308, 1e308]
//    produce a finite grid and curve instead of ±Infinity/NaN. Grid
//    points past the finite range (max + 3h can exceed it) clamp to
//    ±Number.MAX_VALUE. Scaling engages only outside 1e±100, so
//    ordinary results are unchanged.
//  - Large evaluations are not O(n × grid): past a small exact
//    threshold the values are linearly binned onto bins of width h/16
//    and convolved with the Gaussian kernel truncated at ±4h
//    (O(n + grid × kernel)), or, when the grid is sparse against h,
//    each value adds its truncated kernel to the few grid points within
//    ±4h. Normalization is the exact 1/(n·h·√(2π)) either way. The
//    approximation is bounded and deliberate: linear binning at h/16
//    widens the effective kernel by ~0.03% at the peak and the ±4h
//    truncation omits at most ~0.03% of the peak height, so large-n
//    curves sit within ~0.1% of the exact sum — far below the grid's
//    own resolution. Small evaluations (including every reference pin)
//    keep the exact per-value sum.
import { maxOf, minOf, sd } from "./summary";

/** R's type-7 quantile: h = (n - 1)p + 1 (1-based), linearly interpolated. */
function quantile7(sorted: number[], p: number): number {
  const h = (sorted.length - 1) * p;
  const lo = Math.floor(h);
  return sorted[lo] + (h - lo) * ((sorted[lo + 1] ?? sorted[lo]) - sorted[lo]);
}

const maxAbsOf = (values: number[]) => values.reduce((a, b) => Math.max(a, Math.abs(b)), 0);

/** Magnitudes outside this band are scaled before KDE arithmetic. */
const extremeScale = (scale: number) => scale > 1e100 || (scale > 0 && scale < 1e-100);

function bandwidthCore(values: number[]): number {
  const n = values.length;
  const sorted = [...values].sort((a, b) => a - b);
  const spread = sd(values);
  const iqr = quantile7(sorted, 0.75) - quantile7(sorted, 0.25);
  let lo = Math.min(spread, iqr / 1.34);
  if (lo === 0) lo = spread || Math.abs(values[0]) || 1;
  return 0.9 * lo * n ** -0.2;
}

/** The Silverman (R `bw.nrd0`) bandwidth of `values`; 0 with fewer than 2. */
export function silvermanBandwidth(values: number[]): number {
  if (values.length < 2) return 0;
  const scale = maxAbsOf(values);
  // Scaled arithmetic at extreme magnitudes: the type-7 interpolation
  // and the IQR difference overflow there (quantile7([-1e308, 1e308])
  // differences to Infinity) though the bandwidth itself is finite.
  if (Number.isFinite(scale) && extremeScale(scale)) return bandwidthCore(values.map((v) => v / scale)) * scale;
  return bandwidthCore(values);
}

/** Evaluations at or below this many value×grid pairs use the exact sum. */
const EXACT_PAIRS = 65_536;
/** Kernel truncation for the large-n paths, in bandwidths. */
const TRUNCATE = 4;

/** The exact KDE sum at each `x` (the reference computation). */
function kdeExact(values: number[], h: number, x: number[]): number[] {
  // Division last: n·h·√(2π) overflows at extreme h though the density
  // itself is a finite (subnormal) number.
  const norm = 1 / (values.length * Math.SQRT2 * Math.sqrt(Math.PI)) / h;
  return x.map((at) => {
    let sum = 0;
    for (const v of values) {
      const u = (at - v) / h;
      sum += Math.exp(-0.5 * u * u);
    }
    return norm * sum;
  });
}

/** Large-n KDE by linear binning (bins h/16 wide) + truncated convolution. */
function kdeBinned(values: number[], h: number, x: number[]): number[] {
  const norm = 1 / (values.length * Math.SQRT2 * Math.sqrt(Math.PI)) / h;
  const bw = h / 16;
  const origin = x[0] - TRUNCATE * h - bw;
  const last = x[x.length - 1] + TRUNCATE * h;
  const bins = new Float64Array(Math.ceil((last - origin) / bw) + 2);
  for (const v of values) {
    const p = (v - origin) / bw;
    const j = Math.floor(p);
    // Outside the bin range a value is more than TRUNCATE·h from every
    // grid point: its kernel is truncated away, never clamped into an
    // edge bin (which would invent mass at the edge).
    if (j < 0 || j >= bins.length - 1) continue;
    const frac = p - j;
    bins[j] += 1 - frac;
    bins[j + 1] += frac;
  }
  return x.map((at) => {
    const jLo = Math.max(0, Math.ceil((at - TRUNCATE * h - origin) / bw));
    const jHi = Math.min(bins.length - 1, Math.floor((at + TRUNCATE * h - origin) / bw));
    let sum = 0;
    for (let j = jLo; j <= jHi; j++) {
      if (bins[j] === 0) continue;
      const u = (at - (origin + j * bw)) / h;
      sum += bins[j] * Math.exp(-0.5 * u * u);
    }
    return norm * sum;
  });
}

/** Large-n KDE on a grid sparse against h: each value adds its truncated
 *  kernel to the grid points within ±TRUNCATE·h (a handful when the grid
 *  spacing exceeds h). Consecutive duplicate grid points (a clamped
 *  extreme grid) share one sum. `x` must be ascending. */
function kdeTruncated(values: number[], h: number, x: number[]): number[] {
  const norm = 1 / (values.length * Math.SQRT2 * Math.sqrt(Math.PI)) / h;
  const uniq: number[] = [];
  const slot: number[] = [];
  for (const at of x) {
    if (uniq.length === 0 || at !== uniq[uniq.length - 1]) uniq.push(at);
    slot.push(uniq.length - 1);
  }
  const sums = new Float64Array(uniq.length);
  const reach = TRUNCATE * h;
  for (const v of values) {
    // First grid point >= v - reach, by binary search.
    let lo = 0;
    let hi = uniq.length;
    const from = v - reach;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (uniq[mid] < from) lo = mid + 1;
      else hi = mid;
    }
    for (let i = lo; i < uniq.length && uniq[i] <= v + reach; i++) {
      const u = (uniq[i] - v) / h;
      sums[i] += Math.exp(-0.5 * u * u);
    }
  }
  return slot.map((i) => norm * sums[i]);
}

/** The Gaussian KDE of `values` with bandwidth `h` at each `x`:
 *  f(x) = (1/(n·h)) Σ φ((x−xᵢ)/h). Exact for small evaluations; binned /
 *  truncated (within ~0.1% of exact, see the header) for large ones. */
export function kdeOnGrid(values: number[], h: number, x: number[]): number[] {
  const n = values.length;
  // Extreme magnitudes scale before every path, the small exact return
  // included (Low#279): `(at - v) / h` overflows at 1e308 scale though the
  // standardized difference is moderate, silently dropping a kernel
  // contribution. Non-finite inputs keep the exact sum's NaN poisoning.
  if (n > 0 && x.length > 0 && h > 0) {
    let scale = Math.max(Math.abs(x[0]!), Math.abs(x[x.length - 1]!), h);
    let finite = Number.isFinite(scale) && x.every(Number.isFinite);
    for (const v of values) {
      if (!Number.isFinite(v)) finite = false;
      else if (Math.abs(v) > scale) scale = Math.abs(v);
    }
    if (finite && extremeScale(scale) && h / scale > 0)
      return kdeOnGrid(
        values.map((v) => v / scale),
        h / scale,
        x.map((at) => at / scale),
      ).map((y) => y / scale);
  }
  // The binned convolution costs ~128 kernel evaluations a grid point,
  // so it only wins once n is well past that, however long the grid is.
  if (n <= 256 || x.length === 0 || !(h > 0) || n * x.length <= EXACT_PAIRS) return kdeExact(values, h, x);
  // Anything non-finite keeps the exact sum's NaN poisoning.
  let scale = Math.max(Math.abs(x[0]), Math.abs(x[x.length - 1]), h);
  let finite = Number.isFinite(scale) && x.every(Number.isFinite);
  for (const v of values) {
    if (!Number.isFinite(v)) finite = false;
    else if (Math.abs(v) > scale) scale = Math.abs(v);
  }
  if (!finite) return kdeExact(values, h, x);
  if (extremeScale(scale)) {
    const hs = h / scale;
    // A bandwidth that underflows against the values' magnitude is a
    // spike the exact sum already handles; scaling would lose it.
    if (hs > 0)
      return kdeOnGrid(
        values.map((v) => v / scale),
        hs,
        x.map((at) => at / scale),
      ).map((y) => y / scale);
  }
  // Med#65 precision guard: at 1e16-scale coordinates with a bandwidth
  // far below the magnitude, the bin index (v-origin)/bw exceeds 2^53 and
  // its fractional part — the linear-binning weights — is lost. Rescaling
  // by a power of two is exact and returns the same computation to a
  // range where bin indices are representable; results rescale back.
  if (scale / h > 1e7) {
    const k = 2 ** Math.floor(Math.log2(scale));
    const hs = h / k;
    if (k > 1 && Number.isFinite(k) && hs > 0 && Number.isFinite(hs))
      return kdeOnGrid(
        values.map((v) => v / k),
        hs,
        x.map((at) => at / k),
      ).map((y) => y / k);
  }
  const span = x[x.length - 1] - x[0];
  const ascending = x.every((at, i) => i === 0 || at >= x[i - 1]);
  if (!ascending) return kdeExact(values, h, x);
  // Binning's bin count grows with span/h; past the bound the grid is
  // sparse against h and the truncated per-value path is the cheap one.
  return span / h <= 1024 ? kdeBinned(values, h, x) : kdeTruncated(values, h, x);
}

/** The Gaussian KDE of `values` with bandwidth `h` on `points` grid points
 *  spanning [min - cut*h, max + cut*h] (R density()'s `cut = 3` grid). */
export function gaussianKde(
  values: number[],
  h: number,
  points: number,
  cut = 3,
): { x: number[]; y: number[] } {
  const scale = Math.max(maxAbsOf(values), Math.abs(h));
  if (values.length > 0 && h > 0 && Number.isFinite(scale) && extremeScale(scale) && h / scale > 0) {
    // Scaled grid, rescaled after: min - cut·h / max + cut·h overflow at
    // extreme magnitudes though the curve is finite. Endpoints past the
    // finite range clamp to ±MAX_VALUE (the true grid end is
    // unrepresentable there; a clamped finite grid still draws).
    const scaled = values.map((v) => v / scale);
    const hs = h / scale;
    const lo = minOf(scaled) - cut * hs;
    const hi = maxOf(scaled) + cut * hs;
    const grid = Array.from({ length: points }, (_, i) => lo + (i * (hi - lo)) / (points - 1));
    // Densities are evaluated at the clamped coordinates actually
    // returned (Low#280): past the finite range several grid points share
    // one returned x (±MAX_VALUE), and their densities must describe that
    // coordinate, not their distinct unclamped ones. Unclipped points
    // keep their exact grid values.
    const xOut = grid.map((at) => Math.max(-Number.MAX_VALUE, Math.min(Number.MAX_VALUE, at * scale)));
    const evalGrid = grid.map((at, i) => (xOut[i] === at * scale ? at : xOut[i]! / scale));
    return {
      x: xOut,
      y: kdeOnGrid(scaled, hs, evalGrid).map((y) => y / scale),
    };
  }
  const lo = minOf(values) - cut * h;
  const hi = maxOf(values) + cut * h;
  const x = Array.from({ length: points }, (_, i) => lo + (i * (hi - lo)) / (points - 1));
  return { x, y: kdeOnGrid(values, h, x) };
}
