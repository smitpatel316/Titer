// Pure deterministic (seeded Mulberry32) bootstrap CI & two-group permutation test (Roadmap S2-18).
// Zero external dependencies.

export type BootstrapStatistic = "mean" | "median" | "trimmed-mean" | "geometric-mean";

export interface BootstrapCiResult {
  statistic: BootstrapStatistic;
  n: number;
  observed: number;
  bootMean: number;
  bootSe: number;
  ciLow: number;
  ciHigh: number;
  confLevel: number;
  resamples: number;
  seed: number;
}

export interface PermutationTestResult {
  statistic: "mean-diff" | "median-diff";
  nA: number;
  nB: number;
  observedDiff: number;
  pValue: number;
  permutations: number;
  seed: number;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function quantileSorted(sorted: readonly number[], p: number): number {
  const n = sorted.length;
  const pos = (n - 1) * p;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo]! * (1 - (pos - lo)) + sorted[hi]! * (pos - lo);
}

function evalStat(vals: readonly number[], stat: BootstrapStatistic): number {
  const n = vals.length;
  if (stat === "mean") {
    return vals.reduce((a, b) => a + b, 0) / n;
  }
  if (stat === "geometric-mean") {
    return Math.exp(vals.reduce((a, b) => a + Math.log(b), 0) / n);
  }
  const sorted = [...vals].sort((a, b) => a - b);
  if (stat === "median") {
    return quantileSorted(sorted, 0.5);
  }
  // 10% trimmed mean
  const trim = Math.floor(n * 0.1);
  const slice = sorted.slice(trim, n - trim);
  return slice.reduce((a, b) => a + b, 0) / slice.length;
}

export function computeBootstrapCi(
  values: readonly number[],
  opts?: {
    statistic?: BootstrapStatistic;
    resamples?: number;
    confLevel?: number;
    seed?: number;
  },
): BootstrapCiResult | { error: string } {
  const clean = values.filter((v) => typeof v === "number" && Number.isFinite(v));
  const statistic = opts?.statistic ?? "mean";
  const resamples = opts?.resamples ?? 2000;
  const confLevel = opts?.confLevel ?? 0.95;
  const seed = opts?.seed ?? 42;

  if (clean.length < 3) {
    return { error: "At least 3 finite values are required for bootstrap CI." };
  }
  if (statistic === "geometric-mean" && clean.some((v) => v <= 0)) {
    return { error: "All values must be strictly positive (> 0) for geometric-mean bootstrap." };
  }
  if (!Number.isInteger(resamples) || resamples < 100 || resamples > 20000) {
    return { error: "Resamples must be an integer between 100 and 20000." };
  }
  if (!Number.isFinite(confLevel) || confLevel <= 0.5 || confLevel >= 0.999) {
    return { error: "Confidence level must lie in (0.5, 0.999)." };
  }

  const rng = mulberry32(seed);
  const n = clean.length;
  const observed = evalStat(clean, statistic);
  const boot = new Array<number>(resamples);
  const sample = new Array<number>(n);

  for (let b = 0; b < resamples; b++) {
    for (let i = 0; i < n; i++) {
      sample[i] = clean[Math.floor(rng() * n)]!;
    }
    boot[b] = evalStat(sample, statistic);
  }

  const bootMean = boot.reduce((a, b) => a + b, 0) / resamples;
  const bootSe = Math.sqrt(
    boot.reduce((acc, v) => acc + (v - bootMean) ** 2, 0) / (resamples - 1),
  );
  boot.sort((a, b) => a - b);
  const alpha = 1 - confLevel;
  const ciLow = quantileSorted(boot, alpha / 2);
  const ciHigh = quantileSorted(boot, 1 - alpha / 2);

  return {
    statistic,
    n,
    observed,
    bootMean,
    bootSe,
    ciLow,
    ciHigh,
    confLevel,
    resamples,
    seed,
  };
}

export function runTwoGroupPermutationTest(
  groupA: readonly number[],
  groupB: readonly number[],
  opts?: {
    statistic?: "mean-diff" | "median-diff";
    permutations?: number;
    seed?: number;
  },
): PermutationTestResult | { error: string } {
  const a = groupA.filter((v) => typeof v === "number" && Number.isFinite(v));
  const b = groupB.filter((v) => typeof v === "number" && Number.isFinite(v));
  const statistic = opts?.statistic ?? "mean-diff";
  const permutations = opts?.permutations ?? 2000;
  const seed = opts?.seed ?? 42;

  if (a.length < 2 || b.length < 2) {
    return { error: "Both groups require at least 2 finite values for permutation testing." };
  }
  if (!Number.isInteger(permutations) || permutations < 100 || permutations > 20000) {
    return { error: "Permutations must be an integer between 100 and 20000." };
  }

  const statMode: BootstrapStatistic = statistic === "median-diff" ? "median" : "mean";
  const observedDiff = evalStat(a, statMode) - evalStat(b, statMode);
  const absObs = Math.abs(observedDiff);

  const pooled = [...a, ...b];
  const nTotal = pooled.length;
  const nA = a.length;
  const rng = mulberry32(seed);
  let extremeCount = 0;

  for (let p = 0; p < permutations; p++) {
    // Fisher-Yates shuffle in place
    for (let i = nTotal - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = pooled[i]!;
      pooled[i] = pooled[j]!;
      pooled[j] = tmp;
    }
    const diff =
      evalStat(pooled.slice(0, nA), statMode) - evalStat(pooled.slice(nA), statMode);
    if (Math.abs(diff) >= absObs - 1e-12) extremeCount++;
  }

  // Phipson & Smyth (2010) valid permutation p-value (never 0)
  const pValue = (1 + extremeCount) / (permutations + 1);

  return {
    statistic,
    nA,
    nB: b.length,
    observedDiff,
    pValue,
    permutations,
    seed,
  };
}
