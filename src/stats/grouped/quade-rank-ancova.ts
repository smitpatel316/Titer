// Quade rank ANCOVA: rank outcome and covariate, regress ranked outcome
// on ranked covariate, one-way ANOVA F on residuals by group
// (Roadmap S2-220).
import type { TableData } from "../../store/types";
import { centralFCdf } from "../distributions";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseQuadeRowsText(raw: string): Result<{ groups: string[]; x: number[]; y: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const groups: string[] = [];
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const toks = lines[i].split(/[,;\t]+/).map((s) => s.trim()).filter(Boolean);
    if (toks.length === 3 && i === 0 && [toks[1], toks[2]].every((t) => !Number.isFinite(Number(t)) && !/^(nan|inf(inity)?)$/i.test(t))) continue; // header (both numeric cells non-numeric)
    if (toks.length !== 3) return { ok: false, error: `Row ${i + 1} needs 3 columns (group, covariate x, outcome y).` };
    if ([toks[1], toks[2]].some((t) => /^(nan|inf(inity)?)$/i.test(t) || !Number.isFinite(Number(t)))) {
      return { ok: false, error: `Row ${i + 1} contains an invalid numeric value.` };
    }
    groups.push(toks[0]);
    x.push(Number(toks[1]));
    y.push(Number(toks[2]));
  }
  if (groups.length < 8) return { ok: false, error: "Provide at least 8 rows (group, x, y)." };
  if (new Set(groups).size < 2) return { ok: false, error: "Provide at least 2 groups." };
  return { ok: true, groups, x, y };
}

function ranksOf(values: number[]): number[] {
  const order = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(values.length);
  let i = 0;
  while (i < order.length) {
    let j = i;
    while (j + 1 < order.length && order[j + 1].v === order[i].v) j++;
    const avg = (i + 1 + (j + 1)) / 2;
    for (let m = i; m <= j; m++) ranks[order[m].i] = avg;
    i = j + 1;
  }
  return ranks;
}

export interface QuadeResult {
  n: number;
  groups: number;
  fStatistic: number;
  df1: number;
  df2: number;
  pValue: number;
  rankSlope: number;
  tableData: TableData;
}

export function computeQuadeRankAncova(input: { groups: string[]; x: number[]; y: number[] }): Result<QuadeResult> {
  const { groups, x, y } = input ?? ({} as { groups: string[]; x: number[]; y: number[] });
  if (!Array.isArray(groups) || !Array.isArray(x) || !Array.isArray(y)
      || groups.length !== x.length || x.length !== y.length || groups.length < 8) {
    return { ok: false, error: "Provide at least 8 aligned group, x and y values." };
  }
  if (groups.length > 50000) return { ok: false, error: "Provide at most 50000 rows." };
  if ([...x, ...y].some((v) => !Number.isFinite(v))) return { ok: false, error: "x and y must be finite." };
  const labels = [...new Set(groups)];
  const k = labels.length;
  const n = groups.length;
  if (k < 2 || n - k < 2) return { ok: false, error: "Need at least 2 groups with residual degrees of freedom." };
  const counts = new Map<string, number>();
  for (const g of groups) counts.set(g, (counts.get(g) ?? 0) + 1);
  if (labels.some((g) => (counts.get(g) ?? 0) < 2)) {
    return { ok: false, error: "Every group needs at least 2 observations." };
  }
  const rx = ranksOf(x);
  const ry = ranksOf(y);
  const meanRx = rx.reduce((s, v) => s + v, 0) / n;
  const meanRy = ry.reduce((s, v) => s + v, 0) / n;
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < n; i++) {
    sxy += (rx[i] - meanRx) * (ry[i] - meanRy);
    sxx += (rx[i] - meanRx) ** 2;
  }
  if (!(sxx > 0)) return { ok: false, error: "Covariate ranks are constant; Quade adjustment is undefined." };
  const rankSlope = sxy / sxx;
  const residuals = ry.map((v, i) => v - meanRy - rankSlope * (rx[i] - meanRx));

  const grandMean = residuals.reduce((s, v) => s + v, 0) / n;
  let ssBetween = 0;
  let ssWithin = 0;
  const byGroup = new Map<string, number[]>();
  residuals.forEach((v, i) => {
    const arr = byGroup.get(groups[i]);
    if (arr) arr.push(v); else byGroup.set(groups[i], [v]);
  });
  for (const label of labels) {
    const vals = byGroup.get(label) ?? [];
    const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
    ssBetween += vals.length * (mean - grandMean) ** 2;
    ssWithin += vals.reduce((s, v) => s + (v - mean) ** 2, 0);
  }
  const df1 = k - 1;
  const df2 = n - k;
  // Perfect separation (SSW = 0, SSB > 0) is the strongest possible
  // evidence, not an error: F is infinite and p tends to 0. Only the
  // all-residuals-identical case (SSB = SSW = 0) is undefined.
  if (!(ssWithin > 0) && !(ssBetween > 0)) return { ok: false, error: "Residual variance is zero; Quade test is undefined." };
  const fStatistic = ssWithin > 0 ? (ssBetween / df1) / (ssWithin / df2) : Infinity;
  const pValue = ssWithin > 0 ? 1 - centralFCdf(fStatistic, df1, df2) : 0;

  const tableData: TableData = {
    columns: ["Quade rank ANCOVA", "Value"],
    rows: [
      ["Observations / groups", `${n} / ${k}`],
      ["Rank-on-rank slope", rankSlope.toFixed(4)],
      ["F statistic", fStatistic.toFixed(3)],
      ["df", `${df1}, ${df2}`],
      ["P value", pValue.toExponential(3)],
    ],
  };
  return { ok: true, n, groups: k, fStatistic, df1, df2, pValue, rankSlope, tableData };
}
