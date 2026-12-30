// Cochran's C test for outlier variance across k >= 2 groups (Roadmap S2-305).
import type { TableData } from "../../store/types";
import { centralFCdf } from "../distributions";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseCochranGroupsText(raw: string): Result<{ groups: number[][] }> {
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

export interface CochranCResult {
  k: number;
  maxGroupIndex: number;
  cStat: number;
  fStat: number | null;
  pValue: number;
  balanced: boolean;
  nHarmonic: number;
  tableData: TableData;
}

export function computeCochranCOutlierVar(input: {
  groups: number[][];
}): Result<CochranCResult> {
  const groups = input?.groups;
  if (!Array.isArray(groups) || groups.length < 2) {
    return { ok: false, error: "Provide at least 2 groups of numeric observations." };
  }
  const vars: number[] = [];
  const sizes: number[] = [];
  for (let g = 0; g < groups.length; g++) {
    const arr = groups[g];
    if (!Array.isArray(arr) || arr.length < 3 || arr.some((v) => !Number.isFinite(v))) {
      return { ok: false, error: `Group ${g + 1} must contain at least 3 finite observations.` };
    }
    const m = arr.reduce((s, v) => s + v, 0) / arr.length;
    const v = arr.reduce((s, x) => s + (x - m) * (x - m), 0) / (arr.length - 1);
    vars.push(v);
    sizes.push(arr.length);
  }
  const sumVar = vars.reduce((s, v) => s + v, 0);
  // Exact-zero only: C is scale-invariant, an absolute 1e-18 pivot
  // falsely rejects small-unit data (variances ~1e-20).
  if (!(sumVar > 0)) {
    return { ok: false, error: "All groups have zero variance; Cochran's C is undefined." };
  }
  let maxVar = vars[0];
  let maxGroupIndex = 0;
  for (let i = 1; i < vars.length; i++) {
    if (vars[i] > maxVar) {
      maxVar = vars[i];
      maxGroupIndex = i;
    }
  }
  const k = groups.length;
  const cStat = maxVar / sumVar;
  const balanced = sizes.every((sz) => sz === sizes[0]);
  const nHarmonic = k / sizes.reduce((s, sz) => s + 1 / sz, 0);
  const df1 = nHarmonic - 1;
  const df2 = (k - 1) * df1;

  let pValue = 0;
  // C = 1 (all variance in one group) is a valid extreme, not an error:
  // F is infinite there, so report fStat as null (table shows infinity)
  // instead of letting finiteOk reject the whole result.
  let fStat: number | null = null;
  if (cStat < 1 - 1e-15) {
    const f = ((k - 1) * cStat) / (1 - cStat);
    if (Number.isFinite(f)) {
      fStat = f;
      pValue = Math.min(1, Math.max(0, k * (1 - centralFCdf(f, df1, df2))));
    }
  }
  const nTiedMax = vars.filter((v) => v === maxVar).length;
  const fmt = (v: number) => String(Number(v.toPrecision(4)));

  const tableData: TableData = {
    columns: ["Cochran's C Variance Test", "Value", "Note"],
    rows: [
      ["Groups (k) / Harmonic n̄", `${k} / ${nHarmonic.toFixed(2)}`, balanced ? "Balanced" : "Unbalanced approx."],
      ["Largest Variance Group", `Group ${maxGroupIndex + 1} (s²=${fmt(maxVar)})`, `Σs² = ${fmt(sumVar)}${nTiedMax > 1 ? ` (${nTiedMax} groups tied at max)` : ""}`],
      ["Cochran C / F-transform", `${cStat.toFixed(4)} / ${fStat === null ? "∞" : fStat.toFixed(3)}`, `df = (${df1.toFixed(1)}, ${df2.toFixed(1)})`],
      ["Bonferroni p-value", pValue < 1e-6 ? "< 0.000001" : pValue.toFixed(6), pValue < 0.05 ? "Outlier variance (α=0.05)" : "Homogeneous"],
    ],
  };

  return finiteOk({ ok: true, k, maxGroupIndex, cStat, fStat, pValue, balanced, nHarmonic, tableData });
}
