// Conover squared-ranks k-sample nonparametric variance homogeneity test (Roadmap S2-286).
import type { TableData } from "../../store/types";
import { regularizedIncompleteGammaQ } from "../distributions";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseConoverGroupsText(raw: string): Result<{ groups: number[][] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 2) {
    return { ok: false, error: "Enter at least 2 groups (one line per group, >= 3 values each)." };
  }
  const groups: number[][] = [];
  for (let i = 0; i < lines.length; i++) {
    const tokens = lines[i].split(/[\s,;]+/).filter(Boolean);
    if (tokens.length < 3) {
      return { ok: false, error: `Group ${i + 1}: enter at least 3 finite numbers.` };
    }
    const vals: number[] = [];
    for (let j = 0; j < tokens.length; j++) {
      const n = Number(tokens[j]);
      if (!Number.isFinite(n)) {
        return { ok: false, error: `Group ${i + 1}: invalid number "${tokens[j]}".` };
      }
      vals.push(n);
    }
    groups.push(vals);
  }
  return finiteOk({ ok: true, groups });
}

export interface ConoverResult {
  kGroups: number;
  nTotal: number;
  statT: number;
  df: number;
  pValue: number;
  homogeneous: boolean;
  tableData: TableData;
}

export function computeConoverSquaredRanks(input: {
  groups: number[][];
}): Result<ConoverResult> {
  const groups = input?.groups;
  if (!Array.isArray(groups) || groups.length < 2) {
    return { ok: false, error: "Provide at least 2 groups of observations." };
  }
  const pooled: { u: number; g: number }[] = [];
  const sizes: number[] = [];
  for (let g = 0; g < groups.length; g++) {
    const arr = groups[g];
    if (!Array.isArray(arr) || arr.length < 3 || arr.some((v) => !Number.isFinite(v))) {
      return { ok: false, error: `Group ${g + 1}: require at least 3 finite numbers.` };
    }
    sizes.push(arr.length);
  }
  // Common scale for all groups (ranks of |deviations| are invariant
  // to it): unscaled group means overflow to Inf/NaN at 1e308 scale,
  // fabricating an arbitrary statistic from NaN deviations.
  const scale = groups.reduce((m, arr) => arr.reduce((mm, v) => Math.max(mm, Math.abs(v)), m), 0);
  for (let g = 0; g < groups.length; g++) {
    const arr = groups[g];
    const scaled = scale > 0 ? arr.map((v) => v / scale) : arr;
    const mean = scaled.reduce((s, v) => s + v, 0) / scaled.length;
    for (const v of scaled) {
      pooled.push({ u: Math.abs(v - mean), g });
    }
  }
  pooled.sort((a, b) => a.u - b.u);
  const N = pooled.length;
  const kGroups = groups.length;

  // Midranks of absolute deviations u_{ij}
  const r2 = new Array<number>(N);
  let i = 0;
  while (i < N) {
    let j = i;
    // Relative tie tolerance: the common-scale division breaks exact
    // ties in floating point (equal-spread groups must stay tied).
    while (j + 1 < N && pooled[j + 1].u - pooled[i].u <= 1e-12 * Math.max(1, pooled[i].u)) j++;
    const mid = (i + 1 + j + 1) / 2;
    const sq = mid * mid;
    for (let m = i; m <= j; m++) r2[m] = sq;
    i = j + 1;
  }

  const sGroup = new Array<number>(kGroups).fill(0);
  let sumR2 = 0;
  let sumR4 = 0;
  for (let m = 0; m < N; m++) {
    sGroup[pooled[m].g] += r2[m];
    sumR2 += r2[m];
    sumR4 += r2[m] * r2[m];
  }
  const sBar = sumR2 / N;
  const d2 = (sumR4 - N * sBar * sBar) / (N - 1);
  if (d2 <= 1e-15) {
    return { ok: false, error: "Squared-rank variance is zero (all absolute deviations identical)." };
  }
  let between = 0;
  for (let g = 0; g < kGroups; g++) {
    between += (sGroup[g] * sGroup[g]) / sizes[g];
  }
  const statT = Math.max(0, (between - N * sBar * sBar) / d2);
  const df = kGroups - 1;
  const pValue = regularizedIncompleteGammaQ(df / 2, statT / 2);
  const homogeneous = pValue >= 0.05;

  const tableData: TableData = {
    columns: ["Conover Squared-Ranks Metric", "Value", "Note"],
    rows: [
      ["Groups (k) / Total N", `${kGroups} / ${N}`, `df = ${df}`],
      ["Statistic T (χ²)", statT.toFixed(4), "Mean-centered |x − μ_i|"],
      ["Asymptotic p-value", pValue === 0 ? "<1e-300" : pValue < 0.00001 ? pValue.toExponential(2) : pValue.toFixed(5), homogeneous ? "Equal variances (α=0.05)" : "Unequal variances"],
    ],
  };

  return finiteOk({ ok: true, kGroups, nTotal: N, statT, df, pValue, homogeneous, tableData });
}
