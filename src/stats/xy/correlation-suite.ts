// Pure Multi-Variable Correlation Matrix & First-Order Partial Correlation Suite (Roadmap S2-34).
import { centralTCdf, normalCdf, normalQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export type CorrelationMethod = "pearson" | "spearman" | "kendall";

export interface CorrelationVariable {
  name: string;
  values: readonly number[];
}

export interface CorrelationCell {
  r: number;
  pValue: number;
  ciLow: number;
  ciHigh: number;
}

export interface CorrelationMatrixResult {
  method: CorrelationMethod;
  n: number;
  alpha: number;
  names: string[];
  matrix: CorrelationCell[][];
  table: TableData;
}

export interface PartialCorrelationResult {
  n: number;
  rXY: number;
  rXZ: number;
  rYZ: number;
  partialR: number;
  df: number;
  tStat: number;
  pValue: number;
  ciLow: number;
  ciHigh: number;
  significant: boolean;
  summary: string;
}

function averageRanks(values: readonly number[]): number[] {
  const indexed = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const out = new Array<number>(values.length);
  let i = 0;
  while (i < indexed.length) {
    let j = i;
    while (j < indexed.length && indexed[j]!.v === indexed[i]!.v) j++;
    const avg = 0.5 * (i + 1 + j);
    for (let k = i; k < j; k++) out[indexed[k]!.i] = avg;
    i = j;
  }
  return out;
}

function fisherCi(r: number, n: number, alpha: number): { ciLow: number; ciHigh: number } {
  if (Math.abs(r) >= 1 - 1e-12) {
    const s = Math.sign(r) || 1;
    return { ciLow: s, ciHigh: s };
  }
  if (n <= 3) return { ciLow: -1, ciHigh: 1 };
  const z = Math.atanh(r);
  const se = 1 / Math.sqrt(n - 3);
  const zCrit = normalQuantile(1 - alpha / 2);
  return {
    ciLow: Math.tanh(z - zCrit * se),
    ciHigh: Math.tanh(z + zCrit * se),
  };
}

function pearsonCell(xIn: readonly number[], yIn: readonly number[], alpha: number): CorrelationCell {
  const n = xIn.length;
  // Scale each variable by its max magnitude (r is scale-invariant) so
  // values ~1e200 do not overflow the sums of squares (sweep 179 B15).
  const sx = Math.max(...xIn.map((v) => Math.abs(v))) || 1;
  const sy = Math.max(...yIn.map((v) => Math.abs(v))) || 1;
  const x = xIn.map((v) => v / sx);
  const y = yIn.map((v) => v / sy);
  const mx = x.reduce((a, b) => a + b, 0) / n;
  const my = y.reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i]! - mx;
    const dy = y[i]! - my;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  if (sxx <= 0 || syy <= 0) {
    // Zero variance: correlation is undefined, not 0 (B3). Callers turn
    // this NaN sentinel into a named error before presenting anything.
    return { r: NaN, pValue: NaN, ciLow: NaN, ciHigh: NaN };
  }
  const r = Math.max(-1, Math.min(1, sxy / Math.sqrt(sxx * syy)));
  if (Math.abs(r) >= 1 - 1e-12) {
    return { r: Math.sign(r), pValue: 0, ciLow: Math.sign(r), ciHigh: Math.sign(r) };
  }
  const df = n - 2;
  const t = r * Math.sqrt(df / (1 - r * r));
  const pValue = Math.max(0, Math.min(1, 2 * (1 - centralTCdf(Math.abs(t), df))));
  const { ciLow, ciHigh } = fisherCi(r, n, alpha);
  return { r, pValue, ciLow, ciHigh };
}

function tieGroupSizes(values: readonly number[]): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const sizes: number[] = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i;
    while (j < sorted.length && sorted[j] === sorted[i]) j++;
    if (j - i > 1) sizes.push(j - i);
    i = j;
  }
  return sizes;
}

function kendallCell(x: readonly number[], y: readonly number[], alpha: number): CorrelationCell {
  const n = x.length;
  let concordant = 0;
  let discordant = 0;
  let tieX = 0;
  let tieY = 0;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      // Sign comparisons, not differences/products (overflow-safe, B15).
      const dx = x[j]! > x[i]! ? 1 : x[j]! < x[i]! ? -1 : 0;
      const dy = y[j]! > y[i]! ? 1 : y[j]! < y[i]! ? -1 : 0;
      if (dx === 0 && dy === 0) {
        tieX++;
        tieY++;
      } else if (dx === 0) {
        tieX++;
      } else if (dy === 0) {
        tieY++;
      } else if (dx * dy > 0) {
        concordant++;
      } else {
        discordant++;
      }
    }
  }
  const n0 = (n * (n - 1)) / 2;
  const denom = Math.sqrt((n0 - tieX) * (n0 - tieY));
  if (denom <= 0) return { r: NaN, pValue: NaN, ciLow: NaN, ciHigh: NaN };
  const s = concordant - discordant;
  const tau = Math.max(-1, Math.min(1, s / denom));
  // Tie-corrected Var(S) (Kendall), not the tie-free variance (B4):
  // tau-b is tie-corrected, so its SE/p must be too.
  const tx = tieGroupSizes(x);
  const ty = tieGroupSizes(y);
  const sum = (arr: number[], f: (t: number) => number) => arr.reduce((a, t) => a + f(t), 0);
  let varS =
    (n * (n - 1) * (2 * n + 5) -
      sum(tx, (t) => t * (t - 1) * (2 * t + 5)) -
      sum(ty, (t) => t * (t - 1) * (2 * t + 5))) /
    18;
  if (n > 2) {
    varS +=
      (sum(tx, (t) => t * (t - 1) * (t - 2)) * sum(ty, (t) => t * (t - 1) * (t - 2))) /
      (9 * n * (n - 1) * (n - 2));
  }
  varS += (sum(tx, (t) => t * (t - 1)) * sum(ty, (t) => t * (t - 1))) / (2 * n * (n - 1));
  const se = varS > 0 ? Math.sqrt(varS) / denom : 0;
  // Continuity correction on S for the p-value.
  const z = varS > 0 ? (Math.max(0, Math.abs(s) - 1) / Math.sqrt(varS)) * Math.sign(s) : 0;
  const pValue = Math.max(0, Math.min(1, 2 * (1 - normalCdf(Math.abs(z)))));
  const zCrit = normalQuantile(1 - alpha / 2);
  return {
    r: tau,
    pValue,
    ciLow: Math.max(-1, tau - zCrit * se),
    ciHigh: Math.min(1, tau + zCrit * se),
  };
}

export function computeCorrelationMatrix(
  variables: readonly CorrelationVariable[],
  method: CorrelationMethod = "pearson",
  alpha = 0.05,
): CorrelationMatrixResult | { error: string } {
  if (!(alpha > 0 && alpha < 0.5)) {
    return { error: "Alpha must be strictly between 0 and 0.5." };
  }
  if (variables.length < 2) {
    return { error: "Correlation matrix requires at least 2 variables." };
  }
  const n = variables[0]!.values.length;
  if (n < 4) {
    return { error: "Correlation matrix requires at least 4 observations per variable." };
  }
  for (const v of variables) {
    if (v.values.length !== n) {
      return { error: `Variable "${v.name}" has length ${v.values.length}; expected ${n}.` };
    }
    if (v.values.some((x) => !Number.isFinite(x))) {
      return { error: `Variable "${v.name}" contains non-finite values.` };
    }
    if (v.values.every((x) => x === v.values[0])) {
      return {
        error: `Variable "${v.name}" is constant (zero variance); its correlations are undefined. Remove or replace it.`,
      };
    }
  }

  const k = variables.length;
  const prepared =
    method === "spearman" ? variables.map((v) => averageRanks(v.values)) : variables.map((v) => v.values);

  const matrix: CorrelationCell[][] = Array.from({ length: k }, () => new Array<CorrelationCell>(k));
  for (let i = 0; i < k; i++) {
    matrix[i]![i] = { r: 1, pValue: 0, ciLow: 1, ciHigh: 1 };
    for (let j = i + 1; j < k; j++) {
      const cell =
        method === "kendall"
          ? kendallCell(prepared[i]!, prepared[j]!, alpha)
          : pearsonCell(prepared[i]!, prepared[j]!, alpha);
      matrix[i]![j] = cell;
      matrix[j]![i] = cell;
    }
  }

  const names = variables.map((v) => v.name);
  const table: TableData = {
    columns: ["Variable", ...names],
    rows: names.map((name, i) => [name, ...matrix[i]!.map((c) => c.r.toFixed(4))]),
  };

  return { method, n, alpha, names, matrix, table };
}

export function computePartialCorrelation(
  x: readonly number[],
  y: readonly number[],
  zControl: readonly number[],
  alpha = 0.05,
): PartialCorrelationResult | { error: string } {
  if (!(alpha > 0 && alpha < 0.5)) {
    return { error: "Alpha must be strictly between 0 and 0.5." };
  }
  const n = x.length;
  if (y.length !== n || zControl.length !== n) {
    return { error: "X, Y, and control Z must all have equal length." };
  }
  if (n < 5) {
    return { error: "Partial correlation requires at least 5 complete observations." };
  }
  if (
    x.some((v) => !Number.isFinite(v)) ||
    y.some((v) => !Number.isFinite(v)) ||
    zControl.some((v) => !Number.isFinite(v))
  ) {
    return { error: "All values must be finite numbers." };
  }

  for (const [label, arr] of [["X", x], ["Y", y], ["control Z", zControl]] as const) {
    if (arr.every((v) => v === arr[0])) {
      return {
        error: `${label} is constant (zero variance); partial correlation is undefined (a constant control cannot adjust anything).`,
      };
    }
  }
  const rXY = pearsonCell(x, y, alpha).r;
  const rXZ = pearsonCell(x, zControl, alpha).r;
  const rYZ = pearsonCell(y, zControl, alpha).r;
  if (Math.abs(rXZ) >= 1 - 1e-12 || Math.abs(rYZ) >= 1 - 1e-12) {
    return { error: "Control variable Z is collinear with X or Y; partial correlation is undefined." };
  }
  const denom = Math.sqrt((1 - rXZ * rXZ) * (1 - rYZ * rYZ));
  const partialR = Math.max(-1, Math.min(1, (rXY - rXZ * rYZ) / denom));
  const df = n - 3;
  const tStat = Math.abs(partialR) >= 1 - 1e-12 ? Math.sign(partialR) * Infinity : partialR * Math.sqrt(df / (1 - partialR * partialR));
  const pValue =
    Number.isFinite(tStat)
      ? Math.max(0, Math.min(1, 2 * (1 - centralTCdf(Math.abs(tStat), df))))
      : 0;
  const seZ = 1 / Math.sqrt(Math.max(1, n - 4));
  const zCrit = normalQuantile(1 - alpha / 2);
  const ciLow = Math.abs(partialR) >= 1 - 1e-12 ? Math.sign(partialR) : Math.tanh(Math.atanh(partialR) - zCrit * seZ);
  const ciHigh = Math.abs(partialR) >= 1 - 1e-12 ? Math.sign(partialR) : Math.tanh(Math.atanh(partialR) + zCrit * seZ);
  const significant = pValue < alpha;

  const summary = `r(X, Y | Z) = ${partialR.toFixed(3)} (p = ${pValue.toFixed(4)}, raw r(X, Y) = ${rXY.toFixed(3)}).`;

  return {
    n,
    rXY,
    rXZ,
    rYZ,
    partialR,
    df,
    tStat,
    pValue,
    ciLow,
    ciHigh,
    significant,
    summary,
  };
}
