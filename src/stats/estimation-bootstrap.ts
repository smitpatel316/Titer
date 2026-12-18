// Seeded nonparametric bootstrap for the estimation plot's difference
// panel (seq 940, fallthrough Round 28): percentile and BCa confidence
// intervals for the two-group mean/median difference (unpaired or
// paired), with Hedges' g and Cliff's delta as effect sizes. Everything
// is deterministic — the same seed always draws the same resamples,
// bit-for-bit, on every platform — so a figure's interval can be pinned
// exactly. The fallthrough adds the log scale (difference of log means),
// the ratio statistic (paired geometric-mean ratio, exp of the log-
// difference statistic), and Cumming multi-group panels (one seeded
// difference per non-control group, shared-control or adjacent pairs).
// The raw difference path is unchanged bit-for-bit.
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
/** The scale the statistic runs on: raw values, or their natural logs
 *  (the lognormal t test's scale). A log scale needs values above 0. */
export type EstimationScale = "raw" | "log";
/** The statistic: the (log-)difference itself, or its exponential — the
 *  geometric-mean ratio (paired ratio t test; unpaired, the ratio of
 *  geometric means). A ratio implies the log scale. */
export type EstimationStatistic = "difference" | "ratio";
/** Cumming multi-group pairing: every group against the first (the
 *  control), or each group against the one before it (adjacent). */
export type EstimationLayout = "shared-control" | "adjacent";

export interface EstimationBootstrapOptions {
  paired?: boolean;
  effect?: EstimationEffect;
  method?: EstimationBootstrapMethod;
  reps?: number;
  seed?: number;
  confidence?: number;
  /** Working scale (default "raw"); "log" needs values above 0. */
  scale?: EstimationScale;
  /** Statistic on the working scale (default "difference"). */
  statistic?: EstimationStatistic;
}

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
  /** The working scale the statistic ran on ("raw" unless asked). */
  scale?: EstimationScale;
  /** The statistic ("difference" unless asked for the ratio). */
  statistic?: EstimationStatistic;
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

/** The statistic on the working (possibly log) arrays: the difference, or
 *  — for a ratio — its exponential (the geometric-mean ratio paired, the
 *  ratio of geometric means unpaired). The BCa jackknife runs on this
 *  statistic's own scale, ratio included. */
function statisticOf(
  a: number[],
  b: number[],
  effect: EstimationEffect,
  paired: boolean,
  statistic: EstimationStatistic,
): number {
  const d = diffStat(a, b, effect, paired);
  return statistic === "ratio" ? Math.exp(d) : d;
}

/** Leave-one-out estimates for the acceleration: unpaired, each group's
 *  values dropped in turn against the full other group; paired, each
 *  pair dropped from the difference series. */
function jackknifeEstimates(
  a: number[],
  b: number[],
  effect: EstimationEffect,
  paired: boolean,
  statistic: EstimationStatistic,
): { jackA: number[]; jackB?: number[] } {
  if (paired) {
    const rest = (xs: number[], i: number) => xs.filter((__, j) => j !== i);
    return { jackA: a.map((_, i) => statisticOf(rest(a, i), rest(b, i), effect, true, statistic)) };
  }
  const loo = (xs: number[], keep: number[], dropFromA: boolean) =>
    xs.map((_, i) => {
      const rest = xs.filter((__, j) => j !== i);
      return dropFromA
        ? statisticOf(rest, keep, effect, false, statistic)
        : statisticOf(keep, rest, effect, false, statistic);
    });
  return { jackA: loo(a, b, true), jackB: loo(b, a, false) };
}

/** Seeded bootstrap CI for the two-group difference. `a` is the first
 *  group, `b` the second; the estimate is a − b (mean or median, unpaired
 *  or paired). Resampling mirrors CurveBook: per replicate, n_a draws
 *  from a then n_b from b (unpaired), or n pair indices (paired), from
 *  one RNG stream seeded by `seed`. `scale: "log"` works on the natural
 *  logs (values above 0 only); `statistic: "ratio"` exponentiates the
 *  log-scale statistic (and implies the log scale). Effect sizes run on
 *  the working scale, so a log-scale g is the t test's g on the logs. */
export function estimationBootstrap(
  a: number[],
  b: number[],
  opts: EstimationBootstrapOptions = {},
): EstimationBootstrapResult {
  const paired = opts.paired ?? false;
  const effect = opts.effect ?? "mean";
  const method = opts.method ?? "bca";
  const reps = Math.trunc(opts.reps ?? 2000);
  const seed = opts.seed ?? 940;
  const confidence = opts.confidence ?? 0.95;
  const statistic = opts.statistic ?? "difference";
  const scale: EstimationScale = statistic === "ratio" ? "log" : (opts.scale ?? "raw");
  validateGroups(a, b, paired);
  if (!(reps >= 2)) throw new Error("The bootstrap needs at least 2 resamples.");
  if (reps > MAX_ESTIMATION_REPS) throw new Error(`The bootstrap accepts at most ${MAX_ESTIMATION_REPS} resamples.`);
  if (!(confidence > 0 && confidence < 1)) throw new Error("The confidence level must lie between 0 and 1.");
  if (scale === "log") {
    for (const [name, xs] of [
      ["first", a],
      ["second", b],
    ] as const) {
      const bad = xs.find((x) => x <= 0);
      if (bad !== undefined)
        throw new Error(`The log bootstrap needs values above 0; the ${name} group holds ${bad}.`);
    }
  }
  const wa = scale === "log" ? a.map(Math.log) : a;
  const wb = scale === "log" ? b.map(Math.log) : b;

  const estimate = statisticOf(wa, wb, effect, paired, statistic);
  if (!Number.isFinite(estimate)) throw new Error("The difference could not be computed from the data.");

  const rng = new EstimationRng(seed);
  const distribution: number[] = new Array(reps);
  const na = wa.length;
  const nb = wb.length;
  const bufA = new Array<number>(na);
  const bufB = new Array<number>(nb);
  for (let rep = 0; rep < reps; rep++) {
    if (paired) {
      for (let i = 0; i < na; i++) {
        const idx = rng.genIndex(na);
        bufA[i] = wa[idx];
        bufB[i] = wb[idx];
      }
    } else {
      for (let i = 0; i < na; i++) bufA[i] = wa[rng.genIndex(na)];
      for (let i = 0; i < nb; i++) bufB[i] = wb[rng.genIndex(nb)];
    }
    distribution[rep] = statisticOf(bufA, bufB, effect, paired, statistic);
  }
  // Sweep 139: a resample can leave double range while the estimate
  // stays finite (a ratio resample exponentiating past ~709, a raw
  // resample mean summing past 1e308) — refuse loudly instead of
  // leaking Infinity/NaN into the interval, SE and half-violin.
  if (distribution.some((v) => !Number.isFinite(v)))
    throw new Error("The bootstrap differences could not be computed from the data (a resample left the finite range).");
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
    const { jackA, jackB } = jackknifeEstimates(wa, wb, effect, paired, statistic);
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
    const diffs = wa.map((x, i) => x - wb[i]);
    if (diffs.length < 3)
      throw new Error("The paired bootstrap needs at least 3 pairs (Hedges' g is undefined for 2).");
    const sd = sampleSd(diffs, meanOf(diffs));
    if (!(sd > 0)) throw new Error("Hedges' g needs some scatter in the paired differences (they are constant).");
    g = hedgesJ(diffs.length - 1) * (meanOf(diffs) / sd);
  } else {
    g = hedgesG(wa, wb);
  }

  if (!Number.isFinite(low) || !Number.isFinite(high) || !Number.isFinite(bootstrapSe) || !Number.isFinite(g))
    throw new Error("The bootstrap interval could not be computed from the data.");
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
    scale,
    statistic,
    bootstrapSe,
    hedgesG: g,
    cliffsDelta: paired ? undefined : cliffsDelta(wa, wb),
    z0,
    acceleration,
  };
}

export interface EstimationPanelGroup {
  name: string;
  values: number[];
}

export interface CummingPanelResult {
  /** The reference group the slot subtracts from (the first group,
   *  shared-control): the estimate is control − group, the same
   *  direction the two-group panel and the linked t test report
   *  (first group minus second), so adding groups never flips a sign. */
  control: string;
  /** The non-reference group the slot compares against the control. */
  group: string;
  result: EstimationBootstrapResult;
}

/** Cumming estimation panels: one seeded bootstrap difference per
 *  non-first group — the first group minus each other group
 *  ("shared-control", the default) or minus its successor ("adjacent"
 *  pairs read predecessor − group). Panel i draws from seed + i, so
 *  panel 0 is exactly the two-group bootstrap on the same seed and a
 *  saved figure's panels are reproducible panel by panel. A failure
 *  in any panel throws (the caller falls back loudly); no panel is
 *  silently dropped. */
export function cummingBootstrapPanels(
  groups: EstimationPanelGroup[],
  opts: EstimationBootstrapOptions & { layout?: EstimationLayout } = {},
): CummingPanelResult[] {
  if (groups.length < 2) throw new Error("A Cumming panel needs at least two groups.");
  const layout = opts.layout ?? "shared-control";
  const baseSeed = opts.seed ?? 940;
  const panels: CummingPanelResult[] = [];
  for (let i = 1; i < groups.length; i++) {
    const ref = layout === "adjacent" ? groups[i - 1] : groups[0];
    const result = estimationBootstrap(ref.values, groups[i].values, { ...opts, seed: baseSeed + (i - 1) });
    panels.push({ control: ref.name, group: groups[i].name, result });
  }
  return panels;
}
