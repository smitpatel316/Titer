// The mean, SD, SEM, median and quartiles of numbers, for what the graphs draw at once
// (error bars, centers, boxes); analyses take theirs from R.
//
// Empty-input contract (v1.5.0 m18): mean([]) and median([]) are NaN by
// definition (0/0), sem([]) likewise — these helpers never see an empty
// group from a current caller, and their return type stays `number` so the
// ~10 graph/stats call sites need no null-plumbing. The boundary that
// surfaces descriptives, `describe` in stats/column/base.ts, coerces NaN
// to null for an empty group instead.

export const mean = (v: number[]): number => {
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  // Overflow fallback only: same-sign huge values (1e308 + 1e308) sum to
  // Infinity though their mean is finite (R's mean agrees: 1e308). Summing
  // the pre-divided values keeps the fallback finite; the naive path above
  // is unchanged whenever it is finite, so well-behaved results are
  // bit-identical. Empty input keeps the documented NaN (0/0).
  if (Number.isFinite(m) || v.length === 0) return m;
  const pre = v.reduce((a, b) => a + b / v.length, 0);
  if (Number.isFinite(pre)) return pre;
  // Second fallback (Low#119): three MAX_VALUE terms already overflow the
  // pre-divided sum (each MAX/3 rounds up a hair, ×3 passes MAX). Summing
  // magnitude-normalized values keeps every term ≤ 1; the scale restores
  // exactly (MAX/MAX = 1 per term). A NaN scale (NaN input) keeps the NaN.
  const scale = v.reduce((a, b) => Math.max(a, Math.abs(b)), 0);
  if (!(scale > 0)) return pre;
  return scale * (v.reduce((a, b) => a + b / scale, 0) / v.length);
};

/** The smallest and largest of numbers, any number of them (Math.min(...v) overflows the
 *  call stack past ~100,000 values); ±Infinity with none. */
export const minOf = (v: number[]) => v.reduce((a, b) => (b < a ? b : a), Infinity);
export const maxOf = (v: number[]) => v.reduce((a, b) => (b > a ? b : a), -Infinity);

/** The sample SD (n − 1); 0 with fewer than 2 values. */
export function sd(v: number[]): number {
  if (v.length < 2) return 0;
  const m = mean(v);
  const naive = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1));
  if (Number.isFinite(naive)) return naive;
  // Overflow fallback only: squared deviations overflow at 1e308 magnitudes
  // (and the mean itself may have needed its fallback). Deviations from the
  // first value are formed BEFORE scaling (Low#121: scaling the raw values
  // first quantizes tightly clustered huge values onto the coarse scaled
  // grid); scaling by the largest deviation keeps every square finite and
  // cancels back out. Same estimator, scaled arithmetic — engaged only
  // when the naive path is non-finite, so well-behaved results are
  // bit-identical. A NaN deviation (NaN input, or ∞ − ∞) propagates as
  // NaN, never a silent 0 (Low#120).
  const ref = v[0];
  const dev = v.map((x) => x - ref);
  const scale = dev.reduce((a, b) => Math.max(a, Math.abs(b)), 0);
  if (Number.isNaN(scale)) return NaN;
  if (scale === Infinity) {
    // The deviations themselves overflowed (cross-sign extremes such as
    // [1e308, −1e308], where x − ref passes the double range): fall back
    // to scaling the raw values, the pre-Low#121 form — finite there.
    const rawScale = v.reduce((a, b) => Math.max(a, Math.abs(b)), 0);
    const u = v.map((x) => x / rawScale);
    const mu = u.reduce((a, b) => a + b, 0) / u.length;
    return rawScale * Math.sqrt(u.reduce((a, b) => a + (b - mu) ** 2, 0) / (v.length - 1));
  }
  if (!(scale > 0)) return 0;
  const u = dev.map((d) => d / scale);
  const mu = u.reduce((a, b) => a + b, 0) / u.length;
  return scale * Math.sqrt(u.reduce((a, b) => a + (b - mu) ** 2, 0) / (v.length - 1));
}

/** The standard error of the mean; 0 with fewer than 2 values. */
export const sem = (v: number[]) => sd(v) / Math.sqrt(v.length);

export function median(v: number[]): number {
  const s = [...v].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  if (s.length % 2) return s[mid];
  const sum = s[mid - 1] + s[mid];
  // Overflow fallback only: two 1e308 middles sum to Infinity though their
  // average is finite (R's median agrees: 1e308). Halving first is exact.
  return Number.isFinite(sum) ? sum / 2 : s[mid - 1] / 2 + s[mid] / 2;
}

/** The geometric mean (exp of the mean of the logs), or null when any value
 *  is zero or negative — the log is undefined there, so Prism plots no
 *  geometric mean at all rather than a wrong value. Null, not NaN: the
 *  graph callers decide how an undefined center shows (see `centerOf`). */
export function geometricMean(v: number[]): number | null {
  if (v.length === 0 || v.some((x) => x <= 0)) return null;
  const g = Math.exp(mean(v.map((x) => Math.log(x))));
  return Number.isFinite(g) ? g : null;
}

/** The geometric SD factor (exp of the SD of the logs), or null when any
 *  value is zero or negative — same undefinedness as the geometric mean. */
export function geometricSdFactor(v: number[]): number | null {
  if (v.length === 0 || v.some((x) => x <= 0)) return null;
  // The factor itself can exceed the double range (logs spanning 1e-308 to
  // 1e308 give exp(~1003)): blank like every other undefined geometric
  // result, never Infinity — errorOf draws no bar for null.
  const f = Math.exp(sd(v.map((x) => Math.log(x))));
  return Number.isFinite(f) ? f : null;
}

/** The geometric 95% CI (the log-scale mean ± t·SEM, back-transformed), or
 *  null when any value is zero or negative. Needs the t critical value, so
 *  it takes it as a parameter instead of importing the t distribution here. */
export function geometricCi(v: number[], tCrit: number): { low: number; high: number } | null {
  if (v.length < 2 || v.some((x) => x <= 0)) return null;
  const logs = v.map((x) => Math.log(x));
  const half = tCrit * sem(logs);
  const m = mean(logs);
  const low = Math.exp(m - half);
  const high = Math.exp(m + half);
  return Number.isFinite(low) && Number.isFinite(high) ? { low, high } : null;
}

/** The `p` quantile as Descriptive statistics gives it (R's type 6, the (n + 1)p method):
 *  between the two values ranked around (n + 1)p, the smallest or largest beyond them. */
export function quantile(v: number[], p: number): number {
  const s = [...v].sort((a, b) => a - b);
  const h = Math.min(Math.max((s.length + 1) * p, 1), s.length) - 1;
  const lo = Math.floor(h);
  const loV = s[lo];
  const hiV = s[lo + 1] ?? s[lo];
  const diff = hiV - loV;
  // Overflow fallback only: interpolating across signs at 1e308 magnitudes
  // makes the difference infinite though the weighted value is finite
  // (R's type-6 form is the weighted one: (1-g)*lo + g*hi). The difference
  // form above is bit-identical whenever it is finite.
  return Number.isFinite(diff) ? loV + (h - lo) * diff : (1 - (h - lo)) * loV + (h - lo) * hiV;
}

/** A box as Titer draws it, handed to Plotly, which then computes none of its own: its
 *  quartiles (`quantile`) and whiskers to the minimum and maximum, or Tukey's: to the
 *  furthest values within 1.5 × IQR of the quartiles. */
export function boxOf(v: number[], whiskers: "minmax" | "tukey" = "minmax") {
  const [q1, q3] = [quantile(v, 0.25), quantile(v, 0.75)];
  const reach = whiskers === "tukey" ? 1.5 * (q3 - q1) : Infinity;
  const inside = v.filter((x) => x >= q1 - reach && x <= q3 + reach);
  return { q1, median: median(v), q3, lowerfence: minOf(inside), upperfence: maxOf(inside) };
}
