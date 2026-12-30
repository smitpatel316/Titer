// Buishand (1982) rescaled adjusted range change-point test (Roadmap S2-311).
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseBuishandSeriesText(raw: string): Result<{ values: number[] }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length < 10) {
    return { ok: false, error: "Enter at least 10 ordered numeric observations." };
  }
  const values: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const n = Number(tokens[i]);
    if (!Number.isFinite(n)) {
      return { ok: false, error: `Invalid number "${tokens[i]}" at position ${i + 1}.` };
    }
    values.push(n);
  }
  return finiteOk({ ok: true, values });
}

// Buishand (1982) Table 1 critical values for Q/sqrt(n) and R/sqrt(n)
function interpCrit(n: number, table: readonly [number, number][]): number {
  if (n <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    if (n <= table[i][0]) {
      const [n0, c0] = table[i - 1];
      const [n1, c1] = table[i];
      return c0 + ((n - n0) / (n1 - n0)) * (c1 - c0);
    }
  }
  return table[table.length - 1][1];
}

// Sweep195: Q95 column (the previous values were the Q90 column, fabricating p<0.05).
const Q_CRIT_05: readonly [number, number][] = [[10, 1.14], [20, 1.22], [30, 1.24], [40, 1.26], [50, 1.27], [100, 1.29], [1000, 1.36]];
const Q_CRIT_01: readonly [number, number][] = [[10, 1.29], [20, 1.42], [30, 1.46], [40, 1.5], [50, 1.52], [100, 1.55], [1000, 1.63]];
const R_CRIT_05: readonly [number, number][] = [[10, 1.28], [20, 1.43], [30, 1.5], [40, 1.53], [50, 1.55], [100, 1.62], [1000, 1.75]];
const R_CRIT_01: readonly [number, number][] = [[10, 1.38], [20, 1.6], [30, 1.7], [40, 1.74], [50, 1.78], [100, 1.86], [1000, 2.0]];

export interface BuishandResult {
  n: number;
  qStat: number;
  rStat: number;
  changeIndex: number; // 1-based end of first segment
  preMean: number;
  postMean: number;
  qCrit05: number;
  rCrit05: number;
  sigTier: string;
  tableData: TableData;
}

export function computeBuishandRangeChangepoint(input: {
  values: number[];
}): Result<BuishandResult> {
  const values = input?.values;
  if (!Array.isArray(values) || values.length < 10) {
    return { ok: false, error: "Provide at least 10 ordered finite observations." };
  }
  if (values.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All observations must be finite numbers." };
  }
  const n = values.length;
  // Sweep196 (CodeRabbit): Q/R are scale-invariant; normalize by max
  // |value| before squaring so tiny/huge scales keep full precision.
  const scale = values.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  if (scale === 0) {
    return { ok: false, error: "Series has zero variance; Buishand range statistic is undefined." };
  }
  const scaled = values.map((v) => v / scale);
  const mean = scaled.reduce((s, v) => s + v, 0) / n;
  const sPop = Math.sqrt(scaled.reduce((s, v) => s + (v - mean) * (v - mean), 0) / n);
  if (sPop === 0) { // scale-invariant: no absolute pivot
    return { ok: false, error: "Series has zero variance; Buishand range statistic is undefined." };
  }
  let cum = 0;
  let minS = 0;
  let maxS = 0;
  let maxAbs = -1;
  let changeIndex = 1;
  for (let i = 0; i < n; i++) {
    cum += scaled[i] - mean;
    if (cum < minS) minS = cum;
    if (cum > maxS) maxS = cum;
    if (i < n - 1 && Math.abs(cum) > maxAbs) {
      maxAbs = Math.abs(cum);
      changeIndex = i + 1;
    }
  }
  const denom = sPop * Math.sqrt(n);
  const qStat = maxAbs / denom;
  const rStat = (maxS - minS) / denom;
  const qCrit05 = interpCrit(n, Q_CRIT_05);
  const qCrit01 = interpCrit(n, Q_CRIT_01);
  const rCrit05 = interpCrit(n, R_CRIT_05);
  const rCrit01 = interpCrit(n, R_CRIT_01);

  const preMean = scale * (scaled.slice(0, changeIndex).reduce((s, v) => s + v, 0) / changeIndex);
  const postMean = scale * (scaled.slice(changeIndex).reduce((s, v) => s + v, 0) / (n - changeIndex));

  const sigTier =
    rStat > rCrit01 || qStat > qCrit01
      ? "Change-point (p < 0.01)"
      : rStat > rCrit05 || qStat > qCrit05
        ? "Change-point (p < 0.05)"
        : "Homogeneous (p ≥ 0.05)";

  const tableData: TableData = {
    columns: ["Buishand Range Metric", "Value", "Note"],
    rows: [
      ["Series Length (n) / Break k*", `${n} / k=${changeIndex}`, `pre=${preMean.toFixed(3)}, post=${postMean.toFixed(3)}`],
      ["Rescaled Q / √n", qStat.toFixed(4), `crit05=${qCrit05.toFixed(2)}, crit01=${qCrit01.toFixed(2)}`],
      ["Rescaled R / √n", rStat.toFixed(4), `crit05=${rCrit05.toFixed(2)}, crit01=${rCrit01.toFixed(2)}`],
      ["Verdict", sigTier, "Buishand (1982)"],
    ],
  };

  return finiteOk({ ok: true, n, qStat, rStat, changeIndex, preMean, postMean, qCrit05, rCrit05, sigTier, tableData });
}
