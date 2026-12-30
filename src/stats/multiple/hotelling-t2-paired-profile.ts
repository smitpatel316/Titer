// Paired Multivariate Profile Analysis via Hotelling's T^2 (Roadmap S2-273).
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseProfileMatrixText(raw: string): Result<{ matrix: number[][] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 4) return { ok: false, error: "Provide at least 4 subject rows (n > p >= 2)." };
  const bad = /^(nan|inf(inity)?)$/i;
  const splitRow = (l: string) => l.split(/[,\t;]+/).map((s) => s.trim()).filter(Boolean);
  const first = splitRow(lines[0]);
  if (first.length < 2 || first.length > 10) return { ok: false, error: "Each row needs 2 to 10 variables/timepoints." };
  if (first.some((t) => bad.test(t))) return { ok: false, error: "First row contains NaN/Infinity." };
  const hasHeader = first.every((t) => !Number.isFinite(Number(t)));
  const dataLines = hasHeader ? lines.slice(1) : lines;
  const matrix: number[][] = [];
  let cols = -1;
  for (let i = 0; i < dataLines.length; i++) {
    const toks = splitRow(dataLines[i]);
    if (cols === -1) cols = toks.length;
    if (toks.length !== cols || cols < 2 || cols > 10) {
      return { ok: false, error: `Row ${i + 1} must match column count (${cols}, 2–10).` };
    }
    if (toks.some((t) => bad.test(t))) return { ok: false, error: `Row ${i + 1} contains NaN/Infinity.` };
    const vals = toks.map(Number);
    if (vals.some((v) => !Number.isFinite(v))) return { ok: false, error: `Row ${i + 1} has non-numeric values.` };
    matrix.push(vals);
  }
  if (matrix.length <= cols) return { ok: false, error: `Need n > p (${matrix.length} rows vs ${cols} cols).` };
  return finiteOk({ ok: true, matrix });
}

function logGamma(z: number): number {
  const c = [76.1800917294715, -86.5053203294168, 24.0140982408309, -1.23173957245016, 0.00120865097386618, -5.395239384953e-6];
  let y = z; let tmp = z + 5.5; tmp -= (z + 0.5) * Math.log(tmp); let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += c[j] / ++y;
  return -tmp + Math.log((2.506628274631 * ser) / z);
}

function betaCf(x: number, a: number, b: number): number {
  let c = 1; let d = 1 - ((a + b) * x) / (a + 1);
  if (Math.abs(d) < 1e-30) d = 1e-30;
  d = 1 / d; let h = d;
  for (let m = 1; m <= 200; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((a + m2 - 1) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d; h *= d * c;
    aa = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + m2 + 1));
    d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d; const del = d * c; h *= del;
    if (Math.abs(del - 1) < 1e-12) break;
  }
  return h;
}

function betai(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (bt * betaCf(x, a, b)) / a : 1 - (bt * betaCf(1 - x, b, a)) / b;
}

function invertMatrix(mat: number[][]): number[][] | null {
  const m = mat.length;
  // Equilibrate to correlation form first: a pivot threshold relative
  // to the largest entry still falsely rejects well-conditioned
  // mixed-unit covariances (variances 1 and 1e-20 on the diagonal).
  // Sigma^-1 = D^-1/2 R^-1 D^-1/2 with D = diag(Sigma).
  const diag = mat.map((r, i) => r[i]);
  if (diag.some((d) => !(d > 0) || !Number.isFinite(d))) return null;
  const corr = mat.map((r, i) => r.map((v, j) => v / Math.sqrt(diag[i]) / Math.sqrt(diag[j])));
  if (corr.flat().some((v) => !Number.isFinite(v))) return null;
  const aug = corr.map((row, i) => [...row, ...Array.from({ length: m }, (_, j) => (i === j ? 1 : 0))]);
  for (let col = 0; col < m; col++) {
    let pivotRow = col;
    for (let r = col + 1; r < m; r++) {
      if (Math.abs(aug[r][col]) > Math.abs(aug[pivotRow][col])) pivotRow = r;
    }
    if (Math.abs(aug[pivotRow][col]) < 1e-12) return null;
    if (pivotRow !== col) [aug[col], aug[pivotRow]] = [aug[pivotRow], aug[col]];
    const piv = aug[col][col];
    for (let j = 0; j < 2 * m; j++) aug[col][j] /= piv;
    for (let r = 0; r < m; r++) {
      if (r === col) continue;
      const factor = aug[r][col];
      for (let j = 0; j < 2 * m; j++) aug[r][j] -= factor * aug[col][j];
    }
  }
  return aug.map((row, i) =>
    row.slice(m).map((v, j) => v / Math.sqrt(diag[i]) / Math.sqrt(diag[j])));
}

export interface HotellingProfileResult {
  n: number;
  p: number;
  flatT2: number;
  flatF: number;
  flatDf1: number;
  flatDf2: number;
  flatP: number;
  levelF: number;
  levelP: number;
  tableData: TableData;
}

export function computeHotellingT2PairedProfile(input: { matrix: number[][] }): Result<HotellingProfileResult> {
  const mat = input?.matrix;
  if (!Array.isArray(mat) || mat.length < 4) return { ok: false, error: "Provide at least 4 subject rows." };
  const p = mat[0]?.length ?? 0;
  if (p < 2 || p > 10 || mat.length <= p ||
      mat.some((r) => !Array.isArray(r) || r.length !== p || r.some((v) => !Number.isFinite(v)))) {
    return { ok: false, error: "Require rectangular finite matrix with 2 <= p <= 10 and n > p." };
  }
  const n = mat.length;
  const q = p - 1;
  // Adjacent-difference contrast matrix D (n × q)
  const diffs = mat.map((r) => Array.from({ length: q }, (_, j) => r[j + 1] - r[j]));
  const mVec = Array.from({ length: q }, (_, j) => diffs.reduce((s, r) => s + r[j], 0) / n);
  const cov: number[][] = Array.from({ length: q }, () => new Array<number>(q).fill(0));
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < q; a++) {
      for (let b = 0; b < q; b++) {
        cov[a][b] += (diffs[i][a] - mVec[a]) * (diffs[i][b] - mVec[b]);
      }
    }
  }
  for (let a = 0; a < q; a++) for (let b = 0; b < q; b++) cov[a][b] /= n - 1;

  const inv = invertMatrix(cov);
  if (!inv) return { ok: false, error: "Contrast covariance matrix is singular (collinear differences)." };
  let flatT2 = 0;
  for (let a = 0; a < q; a++) {
    for (let b = 0; b < q; b++) {
      flatT2 += n * mVec[a] * inv[a][b] * mVec[b];
    }
  }
  const flatDf1 = q;
  const flatDf2 = n - q;
  flatT2 = Math.max(0, flatT2); // clamp float dust; T² is a quadratic form
  const flatF = (flatDf2 / ((n - 1) * flatDf1)) * flatT2;
  const flatP = flatF > 0 ? Math.min(1, Math.max(0, betai(flatDf2 / (flatDf2 + flatDf1 * flatF), flatDf2 / 2, flatDf1 / 2))) : 1;

  // Zero-level test on subject row sums
  const sums = mat.map((r) => r.reduce((s, v) => s + v, 0));
  const meanSum = sums.reduce((s, v) => s + v, 0) / n;
  const varSum = sums.reduce((s, v) => s + (v - meanSum) * (v - meanSum), 0) / (n - 1);
  if (!(varSum > 0) || !Number.isFinite(varSum)) return { ok: false, error: "Row sums have zero variance or overflow." };
  const levelF = (n * meanSum * meanSum) / varSum;
  const levelP = levelF > 0 ? Math.min(1, Math.max(0, betai((n - 1) / (n - 1 + levelF), (n - 1) / 2, 0.5))) : 1;
  if (![flatT2, flatF, flatP, levelF, levelP].every(Number.isFinite)) {
    return { ok: false, error: "Hotelling profile statistics overflowed to a non-finite value; rescale the variables." };
  }

  const tableData: TableData = {
    columns: ["Hypothesis", "Statistic", "F / p-value"],
    rows: [
      [`Flatness (H₀: Cμ = 0, df=${flatDf1},${flatDf2})`, `T²=${flatT2.toFixed(3)}`, `F=${flatF.toFixed(3)}, p=${flatP.toFixed(4)}`],
      [`Zero-level (H₀: 1ᵀμ = 0, df=1,${n - 1})`, `Sum μ̄=${meanSum.toFixed(2)}`, `F=${levelF.toFixed(3)}, p=${levelP.toFixed(4)}`],
    ],
  };

  return finiteOk({ ok: true, n, p, flatT2, flatF, flatDf1, flatDf2, flatP, levelF, levelP, tableData });
}
