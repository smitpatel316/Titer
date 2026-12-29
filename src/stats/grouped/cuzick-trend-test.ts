// Cuzick trend test: Wilcoxon-type rank test for trend across ordered
// groups with explicit group scores (Roadmap S2-221).
import type { TableData } from "../../store/types";
import { normalCdf } from "../distributions";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseCuzickText(raw: string): Result<{ groups: { score: number; values: number[] }[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 3) {
    return { ok: false, error: "Provide at least 3 ordered groups, one 'score: v1, v2, ...' row per group." };
  }
  const groups: { score: number; values: number[] }[] = [];
  for (const line of lines) {
    const colon = line.indexOf(":");
    if (colon < 0) return { ok: false, error: `Row "${line}" must start with a numeric group score and ':'.` };
    const scoreTok = line.slice(0, colon).trim();
    const score = Number(scoreTok);
    if (!scoreTok || !Number.isFinite(score)) return { ok: false, error: `Group score "${scoreTok}" is not a finite number.` };
    const toks = line.slice(colon + 1).split(/[,;\t\s]+/).filter(Boolean);
    if (toks.length < 2) return { ok: false, error: `Group ${scoreTok} needs at least 2 values.` };
    const values: number[] = [];
    for (const t of toks) {
      if (/^[+-]?(nan|inf(inity)?)$/i.test(t) || !Number.isFinite(Number(t))) {
        return { ok: false, error: `Group ${scoreTok} contains an invalid value "${t}".` };
      }
      values.push(Number(t));
    }
    groups.push({ score, values });
  }
  if (new Set(groups.map((g) => g.score)).size !== groups.length) {
    return { ok: false, error: "Group scores must be distinct." };
  }
  return { ok: true, groups };
}

export interface CuzickResult {
  groups: number;
  n: number;
  statistic: number;
  expected: number;
  z: number;
  pTwoSided: number;
  tableData: TableData;
}

export function computeCuzickTrend(input: { groups: { score: number; values: number[] }[] }): Result<CuzickResult> {
  const groups = input?.groups;
  if (!Array.isArray(groups) || groups.length < 3
      || groups.some((g) => !Number.isFinite(g?.score) || !Array.isArray(g?.values) || g.values.length < 2)) {
    return { ok: false, error: "Provide at least 3 groups, each with a finite score and at least 2 values." };
  }
  if (new Set(groups.map((g) => g.score)).size !== groups.length) {
    return { ok: false, error: "Group scores must be distinct." };
  }
  const total = groups.reduce((acc, g) => acc + g.values.length, 0);
  if (total > 50000) return { ok: false, error: "At most 50000 observations are supported." };
  const flat: { score: number; v: number }[] = [];
  for (const g of groups) for (const v of g.values) {
    if (!Number.isFinite(v)) return { ok: false, error: "All values must be finite." };
    flat.push({ score: g.score, v });
  }
  const n = flat.length;
  const order = flat.map((e, i) => ({ ...e, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(n);
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && order[j + 1].v === order[i].v) j++;
    const avg = (i + 1 + (j + 1)) / 2;
    for (let m = i; m <= j; m++) ranks[order[m].i] = avg;
    i = j + 1;
  }
  // Scale scores to unit range so T and its variance cannot overflow.
  const sMin = Math.min(...groups.map((g) => g.score));
  const sMax = Math.max(...groups.map((g) => g.score));
  // Halve first when the score range itself overflows (scores near
  // +/-1e308): the scaled scores are unchanged, the range is finite.
  const range = sMax - sMin;
  const scaled = Number.isFinite(range)
    ? flat.map((e) => (e.score - sMin) / range)
    : flat.map((e) => (e.score / 2 - sMin / 2) / (sMax / 2 - sMin / 2));
  const meanScore = scaled.reduce((a, b) => a + b, 0) / n;
  const meanRank = (n + 1) / 2;
  let statistic = 0;
  let ssScore = 0;
  let ssRank = 0;
  for (let k = 0; k < n; k++) {
    statistic += scaled[k] * ranks[k];
    ssScore += (scaled[k] - meanScore) ** 2;
    ssRank += (ranks[k] - meanRank) ** 2;
  }
  const expected = n * meanScore * meanRank;
  // Exact permutation variance of a linear rank statistic (tie-correct
  // through the observed rank sum of squares).
  const variance = (ssScore * ssRank) / (n - 1);
  if (!(variance > 0)) return { ok: false, error: "Rank variance is zero (all values tied)." };
  const z = (statistic - expected) / Math.sqrt(variance);
  const pTwoSided = Math.min(1, 2 * (1 - normalCdf(Math.abs(z))));
  if (![statistic, expected, z, pTwoSided].every(Number.isFinite)) {
    return { ok: false, error: "Result is not finite; check input magnitudes." };
  }
  const tableData: TableData = {
    columns: ["Cuzick trend test", "Value"],
    rows: [
      ["Groups (scores)", groups.map((g) => g.score).join(", ")],
      ["N", String(n)],
      ["Statistic T (scores scaled 0-1)", statistic.toFixed(4)],
      ["Expected T under no trend", expected.toFixed(4)],
      ["z", z.toFixed(3)],
      ["P value (two-sided)", pTwoSided.toExponential(3)],
    ],
  };
  return { ok: true, groups: groups.length, n, statistic, expected, z, pTwoSided, tableData };
}
