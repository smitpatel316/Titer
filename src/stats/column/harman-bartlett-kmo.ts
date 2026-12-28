// KMO Factorability, Bartlett's Sphericity & Jacobi Scree Eigenvalues (Roadmap S2-189).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseKmoMatrixText(raw: string): Result<{ matrix: number[][]; varNames: string[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 6) return { ok: false, error: "Provide at least 6 rows (n > p + 2 with p >= 3)." };
  const splitRow = (l: string) => l.split(/[,\t;\s]+/).map((s) => s.trim()).filter(Boolean);
  const first = splitRow(lines[0]);
  const isHeader = first.some((tok) => !Number.isFinite(Number(tok)));
  if (isHeader && first.some((tok) => /^(nan|inf(inity)?)$/i.test(tok))) {
    return { ok: false, error: "Header contains invalid label (NaN/Inf)." };
  }
  const varNames = isHeader ? first : first.map((_, i) => `V${i + 1}`);
  const dataLines = isHeader ? lines.slice(1) : lines;
  const p = varNames.length;
  if (p < 3) return { ok: false, error: "Provide at least 3 numeric variables (columns)." };
  if (dataLines.length <= p + 2) return { ok: false, error: `Require n > p + 2 rows (> ${p + 2}); got ${dataLines.length}.` };
  const matrix: number[][] = [];
  for (let r = 0; r < dataLines.length; r++) {
    const toks = splitRow(dataLines[r]);
    if (toks.length !== p) return { ok: false, error: `Row ${r + 1} has ${toks.length} values; expected ${p}.` };
    const vals: number[] = [];
    for (const tok of toks) {
      const n = Number(tok);
      if (!Number.isFinite(n)) return { ok: false, error: `Invalid value "${tok}" at row ${r + 1}.` };
      vals.push(n);
    }
    matrix.push(vals);
  }
  return { ok: true, matrix, varNames };
}

function logGamma(z: number): number {
  const c = [
    76.1800917294715, -86.5053203294168, 24.0140982408309,
    -1.23173957245016, 0.00120865097386618, -5.395239384953e-6,
  ];
  let y = z;
  let tmp = z + 5.5;
  tmp -= (z + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += c[j] / ++y;
  return -tmp + Math.log((2.506628274631 * ser) / z);
}

function gammaP(a: number, x: number): number {
  if (x <= 0) return 0;
  if (x < a + 1) {
    let ap = a;
    let sum = 1 / a;
    let del = sum;
    for (let n = 1; n <= 200; n++) {
      ap += 1;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-12) break;
    }
    return sum * Math.exp(-x + a * Math.log(x) - logGamma(a));
  }
  let b = x + 1 - a;
  let c = 1 / 1e-30;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i <= 200; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = b + an / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-12) break;
  }
  return 1 - Math.exp(-x + a * Math.log(x) - logGamma(a)) * h;
}

function invertAndDet(mat: number[][]): { inv: number[][]; logDet: number } | null {
  const n = mat.length;
  const aug = mat.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  let logDet = 0;
  for (let i = 0; i < n; i++) {
    let pivot = i;
    for (let r = i + 1; r < n; r++) {
      if (Math.abs(aug[r][i]) > Math.abs(aug[pivot][i])) pivot = r;
    }
    if (Math.abs(aug[pivot][i]) < 1e-10) return null;
    if (pivot !== i) {
      const tmp = aug[i];
      aug[i] = aug[pivot];
      aug[pivot] = tmp;
    }
    const diag = aug[i][i];
    logDet += Math.log(Math.abs(diag));
    for (let j = 0; j < 2 * n; j++) aug[i][j] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const f = aug[r][i];
      for (let j = 0; j < 2 * n; j++) aug[r][j] -= f * aug[i][j];
    }
  }
  return { inv: aug.map((row) => row.slice(n)), logDet };
}

function jacobiEigenvalues(sym: number[][]): number[] {
  const n = sym.length;
  const a = sym.map((r) => [...r]);
  for (let iter = 0; iter < 100 * n; iter++) {
    let p = 0;
    let q = 1;
    let maxVal = 0;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (Math.abs(a[i][j]) > maxVal) {
          maxVal = Math.abs(a[i][j]);
          p = i;
          q = j;
        }
      }
    }
    if (maxVal < 1e-10) break;
    const diff = a[q][q] - a[p][p];
    const t = Math.abs(a[p][q]) < 1e-30 ? 0 : diff === 0 ? 1 : (Math.sign(diff) * a[p][q]) / (Math.abs(diff) / 2 + Math.hypot(diff / 2, a[p][q]));
    const c = 1 / Math.sqrt(1 + t * t);
    const s = t * c;
    const app = a[p][p];
    const aqq = a[q][q];
    const apq = a[p][q];
    a[p][p] = c * c * app - 2 * s * c * apq + s * s * aqq;
    a[q][q] = s * s * app + 2 * s * c * apq + c * c * aqq;
    a[p][q] = 0;
    a[q][p] = 0;
    for (let i = 0; i < n; i++) {
      if (i === p || i === q) continue;
      const aip = a[i][p];
      const aiq = a[i][q];
      a[i][p] = c * aip - s * aiq;
      a[p][i] = a[i][p];
      a[i][q] = s * aip + c * aiq;
      a[q][i] = a[i][q];
    }
  }
  return Array.from({ length: n }, (_, i) => a[i][i]).sort((x, y) => y - x);
}

function kaiserRating(kmo: number): string {
  if (kmo >= 0.9) return "Marvelous";
  if (kmo >= 0.8) return "Meritorious";
  if (kmo >= 0.7) return "Middling";
  if (kmo >= 0.6) return "Mediocre";
  if (kmo >= 0.5) return "Miserable";
  return "Unacceptable";
}

export interface KmoBartlettResult {
  n: number;
  p: number;
  overallKmo: number;
  kaiserRating: string;
  perVarKmo: Array<{ name: string; msa: number }>;
  bartlettChi2: number;
  bartlettDf: number;
  bartlettP: number;
  eigenvalues: number[];
  kaiserCount: number;
  tableData: TableData;
}

export function computeHarmanBartlettKmo(input: {
  matrix: number[][];
  varNames?: string[];
}): Result<KmoBartlettResult> {
  const matrix = input?.matrix;
  if (!Array.isArray(matrix) || matrix.length < 6) return { ok: false, error: "Require >= 6 rows." };
  const p = matrix[0]?.length ?? 0;
  const n = matrix.length;
  if (p < 3 || n <= p + 2) return { ok: false, error: "Require p >= 3 variables and n > p + 2 rows." };
  const varNames = input.varNames && input.varNames.length === p ? input.varNames : Array.from({ length: p }, (_, i) => `V${i + 1}`);
  for (let r = 0; r < n; r++) {
    if (!Array.isArray(matrix[r]) || matrix[r].length !== p || matrix[r].some((v) => !Number.isFinite(v))) {
      return { ok: false, error: `Row ${r + 1} must have ${p} finite numbers.` };
    }
  }
  const means = Array.from({ length: p }, (_, j) => matrix.reduce((s, row) => s + row[j], 0) / n);
  const sds = Array.from({ length: p }, (_, j) => Math.sqrt(matrix.reduce((s, row) => s + (row[j] - means[j]) ** 2, 0) / (n - 1)));
  for (let j = 0; j < p; j++) {
    if (sds[j] <= 1e-12) return { ok: false, error: `Variable "${varNames[j]}" has zero variance.` };
  }
  const R: number[][] = Array.from({ length: p }, (_, i) =>
    Array.from({ length: p }, (_, j) => {
      if (i === j) return 1;
      let num = 0;
      for (let r = 0; r < n; r++) num += (matrix[r][i] - means[i]) * (matrix[r][j] - means[j]);
      return num / ((n - 1) * sds[i] * sds[j]);
    }),
  );
  const invRes = invertAndDet(R);
  if (!invRes) return { ok: false, error: "Correlation matrix is singular (collinear variables)." };
  const { inv: P, logDet } = invRes;

  let r2Sum = 0;
  let q2Sum = 0;
  const perVarKmo: Array<{ name: string; msa: number }> = [];
  for (let i = 0; i < p; i++) {
    let ri = 0;
    let qi = 0;
    for (let j = 0; j < p; j++) {
      if (i === j) continue;
      const q = -P[i][j] / Math.sqrt(Math.max(1e-18, P[i][i] * P[j][j]));
      ri += R[i][j] * R[i][j];
      qi += q * q;
    }
    r2Sum += ri;
    q2Sum += qi;
    perVarKmo.push({ name: varNames[i], msa: ri + qi > 0 ? ri / (ri + qi) : 0 });
  }
  const overallKmo = r2Sum + q2Sum > 0 ? r2Sum / (r2Sum + q2Sum) : 0;
  const bartlettChi2 = Math.max(0, -(n - 1 - (2 * p + 5) / 6) * logDet);
  const bartlettDf = (p * (p - 1)) / 2;
  const bartlettP = Math.min(1, Math.max(0, 1 - gammaP(bartlettDf / 2, bartlettChi2 / 2)));
  const eigenvalues = jacobiEigenvalues(R);
  const kaiserCount = eigenvalues.filter((e) => e > 1).length;

  const tableData: TableData = {
    columns: ["Diagnostic", "Value", "Note"],
    rows: [
      ["Overall KMO MSA", overallKmo.toFixed(4), kaiserRating(overallKmo)],
      ["Bartlett χ²", bartlettChi2.toFixed(2), `df=${bartlettDf}, p=${bartlettP < 0.0001 ? "<0.0001" : bartlettP.toFixed(4)}`],
      ["Kaiser eigenvalues > 1", String(kaiserCount), eigenvalues.map((e) => e.toFixed(2)).join(", ")],
      ...perVarKmo.map((v) => [`MSA (${v.name})`, v.msa.toFixed(4), kaiserRating(v.msa)]),
    ],
  };

  return { ok: true, n, p, overallKmo, kaiserRating: kaiserRating(overallKmo), perVarKmo, bartlettChi2, bartlettDf, bartlettP, eigenvalues, kaiserCount, tableData };
}
