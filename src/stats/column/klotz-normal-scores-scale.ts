// Klotz (1962) two-sample normal-scores test for scale/dispersion (Roadmap S2-317).
import type { TableData } from "../../store/types";
import { normalCdf, normalQuantile } from "../distributions";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseKlotzTwoSampleText(raw: string): Result<{ groupX: number[]; groupY: number[] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length !== 2) {
    // Sweep195: lines past the second were silently dropped, so a
    // pasted header/third group vanished without a word.
    return { ok: false, error: "Enter exactly 2 lines: Group X values on line 1, Group Y values on line 2." };
  }
  const parseLine = (line: string, label: string): Result<{ vals: number[] }> => {
    const tokens = line.split(/[\s,;]+/).filter(Boolean);
    if (tokens.length < 4) {
      return { ok: false, error: `${label}: enter at least 4 finite numbers.` };
    }
    const vals: number[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const n = Number(tokens[i]);
      if (!Number.isFinite(n)) {
        return { ok: false, error: `${label}: invalid number "${tokens[i]}" at position ${i + 1}.` };
      }
      vals.push(n);
    }
    return finiteOk({ ok: true, vals });
  };
  const px = parseLine(lines[0], "Group X");
  if (!px.ok) return px;
  const py = parseLine(lines[1], "Group Y");
  if (!py.ok) return py;
  return finiteOk({ ok: true, groupX: px.vals, groupY: py.vals });
}

// Variance ratio computed on max-scaled values so it is scale
// invariant: the old absolute vy > 1e-15 pivot reported varRatio
// null / "Var(Y) = 0" for perfectly dispersed tiny-scale data
// (sweep195), and unscaled squares overflow at 1e308 magnitudes.
function scaledVariance(vals: number[]): { scale: number; variance: number } {
  const scale = vals.reduce((mx, v) => Math.max(mx, Math.abs(v)), 0);
  if (scale === 0) return { scale, variance: 0 };
  const scaled = vals.map((v) => v / scale);
  const mean = scaled.reduce((s, v) => s + v, 0) / scaled.length;
  const variance =
    scaled.reduce((s, v) => s + (v - mean) * (v - mean), 0) / (scaled.length - 1);
  return { scale, variance };
}

export interface KlotzResult {
  m: number;
  n: number;
  kStat: number;
  expectedK: number;
  varianceK: number;
  zScore: number;
  pValue: number;
  varRatio: number | null;
  tableData: TableData;
}

export function computeKlotzNormalScoresScale(input: {
  groupX: number[];
  groupY: number[];
}): Result<KlotzResult> {
  const { groupX, groupY } = input ?? {};
  if (!Array.isArray(groupX) || !Array.isArray(groupY) || groupX.length < 4 || groupY.length < 4) {
    return { ok: false, error: "Provide at least 4 finite observations in each group." };
  }
  if (groupX.some((v) => !Number.isFinite(v)) || groupY.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All observations must be finite numbers." };
  }
  const m = groupX.length;
  const n = groupY.length;
  const N = m + n;

  // Pool observations and assign exact tie-averaged squared normal-quantile scores.
  const pooled = [
    ...groupX.map((v) => ({ v, isX: true })),
    ...groupY.map((v) => ({ v, isX: false })),
  ].sort((a, b) => a.v - b.v);

  const scores = new Array<number>(N);
  let i = 0;
  while (i < N) {
    let end = i + 1;
    while (end < N && pooled[end].v === pooled[i].v) end++;
    let sumSq = 0;
    for (let r = i + 1; r <= end; r++) {
      const q = normalQuantile(r / (N + 1));
      sumSq += q * q;
    }
    const avgScore = sumSq / (end - i);
    for (let k = i; k < end; k++) scores[k] = avgScore;
    i = end;
  }

  let kStat = 0;
  let sumA = 0;
  for (let idx = 0; idx < N; idx++) {
    sumA += scores[idx];
    if (pooled[idx].isX) kStat += scores[idx];
  }
  const abar = sumA / N;
  const expectedK = m * abar;
  let ssA = 0;
  for (let idx = 0; idx < N; idx++) {
    const d = scores[idx] - abar;
    ssA += d * d;
  }
  const varianceK = ((m * n) / (N * (N - 1))) * ssA;
  if (varianceK <= 1e-12) {
    return { ok: false, error: "Score variance is zero (all values tied or symmetric degeneracy)." };
  }
  const zScore = (kStat - expectedK) / Math.sqrt(varianceK);
  const pValue = Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(zScore)))));
  const vx = scaledVariance(groupX);
  const vy = scaledVariance(groupY);
  const varRatio =
    vy.variance > 0
      ? (vx.scale / vy.scale) ** 2 * (vx.variance / vy.variance)
      : null;

  const tableData: TableData = {
    columns: ["Klotz Scale Metric", "Value", "Note"],
    rows: [
      ["Group Sizes (m / n)", `${m} / ${n}`, `Pooled N = ${N}`],
      ["Klotz K / E[K]", `${kStat.toFixed(4)} / ${expectedK.toFixed(4)}`, `Var(K) = ${varianceK.toFixed(4)}`],
      ["Normal z-score", zScore.toFixed(4), varRatio !== null ? `Var(X)/Var(Y) = ${varRatio.toFixed(2)}` : "Var(Y) = 0"],
      ["Two-sided p-value", pValue < 1e-6 ? "< 0.000001" : pValue.toFixed(6), pValue < 0.05 ? "Reject equal scale (α=0.05)" : "Retain equal scale"],
    ],
  };

  return finiteOk({ ok: true, m, n, kStat, expectedK, varianceK, zScore, pValue, varRatio, tableData });
}
