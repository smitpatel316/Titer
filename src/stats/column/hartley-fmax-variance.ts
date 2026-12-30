// Hartley's F_max variance-ratio homogeneity test (Roadmap S2-309).
import type { TableData } from "../../store/types";
import { centralFCdf } from "../distributions";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseHartleyGroupsText(raw: string): Result<{ groups: number[][] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 2) {
    return { ok: false, error: "Enter at least 2 groups (one line per group)." };
  }
  const groups: number[][] = [];
  for (let g = 0; g < lines.length; g++) {
    const tokens = lines[g].split(/[\s,;]+/).filter(Boolean);
    if (tokens.length < 3) {
      return { ok: false, error: `Group ${g + 1}: enter at least 3 finite numbers.` };
    }
    const vals: number[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const n = Number(tokens[i]);
      if (!Number.isFinite(n)) {
        return { ok: false, error: `Group ${g + 1}: invalid number "${tokens[i]}".` };
      }
      vals.push(n);
    }
    groups.push(vals);
  }
  return finiteOk({ ok: true, groups });
}

export interface HartleyFmaxResult {
  k: number;
  maxVar: number;
  minVar: number;
  fMax: number;
  dfMax: number;
  dfMin: number;
  pValueUpper: number;
  tableData: TableData;
}

export function computeHartleyFmaxVariance(input: {
  groups: number[][];
}): Result<HartleyFmaxResult> {
  const groups = input?.groups;
  if (!Array.isArray(groups) || groups.length < 2) {
    return { ok: false, error: "Provide at least 2 groups of observations." };
  }
  const vars: number[] = [];
  const dfs: number[] = [];
  for (let g = 0; g < groups.length; g++) {
    const arr = groups[g];
    if (!Array.isArray(arr) || arr.length < 3 || arr.some((v) => !Number.isFinite(v))) {
      return { ok: false, error: `Group ${g + 1} must contain at least 3 finite observations.` };
    }
    const m = arr.reduce((s, v) => s + v, 0) / arr.length;
    const v = arr.reduce((s, x) => s + (x - m) * (x - m), 0) / (arr.length - 1);
    vars.push(v);
    dfs.push(arr.length - 1);
  }
  let maxIdx = 0;
  let minIdx = 0;
  for (let i = 1; i < vars.length; i++) {
    if (vars[i] > vars[maxIdx]) maxIdx = i;
    if (vars[i] < vars[minIdx]) minIdx = i;
  }
  const maxVar = vars[maxIdx];
  const minVar = vars[minIdx];
  // Exact-zero only: F_max is scale-invariant, an absolute 1e-18 pivot
  // falsely rejects small-unit data (variances ~1e-20).
  if (!(minVar > 0)) {
    return { ok: false, error: "Minimum group variance is zero; Hartley F_max is undefined." };
  }
  const k = groups.length;
  const fMax = maxVar / minVar;
  const dfMax = dfs[maxIdx];
  const dfMin = dfs[minIdx];
  const nPairs = (k * (k - 1)) / 2;
  // Bonferroni bound over every pair, both tails with that pair's dfs.
  // The old 2*(1-F(fMax; dfMax, dfMin)) is not an upper bound when dfs
  // differ (at fMax=1 it reports p<1 for identical variances) and made
  // p depend on which tied extreme group came first.
  let pSum = 0;
  for (let a = 0; a < k; a++) {
    for (let b = a + 1; b < k; b++) {
      pSum += (1 - centralFCdf(fMax, dfs[a], dfs[b])) +
        (1 - centralFCdf(fMax, dfs[b], dfs[a]));
    }
  }
  const pValueUpper = Math.min(1, Math.max(0, pSum));
  const balanced = dfs.every((d) => d === dfs[0]);
  const fmt = (v: number) => String(Number(v.toPrecision(4)));

  const tableData: TableData = {
    columns: ["Hartley F_max Metric", "Value", "Note"],
    rows: [
      ["Groups (k) / Pairs", `${k} / ${nPairs}`, balanced ? `df = (${dfMax}, ${dfMin})` : "Unequal n: pairwise-F bound"],
      ["Max / Min Variance", `${fmt(maxVar)} / ${fmt(minVar)}`, `G${maxIdx + 1} vs G${minIdx + 1}`],
      ["F_max Statistic", fMax.toFixed(3), "max(s²) / min(s²)"],
      ["Bonferroni p (upper bound)", pValueUpper < 1e-6 ? "< 0.000001" : pValueUpper.toFixed(6), pValueUpper < 0.05 ? "Heteroscedastic" : "Homogeneous"],
    ],
  };

  return finiteOk({ ok: true, k, maxVar, minVar, fMax, dfMax, dfMin, pValueUpper, tableData });
}
