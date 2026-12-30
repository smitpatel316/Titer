// Two-sample Terry–Hoeffding normal scores location test (Roadmap S2-335).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

function erfcApprox(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const r = t * Math.exp(
    -z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 +
    t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 +
    t * (-0.82215223 + t * 0.17087277)))))))),
  );
  return x >= 0 ? r : 2 - r;
}

// Peter J. Acklam rational approximation for standard normal quantile.
function normInv(p: number): number {
  const a1 = -39.69683028665376, a2 = 220.9460984245205, a3 = -275.9285104469687;
  const a4 = 138.3577518672690, a5 = -30.66479806614716, a6 = 2.506628277459239;
  const b1 = -54.47609879822406, b2 = 161.5858368580409, b3 = -155.6989798598866;
  const b4 = 66.80131188771972, b5 = -13.28068155288572;
  const c1 = -0.007784894002430293, c2 = -0.3223964580411365, c3 = -2.400758277161838;
  const c4 = -2.549732539343734, c5 = 4.374664141464968, c6 = 2.938163982698783;
  const d1 = 0.007784695709041462, d2 = 0.3224671290700398, d3 = 2.445134137142996;
  const d4 = 3.754408661907416;
  const pLow = 0.02425;
  const pHigh = 1 - pLow;
  if (p < pLow) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) /
      ((((d1 * q + d2) * q + d3) * q + d4) * q + 1);
  }
  if (p <= pHigh) {
    const q = p - 0.5;
    const r = q * q;
    return (((((a1 * r + a2) * r + a3) * r + a4) * r + a5) * r + a6) * q /
      (((((b1 * r + b2) * r + b3) * r + b4) * r + b5) * r + 1);
  }
  const q = Math.sqrt(-2 * Math.log(1 - p));
  return -(((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) /
    ((((d1 * q + d2) * q + d3) * q + d4) * q + 1);
}

function median(arr: number[]): number {
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[m] : 0.5 * (s[m - 1] + s[m]);
}

function parseGroup(raw: string, label: string): Result<{ values: number[] }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length < 3) {
    return { ok: false, error: `${label}: enter at least 3 finite observations.` };
  }
  const values: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const n = Number(tokens[i]);
    if (!Number.isFinite(n)) {
      return { ok: false, error: `${label}: invalid number "${tokens[i]}" at position ${i + 1}.` };
    }
    values.push(n);
  }
  return { ok: true, values };
}

export function parseTwoSampleNormalScoresText(
  raw: string,
): Result<{ groupA: number[]; groupB: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) {
    return { ok: false, error: "Enter exactly 2 lines: Group A on line 1, Group B on line 2." };
  }
  const a = parseGroup(lines[0], "Group A");
  if (!a.ok) return a;
  const b = parseGroup(lines[1], "Group B");
  if (!b.ok) return b;
  return { ok: true, groupA: a.values, groupB: b.values };
}

export interface TerryHoeffdingResult {
  nA: number;
  nB: number;
  scoreSumA: number;
  zStat: number;
  pValue: number;
  medianShift: number;
  tableData: TableData;
}

export function computeTerryHoeffdingScores(input: {
  groupA: number[];
  groupB: number[];
}): Result<TerryHoeffdingResult> {
  const groupA = input?.groupA;
  const groupB = input?.groupB;
  if (
    !Array.isArray(groupA) || !Array.isArray(groupB) ||
    groupA.length < 3 || groupB.length < 3 ||
    groupA.some((v) => !Number.isFinite(v)) ||
    groupB.some((v) => !Number.isFinite(v))
  ) {
    return { ok: false, error: "Provide at least 3 finite observations in each group." };
  }
  const nA = groupA.length;
  const nB = groupB.length;
  const N = nA + nB;
  const pooled = [
    ...groupA.map((v) => ({ v, grp: 0 })),
    ...groupB.map((v) => ({ v, grp: 1 })),
  ].sort((a, b) => a.v - b.v);

  // Assign average Blom normal score for ties (expected normal order stat approx).
  const scores = new Array<number>(N);
  let i = 0;
  while (i < N) {
    let j = i;
    while (j + 1 < N && pooled[j + 1].v === pooled[i].v) j++;
    let s = 0;
    for (let k = i; k <= j; k++) {
      const rank = k + 1;
      s += normInv((rank - 0.375) / (N + 0.25));
    }
    const avg = s / (j - i + 1);
    for (let k = i; k <= j; k++) scores[k] = avg;
    i = j + 1;
  }

  let meanS = 0;
  for (let k = 0; k < N; k++) meanS += scores[k];
  meanS /= N;
  let sumSq = 0;
  let scoreSumA = 0;
  for (let k = 0; k < N; k++) {
    const c = scores[k] - meanS;
    sumSq += c * c;
    if (pooled[k].grp === 0) scoreSumA += c;
  }
  if (!Number.isFinite(sumSq) || sumSq <= 0) {
    return { ok: false, error: "All observations are tied; normal scores variance is zero." };
  }
  const variance = (nA * nB / (N * (N - 1))) * sumSq;
  const zStat = scoreSumA / Math.sqrt(variance);
  const pValue = Math.min(1, Math.max(0, erfcApprox(Math.abs(zStat) / Math.SQRT2)));
  const medianShift = median(groupA) - median(groupB);

  const tableData: TableData = {
    columns: ["Terry-Hoeffding Metric", "Value", "Notes"],
    rows: [
      ["Sample Sizes (nA / nB)", `${nA} / ${nB}`, `Total N=${N}`],
      ["Normal Score Sum (Group A)", scoreSumA.toFixed(4), "Blom order-stat scores"],
      ["z Statistic / p-value", `${zStat.toFixed(3)} / ${pValue.toExponential(3)}`, "Two-sided permutation approx"],
      ["Median Shift (A - B)", medianShift.toFixed(4), pValue < 0.05 ? "Reject H0 (alpha=0.05)" : "Fail to reject H0"],
    ],
  };
  return finiteOk({ ok: true, nA, nB, scoreSumA, zStat, pValue, medianShift, tableData });
}
