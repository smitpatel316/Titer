// Mardia's Multivariate Skewness & Kurtosis Normality + Mahalanobis Outliers (Roadmap S2-202).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseMardiaMatrixText(raw: string): Result<{ matrix: number[][] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 6) return { ok: false, error: "Provide at least 6 rows (n >= p + 4, p >= 2)." };
  const splitRow = (l: string) => l.split(/[,\t;\s]+/).map((s) => s.trim()).filter(Boolean);
  const first = splitRow(lines[0]);
  const isHeader = first.some((tok) => !Number.isFinite(Number(tok)));
  if (isHeader && first.some((tok) => /^(nan|inf(inity)?)$/i.test(tok))) return { ok: false, error: "Invalid header label." };
  const dataLines = isHeader ? lines.slice(1) : lines;
  const p = first.length;
  if (p < 2) return { ok: false, error: "Provide at least 2 numeric columns." };
  if (dataLines.length < p + 4) return { ok: false, error: `Require n >= p + 4 (${p + 4}) rows; got ${dataLines.length}.` };
  const matrix: number[][] = [];
  for (let r = 0; r < dataLines.length; r++) {
    const toks = splitRow(dataLines[r]);
    if (toks.length !== p) return { ok: false, error: `Row ${r + 1} has ${toks.length} values; expected ${p}.` };
    const vals: number[] = [];
    for (const tok of toks) {
      const n = Number(tok);
      if (!Number.isFinite(n)) return { ok: false, error: `Invalid value "${tok}" in row ${r + 1}.` };
      vals.push(n);
    }
    matrix.push(vals);
  }
  return { ok: true, matrix };
}

function logGamma(z: number): number {
  const c = [76.1800917294715, -86.5053203294168, 24.0140982408309, -1.23173957245016, 0.00120865097386618, -5.395239384953e-6];
  let y = z; let tmp = z + 5.5; tmp -= (z + 0.5) * Math.log(tmp); let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += c[j] / ++y;
  return -tmp + Math.log((2.506628274631 * ser) / z);
}

function gammaP(a: number, x: number): number {
  if (x <= 0) return 0;
  if (x < a + 1) {
    let ap = a; let sum = 1 / a; let del = sum;
    for (let n = 1; n <= 200; n++) { ap += 1; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-12) break; }
    return sum * Math.exp(-x + a * Math.log(x) - logGamma(a));
  }
  let b = x + 1 - a; let c = 1 / 1e-30; let d = 1 / b; let h = d;
  for (let i = 1; i <= 200; i++) {
    const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-30) d = 1e-30;
    c = b + an / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d; const del = d * c; h *= del;
    if (Math.abs(del - 1) < 1e-12) break;
  }
  return 1 - Math.exp(-x + a * Math.log(x) - logGamma(a)) * h;
}

function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const poly = t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const pdf = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
  return z >= 0 ? 1 - pdf * poly : pdf * poly;
}

function chi2Quantile(p: number, df: number): number {
  let lo = 0; let hi = Math.max(20, df * 5);
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (gammaP(df / 2, mid / 2) < p) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

function invertMatrix(mat: number[][]): number[][] | null {
  const n = mat.length;
  const scale = Math.max(...mat.map((row, i) => Math.abs(row[i])), 0);
  const aug = mat.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let i = 0; i < n; i++) {
    let pivot = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(aug[r][i]) > Math.abs(aug[pivot][i])) pivot = r;
    if (Math.abs(aug[pivot][i]) < 1e-10 * scale) return null; // relative: absolute pivot rejected micro-scale data
    if (pivot !== i) { const tmp = aug[i]; aug[i] = aug[pivot]; aug[pivot] = tmp; }
    const diag = aug[i][i];
    for (let j = 0; j < 2 * n; j++) aug[i][j] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const f = aug[r][i];
      for (let j = 0; j < 2 * n; j++) aug[r][j] -= f * aug[i][j];
    }
  }
  return aug.map((row) => row.slice(n));
}

export interface MardiaNormalityResult {
  n: number;
  p: number;
  b1pSkew: number;
  skewChi2: number;
  skewDf: number;
  skewP: number;
  b2pKurt: number;
  kurtZ: number;
  kurtP: number;
  outlierCount: number;
  tableData: TableData;
}

export function computeMultivariateMardiaSkew(input: { matrix: number[][] }): Result<MardiaNormalityResult> {
  const matrix = input?.matrix;
  if (!Array.isArray(matrix) || matrix.length < 6) return { ok: false, error: "Provide >= 6 observations." };
  const n = matrix.length;
  const p = matrix[0]?.length ?? 0;
  if (p < 2 || n < p + 4) return { ok: false, error: "Require p >= 2 variables and n >= p + 4 rows." };
  if (matrix.some((row) => !Array.isArray(row) || row.length !== p || row.some((v) => !Number.isFinite(v)))) {
    return { ok: false, error: "Matrix must be rectangular and strictly finite." };
  }
  const means = Array.from({ length: p }, (_, j) => matrix.reduce((s, r) => s + r[j], 0) / n);
  const centered = matrix.map((row) => row.map((v, j) => v - means[j]));
  // Population MLE covariance S = (1/n) X_c^T X_c
  const S: number[][] = Array.from({ length: p }, (_, i) =>
    Array.from({ length: p }, (_, j) => centered.reduce((s, row) => s + row[i] * row[j], 0) / n),
  );
  const invS = invertMatrix(S);
  if (!invS) return { ok: false, error: "Covariance matrix is singular (collinear or constant column)." };

  const gij = (i: number, j: number): number => {
    let total = 0;
    for (let a = 0; a < p; a++) {
      let tmp = 0;
      for (let b = 0; b < p; b++) tmp += invS[a][b] * centered[j][b];
      total += centered[i][a] * tmp;
    }
    return total;
  };
  let b1Sum = 0;
  let b2Sum = 0;
  const cutoff = chi2Quantile(0.975, p);
  let outlierCount = 0;
  for (let i = 0; i < n; i++) {
    const dii = gij(i, i);
    b2Sum += dii * dii;
    if (dii > cutoff) outlierCount++;
    for (let j = 0; j < n; j++) {
      const d = gij(i, j);
      b1Sum += d * d * d;
    }
  }
  const b1pSkew = b1Sum / (n * n);
  const cSmall = ((p + 1) * (n + 1) * (n + 3)) / (n * ((n + 1) * (p + 1) - 6));
  const skewChi2 = (n / 6) * cSmall * b1pSkew;
  const skewDf = (p * (p + 1) * (p + 2)) / 6;
  const skewP = Math.min(1, Math.max(0, 1 - gammaP(skewDf / 2, skewChi2 / 2)));

  const b2pKurt = b2Sum / n;
  const kurtMean = p * (p + 2);
  const kurtVar = (8 * p * (p + 2)) / n;
  const kurtZ = (b2pKurt - kurtMean) / Math.sqrt(kurtVar);
  const kurtP = Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(kurtZ)))));

  const tableData: TableData = {
    columns: ["Mardia Diagnostic", "Value", "p-value / Note"],
    rows: [
      ["Skewness b_{1,p}", b1pSkew.toFixed(4), `χ²=${skewChi2.toFixed(2)} (df=${skewDf}, p=${skewP.toFixed(4)})`],
      ["Kurtosis b_{2,p}", b2pKurt.toFixed(4), `Z=${kurtZ.toFixed(2)} (p=${kurtP.toFixed(4)})`],
      ["Mahalanobis outliers", String(outlierCount), `D² > χ²(${p}, 0.975)=${cutoff.toFixed(2)}`],
    ],
  };

  return { ok: true, n, p, b1pSkew, skewChi2, skewDf, skewP, b2pKurt, kurtZ, kurtP, outlierCount, tableData };
}
