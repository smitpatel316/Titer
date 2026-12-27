// Exact & Monte Carlo Permutation Test Suite (Roadmap S2-78).
import type { TableData } from "../../store/types";

export type PermutationMode = "two-sample" | "paired";
export type PermutationStat = "mean" | "median";

export interface PermutationTestSuccess {
  ok: true;
  mode: PermutationMode;
  statistic: PermutationStat;
  nA: number;
  nB: number;
  observedDiff: number;
  method: "exact" | "monte-carlo";
  iterations: number;
  pValue: number;
  mcSe: number;
  nullQ025: number;
  nullQ975: number;
  significant: boolean;
  tableData: TableData;
}

export interface PermutationTestError {
  ok: false;
  error: string;
}

export type PermutationTestResult = PermutationTestSuccess | PermutationTestError;

function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function parseStrictNumberList(
  text: string,
): { ok: true; values: number[] } | { ok: false; error: string } {
  const tokens = text
    .split(/[\r\n,;\t\s]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
  if (tokens.length === 0) {
    return { ok: false, error: "Enter at least one valid number." };
  }
  const values: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const v = parseStrictFinite(tokens[i]);
    if (v === null) {
      return { ok: false, error: `Invalid numeric value "${tokens[i]}" at position ${i + 1}.` };
    }
    values.push(v);
  }
  return { ok: true, values };
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function meanOf(vals: number[]): number {
  let sum = 0;
  for (let i = 0; i < vals.length; i++) sum += vals[i];
  return sum / vals.length;
}

function medianOf(vals: number[]): number {
  const s = [...vals].sort((a, b) => a - b);
  const m = s.length;
  return m % 2 === 1 ? s[(m - 1) / 2] : 0.5 * (s[m / 2 - 1] + s[m / 2]);
}

function statOf(vals: number[], statistic: PermutationStat): number {
  return statistic === "mean" ? meanOf(vals) : medianOf(vals);
}

function quantileSorted(sorted: number[], q: number): number {
  if (sorted.length === 0) return NaN;
  if (sorted.length === 1) return sorted[0];
  const pos = q * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(sorted.length - 1, lo + 1);
  const frac = pos - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

function binomialCapped(n: number, k: number, cap: number): number {
  const kk = Math.min(k, n - k);
  let res = 1;
  for (let i = 1; i <= kk; i++) {
    res = (res * (n - kk + i)) / i;
    if (res >= cap) return cap;
  }
  return Math.round(res);
}

const EXACT_COMBO_LIMIT = 10_000;
const EXACT_PAIRED_LIMIT = 13;

export function analyzePermutationTest(input: {
  mode: PermutationMode;
  statistic?: PermutationStat;
  groupA: number[];
  groupB: number[];
  nPerm?: number;
  seed?: number;
  alpha?: number;
}): PermutationTestResult {
  const {
    mode,
    statistic = "mean",
    groupA,
    groupB,
    nPerm = 5000,
    seed = 42,
    alpha = 0.05,
  } = input;

  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Alpha must be strictly between 0 and 1." };
  }
  if (!Number.isInteger(nPerm) || nPerm < 100 || nPerm > 50_000) {
    return { ok: false, error: "Permutations must be an integer between 100 and 50,000." };
  }
  if (!Number.isInteger(seed)) {
    return { ok: false, error: "Seed must be an integer." };
  }
  if (!Array.isArray(groupA) || !Array.isArray(groupB)) {
    return { ok: false, error: "Both sample arrays are required." };
  }
  if (groupA.some((v) => !Number.isFinite(v)) || groupB.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All sample values must be finite numbers." };
  }

  const nA = groupA.length;
  const nB = groupB.length;
  let observedDiff = 0;
  let method: "exact" | "monte-carlo" = "exact";
  let iterations = 0;
  let extremeCount = 0;
  const nullDiffs: number[] = [];

  if (mode === "two-sample") {
    if (nA < 2 || nB < 2) {
      return { ok: false, error: "Two-sample permutation test requires at least 2 observations per group." };
    }
    observedDiff = statOf(groupA, statistic) - statOf(groupB, statistic);
    const absObs = Math.abs(observedDiff);
    // Relative tolerance: an absolute 1e-12 swamps every difference when
    // the data themselves are ~1e-13 (all permutations counted extreme).
    const tol =
      1e-12 *
      Math.max(absObs, ...groupA.map((v) => Math.abs(v)), ...groupB.map((v) => Math.abs(v)));
    const pooled = [...groupA, ...groupB];
    const nTotal = pooled.length;
    const totalSum = pooled.reduce((acc, v) => acc + v, 0);
    const totalCombos = binomialCapped(nTotal, nA, EXACT_COMBO_LIMIT + 1);

    if (totalCombos <= EXACT_COMBO_LIMIT) {
      method = "exact";
      iterations = totalCombos;
      const chosen = Array.from({ length: nA }, (_, i) => i);
      const inA = new Uint8Array(nTotal);
      const bufA = new Array<number>(nA);
      const bufB = new Array<number>(nB);

      while (true) {
        let sim = 0;
        if (statistic === "mean") {
          let sumA = 0;
          for (let i = 0; i < nA; i++) sumA += pooled[chosen[i]];
          sim = sumA / nA - (totalSum - sumA) / nB;
        } else {
          inA.fill(0);
          for (let i = 0; i < nA; i++) {
            inA[chosen[i]] = 1;
            bufA[i] = pooled[chosen[i]];
          }
          let bi = 0;
          for (let i = 0; i < nTotal; i++) {
            if (inA[i] === 0) bufB[bi++] = pooled[i];
          }
          sim = medianOf(bufA) - medianOf(bufB);
        }
        nullDiffs.push(sim);
        if (Math.abs(sim) >= absObs - tol) extremeCount++;

        let pos = nA - 1;
        while (pos >= 0 && chosen[pos] === pos + nTotal - nA) pos--;
        if (pos < 0) break;
        chosen[pos]++;
        for (let j = pos + 1; j < nA; j++) chosen[j] = chosen[j - 1] + 1;
      }
    } else {
      method = "monte-carlo";
      iterations = nPerm;
      const rng = mulberry32(seed);
      const shuffled = [...pooled];
      const bufA = new Array<number>(nA);
      const bufB = new Array<number>(nB);

      for (let b = 0; b < nPerm; b++) {
        for (let i = nTotal - 1; i > 0; i--) {
          const j = Math.floor(rng() * (i + 1));
          const tmp = shuffled[i];
          shuffled[i] = shuffled[j];
          shuffled[j] = tmp;
        }
        let sim = 0;
        if (statistic === "mean") {
          let sumA = 0;
          for (let i = 0; i < nA; i++) sumA += shuffled[i];
          sim = sumA / nA - (totalSum - sumA) / nB;
        } else {
          for (let i = 0; i < nA; i++) bufA[i] = shuffled[i];
          for (let i = 0; i < nB; i++) bufB[i] = shuffled[nA + i];
          sim = medianOf(bufA) - medianOf(bufB);
        }
        nullDiffs.push(sim);
        if (Math.abs(sim) >= absObs - tol) extremeCount++;
      }
    }
  } else {
    if (nA !== nB || nA < 3) {
      return { ok: false, error: "Paired permutation test requires equal sample sizes with at least 3 pairs." };
    }
    const diffs = groupA.map((v, i) => v - groupB[i]);
    observedDiff = statOf(diffs, statistic);
    const absObs = Math.abs(observedDiff);
    const tol = 1e-12 * Math.max(absObs, ...diffs.map((v) => Math.abs(v)));

    if (nA <= EXACT_PAIRED_LIMIT) {
      method = "exact";
      iterations = 1 << nA;
      const signed = new Array<number>(nA);
      for (let mask = 0; mask < iterations; mask++) {
        let sim = 0;
        if (statistic === "mean") {
          let sum = 0;
          for (let i = 0; i < nA; i++) {
            sum += (mask & (1 << i)) !== 0 ? -diffs[i] : diffs[i];
          }
          sim = sum / nA;
        } else {
          for (let i = 0; i < nA; i++) {
            signed[i] = (mask & (1 << i)) !== 0 ? -diffs[i] : diffs[i];
          }
          sim = medianOf(signed);
        }
        nullDiffs.push(sim);
        if (Math.abs(sim) >= absObs - tol) extremeCount++;
      }
    } else {
      method = "monte-carlo";
      iterations = nPerm;
      const rng = mulberry32(seed);
      const signed = new Array<number>(nA);
      for (let b = 0; b < nPerm; b++) {
        let sim = 0;
        if (statistic === "mean") {
          let sum = 0;
          for (let i = 0; i < nA; i++) {
            sum += rng() < 0.5 ? -diffs[i] : diffs[i];
          }
          sim = sum / nA;
        } else {
          for (let i = 0; i < nA; i++) {
            signed[i] = rng() < 0.5 ? -diffs[i] : diffs[i];
          }
          sim = medianOf(signed);
        }
        nullDiffs.push(sim);
        if (Math.abs(sim) >= absObs - tol) extremeCount++;
      }
    }
  }

  const pValue =
    method === "exact"
      ? extremeCount / iterations
      : (extremeCount + 1) / (iterations + 1);
  const mcSe =
    method === "exact"
      ? 0
      : Math.sqrt((pValue * (1 - pValue)) / iterations);

  nullDiffs.sort((a, b) => a - b);
  const nullQ025 = quantileSorted(nullDiffs, 0.025);
  const nullQ975 = quantileSorted(nullDiffs, 0.975);
  const significant = pValue < alpha;

  const fmtP = (p: number) => (p < 1e-4 && p > 0 ? p.toExponential(2) : p.toFixed(4));
  const tableData: TableData = {
    columns: ["Metric", "Value", "Notes"],
    rows: [
      ["Mode", mode === "two-sample" ? "Two-sample" : "Paired", `Statistic: ${statistic}`],
      ["Sample Sizes", `nA=${nA}, nB=${nB}`, mode === "paired" ? `${nA} pairs` : "Independent groups"],
      ["Observed Difference", observedDiff.toFixed(4), statistic === "mean" ? "Mean difference" : "Median difference"],
      ["Method", method === "exact" ? "Exact" : "Monte Carlo", `${iterations} ${method === "exact" ? "enumerations" : "shuffles"}`],
      ["Two-sided p-value", fmtP(pValue), method === "exact" ? "Exact tail probability" : "Phipson-Smyth (+1)/(B+1)"],
      ["Monte Carlo SE", mcSe.toFixed(5), method === "exact" ? "0 (exact)" : `seed=${seed}`],
      ["Null 95% Interval", `[${nullQ025.toFixed(4)}, ${nullQ975.toFixed(4)}]`, "2.5th to 97.5th null percentile"],
      ["Decision", significant ? `Significant (p < ${alpha})` : `Not significant (p >= ${alpha})`, `α = ${alpha}`],
    ],
  };

  return {
    ok: true,
    mode,
    statistic,
    nA,
    nB,
    observedDiff,
    method,
    iterations,
    pValue,
    mcSe,
    nullQ025,
    nullQ975,
    significant,
    tableData,
  };
}
