// Calinski-Harabasz Variance Ratio Criterion (CH) for k >= 2 clusters (Roadmap S2-511).
// Reference: Calinski & Harabasz (1974), Commun Stat 3(1):1-27.
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));

export interface CalinskiHarabaszInput {
  groups: number[][];
}

export interface CalinskiHarabaszResult {
  k: number;
  totalN: number;
  grandMean: number;
  ssBetween: number | null;
  ssWithin: number | null;
  chIndex: number;
  etaSquared: number;
  band: string;
  tableData: TableData;
}

export type CalinskiHarabaszOutput =
  | ({ ok: true } & CalinskiHarabaszResult)
  | { ok: false; error: string };

export function parseCalinskiGroupsText(text: string): { ok: true; groups: number[][] } | { ok: false; error: string } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2 || lines.length > 200) return { ok: false, error: "Provide 2-200 cluster rows (one cluster of numbers per line, at most 2000 total points)." };
  const groups: number[][] = [];
  for (let i = 0; i < lines.length; i++) {
    const tokens = lines[i].split(/[\s,;\t]+/).filter(Boolean);
    if (tokens.length < 1) return { ok: false, error: `Cluster row ${i + 1} is empty.` };
    const vals: number[] = [];
    for (const tok of tokens) {
      const v = strictNum(tok);
      if (!Number.isFinite(v)) return { ok: false, error: `Cluster row ${i + 1} has non-finite value '${tok}'.` };
      vals.push(v);
    }
    groups.push(vals);
  }
  return { ok: true, groups };
}

export function computeCalinskiHarabasz(input: CalinskiHarabaszInput): CalinskiHarabaszOutput {
  const { groups } = input;
  if (!Array.isArray(groups) || groups.length < 2 || groups.length > 200) {
    return { ok: false, error: "groups must contain 2-200 clusters (at most 2000 total points)." };
  }
  const k = groups.length;
  let totalN = 0;
  let firstVal: number | null = null;
  for (let g = 0; g < k; g++) {
    const arr = groups[g];
    if (!Array.isArray(arr) || arr.length < 1) {
      return { ok: false, error: `Cluster ${g + 1} must have at least 1 finite observation.` };
    }
    for (let i = 0; i < arr.length; i++) {
      if (!Number.isFinite(arr[i])) return { ok: false, error: "All cluster values must be finite numbers." };
      if (firstVal === null) firstVal = arr[i];
      totalN++;
    }
  }
  if (totalN > 2000) return { ok: false, error: "At most 2000 total points supported." };
  if (totalN <= k) {
    return { ok: false, error: "Total observations N must exceed the number of clusters k (N > k)." };
  }
  const anchor = firstVal as number;

  // Shift-and-scale for overflow/cancellation safety. Sweep210: work on
  // halved coordinates so opposite-extreme values ([-1.7e308] vs
  // [1.7e308]) do not overflow v - anchor to Infinity.
  let maxShiftHalf = 0;
  for (let g = 0; g < k; g++) {
    for (let i = 0; i < groups[g].length; i++) {
      const d = Math.abs(groups[g][i] / 2 - anchor / 2);
      if (d > maxShiftHalf) maxShiftHalf = d;
    }
  }
  if (maxShiftHalf === 0) {
    return { ok: false, error: "All observations are identical (within-cluster scatter SSW = 0)." };
  }
  const scaledVal = (v: number) => (v / 2 - anchor / 2) / maxShiftHalf;

  let sumAllS = 0;
  const meanS = new Array<number>(k).fill(0);
  for (let g = 0; g < k; g++) {
    let gs = 0;
    for (let i = 0; i < groups[g].length; i++) {
      const s = scaledVal(groups[g][i]);
      gs += s;
      sumAllS += s;
    }
    meanS[g] = gs / groups[g].length;
  }
  const grandMeanS = sumAllS / totalN;
  const grandMean = 2 * (anchor / 2 + grandMeanS * maxShiftHalf);

  let ssbS = 0;
  let sswS = 0;
  for (let g = 0; g < k; g++) {
    const db = meanS[g] - grandMeanS;
    ssbS += groups[g].length * db * db;
    for (let i = 0; i < groups[g].length; i++) {
      const dw = scaledVal(groups[g][i]) - meanS[g];
      sswS += dw * dw;
    }
  }
  if (sswS <= 0) {
    return { ok: false, error: "Within-cluster sum of squares (SSW) is 0; CH index is undefined when clusters have zero internal variance." };
  }

  const chIndex = (ssbS / (k - 1)) / (sswS / (totalN - k));
  const etaSquared = ssbS / (ssbS + sswS);
  // Sweep210: raw SSB/SSW are null when they exceed the finite range;
  // never present the scaled values as if they were raw sums of squares.
  const ssBetweenRaw = ssbS * maxShiftHalf * maxShiftHalf * 4;
  const ssWithinRaw = sswS * maxShiftHalf * maxShiftHalf * 4;
  const ssBetween = Number.isFinite(ssBetweenRaw) ? ssBetweenRaw : null;
  const ssWithin = Number.isFinite(ssWithinRaw) ? ssWithinRaw : null;

  const band = chIndex >= 50
    ? "Very sharp cluster separation (CH >= 50)"
    : chIndex >= 10
      ? "Clear cluster separation (10 <= CH < 50)"
      : "Weak or overlapping clusters (CH < 10)";

  return finiteOk({
    ok: true,
    k,
    totalN,
    grandMean,
    ssBetween,
    ssWithin,
    chIndex,
    etaSquared,
    band,
    tableData: {
      columns: ["Calinski-Harabasz Metric", "Value", "Notes"],
      rows: [
        ["Clusters (k) / Observations (N)", `${String(k)} / ${String(totalN)}`, `df1 = ${String(k - 1)}, df2 = ${String(totalN - k)}`],
        ["Calinski-Harabasz index (CH)", chIndex.toFixed(4), band],
        ["Between-cluster SS (SSB)", ssBetween === null ? "undefined (overflow)" : ssBetween.toPrecision(6), "Higher SSB indicates wider centroid spacing"],
        ["Within-cluster SS (SSW)", ssWithin === null ? "undefined (overflow)" : ssWithin.toPrecision(6), "Lower SSW indicates tighter clusters"],
        ["Explained variance (eta^2)", etaSquared.toFixed(6), "SSB / (SSB + SSW)"],
      ],
    },
  });
}
