// Epps-Singleton (1986) empirical characteristic function two-sample test (Roadmap S2-299).
import type { TableData } from "../../store/types";
import { centralChiSquareCdf } from "../distributions";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

function parseList(line: string, label: string): Result<{ values: number[] }> {
  const tokens = line.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length < 5) {
    return { ok: false, error: `${label}: enter at least 5 finite numbers.` };
  }
  const values: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const n = Number(tokens[i]);
    if (!Number.isFinite(n)) {
      return { ok: false, error: `${label}: invalid number "${tokens[i]}".` };
    }
    values.push(n);
  }
  return finiteOk({ ok: true, values });
}

export function parseEsGroupsText(raw: string): Result<{ x: number[]; y: number[] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length !== 2) {
    return { ok: false, error: "Enter exactly 2 lines (line 1 = Group X, line 2 = Group Y)." };
  }
  const rx = parseList(lines[0], "Group X");
  if (!rx.ok) return rx;
  const ry = parseList(lines[1], "Group Y");
  if (!ry.ok) return ry;
  return finiteOk({ ok: true, x: rx.values, y: ry.values });
}

function invert4x4(m: number[][]): number[][] | null {
  const a = m.map((row, i) => [
    ...row,
    i === 0 ? 1 : 0,
    i === 1 ? 1 : 0,
    i === 2 ? 1 : 0,
    i === 3 ? 1 : 0,
  ]);
  for (let col = 0; col < 4; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(a[col][col]);
    for (let r = col + 1; r < 4; r++) {
      if (Math.abs(a[r][col]) > maxVal) {
        maxVal = Math.abs(a[r][col]);
        pivotRow = r;
      }
    }
    if (!Number.isFinite(maxVal) || maxVal < 1e-12) return null;
    if (pivotRow !== col) {
      const tmp = a[col];
      a[col] = a[pivotRow];
      a[pivotRow] = tmp;
    }
    const pv = a[col][col];
    for (let j = 0; j < 8; j++) a[col][j] /= pv;
    for (let r = 0; r < 4; r++) {
      if (r === col) continue;
      const f = a[r][col];
      for (let j = 0; j < 8; j++) a[r][j] -= f * a[col][j];
    }
  }
  return a.map((row) => row.slice(4));
}

export interface EppsSingletonResult {
  m: number;
  n: number;
  w2Raw: number;
  correctionFactor: number;
  w2: number;
  pValue: number;
  tableData: TableData;
}

export function computeEppsSingletonEdf(input: {
  x: number[];
  y: number[];
}): Result<EppsSingletonResult> {
  const { x, y } = input ?? {};
  if (!Array.isArray(x) || !Array.isArray(y) || x.length < 5 || y.length < 5) {
    return { ok: false, error: "Each group must contain at least 5 finite observations." };
  }
  if (x.some((v) => !Number.isFinite(v)) || y.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All observations must be finite numbers." };
  }
  const m = x.length;
  const n = y.length;
  const N = m + n;
  const pooled = [...x, ...y].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const quantile = (p: number) => {
    const pos = p * (N - 1);
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    const frac = pos - lo;
    return pooled[lo] * (1 - frac) + pooled[hi] * frac;
  };
  const q25 = quantile(0.25);
  const q75 = quantile(0.75);
  const median = quantile(0.5);
  // Centre and scale before evaluating cos/sin: the statistic is location-
  // and scale-invariant, and raw t*v loses all precision (or overflows)
  // for large-offset / extreme-scale data. The semi-IQR is formed from
  // centred quartiles so opposite-signed extremes cannot overflow it.
  const semiIqr = ((q75 - median) - (q25 - median)) / 2;
  if (!Number.isFinite(semiIqr) || semiIqr <= 0) {
    return { ok: false, error: "Pooled interquartile range is zero; cannot scale characteristic function." };
  }
  const t1 = 0.4;
  const t2 = 0.8;
  const zx = x.map((v) => (v - median) / semiIqr);
  const zy = y.map((v) => (v - median) / semiIqr);
  if (zx.some((v) => !Number.isFinite(v)) || zy.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "Observations are too extreme to scale for the characteristic function." };
  }

  const gStats = (arr: number[]) => {
    const gs = arr.map((v) => [Math.cos(t1 * v), Math.sin(t1 * v), Math.cos(t2 * v), Math.sin(t2 * v)]);
    const mean = [0, 0, 0, 0];
    for (const g of gs) {
      for (let k = 0; k < 4; k++) mean[k] += g[k] / arr.length;
    }
    const cov = [
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ];
    for (const g of gs) {
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) {
          cov[i][j] += ((g[i] - mean[i]) * (g[j] - mean[j])) / arr.length;
        }
      }
    }
    return { mean, cov };
  };

  const gx = gStats(zx);
  const gy = gStats(zy);
  const diff = [0, 1, 2, 3].map((k) => gx.mean[k] - gy.mean[k]);
  const covPooled = [0, 1, 2, 3].map((i) =>
    [0, 1, 2, 3].map((j) => N * (gx.cov[i][j] / m + gy.cov[i][j] / n)),
  );
  const covInv = invert4x4(covPooled);
  if (!covInv) {
    return { ok: false, error: "Empirical characteristic covariance matrix is singular." };
  }
  let w2Raw = 0;
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      w2Raw += diff[i] * covInv[i][j] * diff[j];
    }
  }
  w2Raw = Math.max(0, N * w2Raw);
  if (!Number.isFinite(w2Raw)) {
    return { ok: false, error: "Empirical characteristic covariance matrix is ill-conditioned." };
  }
  const correctionFactor =
    m < 25 && n < 25 ? 1 / (1 + Math.pow(N, -0.45) + 10.1 * (Math.pow(m, -1.7) + Math.pow(n, -1.7))) : 1;
  const w2 = w2Raw * correctionFactor;
  const pValue = Math.max(0, Math.min(1, 1 - centralChiSquareCdf(w2, 4)));

  const tableData: TableData = {
    columns: ["Epps-Singleton ECF Metric", "Value", "Note"],
    rows: [
      ["Group Sizes (m / n)", `${m} / ${n}`, `N = ${N}`],
      ["Raw / Corrected W₂", `${w2Raw.toFixed(3)} / ${w2.toFixed(3)}`, `c = ${correctionFactor.toFixed(3)}`],
      ["Chi-square p-value (df=4)", pValue < 1e-6 ? "< 0.000001" : pValue.toFixed(6), pValue < 0.05 ? "Reject H₀ (α=0.05)" : "Retain H₀"],
    ],
  };

  return finiteOk({ ok: true, m, n, w2Raw, correctionFactor, w2, pValue, tableData });
}
