// Seeded nonparametric bootstrap for the estimation plot's difference
// panel (seq 940): percentile and BCa confidence intervals for the
// two-group mean/median difference (unpaired or paired), with Hedges' g
// and Cliff's delta as effect sizes. Everything is deterministic — the
// same seed always draws the same resamples, bit-for-bit, on every
// platform — so a figure's interval can be pinned exactly.
//
// Adapted from CurveBook's `crates/stats/src/bootstrap.rs` (HauserGroup/
// curvebook, commit 94a60ff422a1df8ecf3a3fe64517a5aba3526ad8), which is
// MIT OR Apache-2.0; this port uses the MIT terms. The algorithms are
// Efron's percentile/BCa intervals (Efron 1987; Efron & Tibshirani 1993,
// ch. 13-14), the two-sample jackknife acceleration of DiCiccio & Efron
// (1996), Hedges' (1981) small-sample correction, and Cliff's (1993)
// dominance statistic — see THIRD-PARTY-NOTICES.md. The normal CDF /
// quantile and lgamma come from this repo's own distributions.ts; the
// RNG is CurveBook's SplitMix64-seeded xoshiro256** design reimplemented
// over bigint u64 arithmetic.
import { lgamma, normalCdf, normalQuantile } from "./distributions";

/** Largest group size the jackknife acceleration will run on: the naive
 *  leave-one-out recomputation is O(n^2), and a column of millions of
 *  values cannot be bootstrapped on a graph redraw anyway. */
export const MAX_ESTIMATION_GROUP_N = 2000;
/** Largest resample count accepted (CurveBook's work budget, scaled to a
 *  graph: 10,000 reps of a few hundred values redraws instantly). */
export const MAX_ESTIMATION_REPS = 10000;

const U64_MASK = (1n << 64n) - 1n;

/** CurveBook's DeterministicRng (rng.rs), reimplemented: SplitMix64
 *  expands the seed into xoshiro256** state; `genIndex` is the unbiased
 *  bounded draw (power-of-two mask, else rejection). */
export class EstimationRng {
  private s: [bigint, bigint, bigint, bigint];

  constructor(seed: number) {
    if (!Number.isFinite(seed)) throw new Error("The bootstrap seed must be a finite number.");
    let z = BigInt(Math.trunc(seed)) & U64_MASK;
    const step = (): bigint => {
      z = (z + 0x9e3779b97f4a7c15n) & U64_MASK;
      let x = z;
      x = ((x ^ (x >> 30n)) * 0xbf58476d1ce4e5b9n) & U64_MASK;
      x = ((x ^ (x >> 27n)) * 0x94d049bb133111ebn) & U64_MASK;
      return (x ^ (x >> 31n)) & U64_MASK;
    };
    this.s = [step(), step(), step(), step()];
  }

  nextU64(): bigint {
    const [s0, s1, s2, s3] = this.s;
    const scaled = (s1 * 5n) & U64_MASK;
    const result = ((((scaled << 7n) | (scaled >> 57n)) & U64_MASK) * 9n) & U64_MASK;
    const t = (s1 << 17n) & U64_MASK;
    this.s[0] = s0 ^ s3 ^ s1;
    this.s[1] = s1 ^ s2 ^ s0;
    this.s[2] = (s2 ^ s0 ^ t) & U64_MASK;
    this.s[3] = (((s3 ^ s1) << 45n) | ((s3 ^ s1) >> 19n)) & U64_MASK;
    return result & U64_MASK;
  }

  /** Uniform integer in `0..n` (n >= 1), unbiased. */
  genIndex(n: number): number {
    if (!Number.isInteger(n) || n < 1) throw new Error("The bootstrap draws from at least 1 value.");
    const bound = BigInt(n);
    if ((bound & (bound - 1n)) === 0n) return Number(this.nextU64() & (bound - 1n));
    const threshold = (2n ** 64n - bound) % bound;
    for (let tries = 0; tries < 128; tries++) {
      const c = this.nextU64();
      if (c >= threshold) return Number(c % bound);
    }
    return Number(this.nextU64() % bound);
  }
}

/** Type-6 quantile (1-based position p·(n+1)) of an already-sorted array —
 *  CurveBook's `quantile_type6_sorted`. p is clamped to [0, 1]. */
export function quantileType6Sorted(sorted: number[], p: number): number {
  const n = sorted.length;
  if (n === 0) throw new Error("A quantile needs at least one value.");
  if (!Number.isFinite(p)) throw new Error("A quantile level must be a finite number.");
  if (n === 1) return sorted[0];
  const pc = Math.min(1, Math.max(0, p));
  const pos = pc * (n + 1);
  if (pos <= 1) return sorted[0];
  if (pos >= n) return sorted[n - 1];
  const k = Math.floor(pos);
  const frac = pos - k;
  const lo = sorted[k - 1];
  const hi = sorted[k];
  if (frac <= 0 || lo === hi) return lo;
  return lo + frac * (hi - lo);
}

const sortedCopy = (xs: number[]): number[] => [...xs].sort((a, b) => a - b);
const meanOf = (xs: number[]): number => xs.reduce((s, x) => s + x, 0) / xs.length;
const medianOf = (xs: number[]): number => quantileType6Sorted(sortedCopy(xs), 0.5);

/** Sample SD (n − 1); 0 when every value is the same. */
function sampleSd(xs: number[], mean: number): number {
  if (xs.length < 2) return 0;
  const ss = xs.reduce((s, x) => s + (x - mean) ** 2, 0);
  return Math.sqrt(ss / (xs.length - 1));
}

/** Hedges' J(df) = exp(lgamma(df/2) − lgamma((df−1)/2)) / sqrt(df/2) — the
 *  same factor the t test's R code uses (R_HEDGES), so the bootstrap
 *  panel's g matches the results sheet's g on the same data. */
export function hedgesJ(df: number): number {
  if (!(df >= 2)) throw new Error("Hedges' g needs at least 3 observations in total.");
  return Math.exp(lgamma(df / 2) - lgamma((df - 1) / 2)) / Math.sqrt(df / 2);
}

/** Hedges' g (unpaired): J(n_a + n_b − 2) · (mean_a − mean_b) / s_pooled. */
export function hedgesG(a: number[], b: number[]): number {
  const na = a.length;
  const nb = b.length;
  if (na < 2 || nb < 2) throw new Error("Hedges' g needs at least 2 values in each group.");
  const ma = meanOf(a);
  const mb = meanOf(b);
  const df = na + nb - 2;
  const sp2 = (a.reduce((s, x) => s + (x - ma) ** 2, 0) + b.reduce((s, x) => s + (x - mb) ** 2, 0)) / df;
  if (!(sp2 > 0)) throw new Error("Hedges' g needs some scatter in the groups (both are constant).");
  return hedgesJ(df) * ((ma - mb) / Math.sqrt(sp2));
}

/** Cliff's delta (unpaired): (#{a_i > b_j} − #{a_i < b_j}) / (n_a·n_b),
 *  in [−1, 1] — the dominance of group a over group b (Cliff 1993). */
export function cliffsDelta(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0) throw new Error("Cliff's delta needs values in both groups.");
  const bs = sortedCopy(b);
  let gt = 0;
  let lt = 0;
  for (const x of a) {
    let lo = 0;
    let hi = bs.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (bs[mid] < x) lo = mid + 1;
      else hi = mid;
    }
    const firstNotLess = lo;
    lo = firstNotLess;
    hi = bs.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (bs[mid] <= x) lo = mid + 1;
      else hi = mid;
    }
    gt += firstNotLess;
    lt += bs.length - lo;
  }
  return (gt - lt) / (a.length * b.length);
}

/** BCa adjusted quantile levels from the bias-correction proportion and
 *  the jackknife acceleration (Efron 1987, eq. 1.7-1.9): z0 =
 *  Phi^-1(prop_less), then alpha1/alpha2 through the acceleration warp.
 *  Throws when the bootstrap distribution is degenerate (prop_less 0 or
 *  1 — constant data), CurveBook's ZeroVariance case. */
export function bcaAdjustedQuantiles(
  propLess: number,
  acceleration: number,
  confidence = 0.95,
): { z0: number; alpha1: number; alpha2: number } {
  if (!(propLess > 0 && propLess < 1))
    throw new Error("BCa needs bootstrap differences on both sides of the estimate (the data may be constant).");
  if (!Number.isFinite(acceleration)) throw new Error("BCa could not compute its acceleration from the data.");
  if (!(confidence > 0 && confidence < 1)) throw new Error("The confidence level must lie between 0 and 1.");
  const alpha = 1 - confidence;
  const z0 = normalQuantile(propLess);
  const zLo = normalQuantile(alpha / 2);
  const zHi = normalQuantile(1 - alpha / 2);
  const denomLo = 1 - acceleration * (z0 + zLo);
  const denomHi = 1 - acceleration * (z0 + zHi);
  if (!(denomLo > 0) || !(denomHi > 0)) throw new Error("BCa could not compute its acceleration from the data.");
  const alpha1 = normalCdf(z0 + (z0 + zLo) / denomLo);
  const alpha2 = normalCdf(z0 + (z0 + zHi) / denomHi);
  return { z0, alpha1: Math.min(1, Math.max(0, alpha1)), alpha2: Math.min(1, Math.max(0, alpha2)) };
}

/** One-sample jackknife acceleration from leave-one-out estimates:
 *  a = sum((mean − theta_i)^3) / (6 · sum((mean − theta_i)^2)^1.5);
 *  0 when the jackknife estimates are all identical (CurveBook). */
export function jackknifeAcceleration(jack: number[]): number {
  if (jack.length < 2) return 0;
  const mean = meanOf(jack);
  let s2 = 0;
  let s3 = 0;
  for (const v of jack) {
    const u = mean - v;
    s2 += u * u;
    s3 += u * u * u;
  }
  if (!(s2 > 0)) return 0;
  return s3 / (6 * s2 ** 1.5);
}

/** Two-sample acceleration: each group's leave-one-out estimates scaled
 *  by (n − 1)/n before pooling (Efron & Tibshirani 1993; DiCiccio &
 *  Efron 1996), then the one-sample formula on the pooled moments. */
export function twoSampleAcceleration(jackA: number[], jackB: number[]): number {
  const accelPart = (jack: number[]) => {
    const n = jack.length;
    const mean = meanOf(jack);
    const scale = (n - 1) / n;
    let s2 = 0;
    let s3 = 0;
    for (const v of jack) {
      const u = scale * (mean - v);
      s2 += u * u;
      s3 += u * u * u;
    }
    return { s2, s3 };
  };
  const pa = accelPart(jackA);
  const pb = accelPart(jackB);
  const s2 = pa.s2 + pb.s2;
  if (!(s2 > 0)) return 0;
  return (pa.s3 + pb.s3) / (6 * s2 ** 1.5);
}

export type EstimationEffect = "mean" | "median";
export type EstimationBootstrapMethod = "percentile" | "bca";

export interface EstimationBootstrapResult {
  /** The estimand on the observed data (mean/median difference, a − b). */
  estimate: number;
  low: number;
  high: number;
  /** Every bootstrap replicate, in draw order — the half-violin's data. */
  distribution: number[];
  reps: number;
  seed: number;
  method: EstimationBootstrapMethod;
  effect: EstimationEffect;
  paired: boolean;
  /** Bootstrap standard error of the replicates. */
  bootstrapSe: number;
  /** Hedges' g: pooled g unpaired, g_z (SD of the differences) paired. */
  hedgesG: number;
  /** Cliff's delta; unpaired only (a paired dominance is a different estimand). */
  cliffsDelta?: number;
  /** BCa bias correction and acceleration (BCa only). */
  z0?: number;
  acceleration?: number;
}

function validateGroups(a: number[], b: number[], paired: boolean): void {
  for (const [name, xs] of [
    ["first", a],
    ["second", b],
  ] as const) {
    if (xs.some((x) => !Number.isFinite(x)))
      throw new Error(`The ${name} group holds a non-finite value — the bootstrap needs numbers only.`);
    if (xs.length < 2)
      throw new Error(`The ${name} group needs at least 2 values to bootstrap (it holds ${xs.length}).`);
    if (xs.length > MAX_ESTIMATION_GROUP_N)
      throw new Error(
        `The ${name} group holds ${xs.length} values — the bootstrap panel accepts at most ${MAX_ESTIMATION_GROUP_N} per group.`,
      );
  }
  if (paired && a.length !== b.length)
    throw new Error("A paired bootstrap needs the same number of pairs in both groups.");
}

/** The difference statistic for one (possibly resampled) pair of groups. */
function diffStat(a: number[], b: number[], effect: EstimationEffect, paired: boolean): number {
  if (paired) {
    const diffs = a.map((x, i) => x - b[i]);
    return effect === "mean" ? meanOf(diffs) : medianOf(diffs);
  }
  return effect === "mean" ? meanOf(a) - meanOf(b) : medianOf(a) - medianOf(b);
}

/** Leave-one-out estimates for the acceleration: unpaired, each group's
 *  values dropped in turn against the full other group; paired, each
 *  pair dropped from the difference series. */
function jackknifeEstimates(
  a: number[],
  b: number[],
  effect: EstimationEffect,
  paired: boolean,
): { jackA: number[]; jackB?: number[] } {
  if (paired) {
    const diffs = a.map((x, i) => x - b[i]);
    const stat = (ds: number[]) => (effect === "mean" ? meanOf(ds) : medianOf(ds));
    return { jackA: diffs.map((_, i) => stat(diffs.filter((__, j) => j !== i))) };
  }
  const loo = (xs: number[], keep: number[], dropFromA: boolean) =>
    xs.map((_, i) => {
      const rest = xs.filter((__, j) => j !== i);
      return dropFromA ? diffStat(rest, keep, effect, false) : diffStat(keep, rest, effect, false);
    });
  return { jackA: loo(a, b, true), jackB: loo(b, a, false) };
}

/** Seeded bootstrap CI for the two-group difference. `a` is the first
 *  group, `b` the second; the estimate is a − b (mean or median, unpaired
 *  or paired). Resampling mirrors CurveBook: per replicate, n_a draws
 *  from a then n_b from b (unpaired), or n pair indices (paired), from
 *  one RNG stream seeded by `seed`. */
export function estimationBootstrap(
  a: number[],
  b: number[],
  opts: {
    paired?: boolean;
    effect?: EstimationEffect;
    method?: EstimationBootstrapMethod;
    reps?: number;
    seed?: number;
    confidence?: number;
  } = {},
): EstimationBootstrapResult {
  const paired = opts.paired ?? false;
  const effect = opts.effect ?? "mean";
  const method = opts.method ?? "bca";
  const reps = Math.trunc(opts.reps ?? 2000);
  const seed = opts.seed ?? 940;
  const confidence = opts.confidence ?? 0.95;
  validateGroups(a, b, paired);
  if (!(reps >= 2)) throw new Error("The bootstrap needs at least 2 resamples.");
  if (reps > MAX_ESTIMATION_REPS) throw new Error(`The bootstrap accepts at most ${MAX_ESTIMATION_REPS} resamples.`);
  if (!(confidence > 0 && confidence < 1)) throw new Error("The confidence level must lie between 0 and 1.");

  const estimate = diffStat(a, b, effect, paired);
  if (!Number.isFinite(estimate)) throw new Error("The difference could not be computed from the data.");

  const rng = new EstimationRng(seed);
  const distribution: number[] = new Array(reps);
  const na = a.length;
  const nb = b.length;
  const bufA = new Array<number>(na);
  const bufB = new Array<number>(nb);
  for (let rep = 0; rep < reps; rep++) {
    if (paired) {
      for (let i = 0; i < na; i++) {
        const idx = rng.genIndex(na);
        bufA[i] = a[idx];
        bufB[i] = b[idx];
      }
    } else {
      for (let i = 0; i < na; i++) bufA[i] = a[rng.genIndex(na)];
      for (let i = 0; i < nb; i++) bufB[i] = b[rng.genIndex(nb)];
    }
    distribution[rep] = diffStat(bufA, bufB, effect, paired);
  }
  const sorted = sortedCopy(distribution);
  const bootstrapSe = sampleSd(distribution, meanOf(distribution));

  let low: number;
  let high: number;
  let z0: number | undefined;
  let acceleration: number | undefined;
  if (method === "percentile") {
    const alpha = 1 - confidence;
    low = quantileType6Sorted(sorted, alpha / 2);
    high = quantileType6Sorted(sorted, 1 - alpha / 2);
  } else {
    const { jackA, jackB } = jackknifeEstimates(a, b, effect, paired);
    acceleration = jackB ? twoSampleAcceleration(jackA, jackB) : jackknifeAcceleration(jackA);
    const propLess = distribution.filter((v) => v < estimate).length / reps;
    const adj = bcaAdjustedQuantiles(propLess, acceleration, confidence);
    z0 = adj.z0;
    low = quantileType6Sorted(sorted, adj.alpha1);
    high = quantileType6Sorted(sorted, adj.alpha2);
  }
  if (low > high) [low, high] = [high, low];

  let g: number;
  if (paired) {
    const diffs = a.map((x, i) => x - b[i]);
    const sd = sampleSd(diffs, meanOf(diffs));
    if (!(sd > 0)) throw new Error("Hedges' g needs some scatter in the paired differences (they are constant).");
    g = hedgesJ(diffs.length - 1) * (meanOf(diffs) / sd);
  } else {
    g = hedgesG(a, b);
  }

  return {
    estimate,
    low,
    high,
    distribution,
    reps,
    seed,
    method,
    effect,
    paired,
    bootstrapSe,
    hedgesG: g,
    cliffsDelta: paired ? undefined : cliffsDelta(a, b),
    z0,
    acceleration,
  };
}
