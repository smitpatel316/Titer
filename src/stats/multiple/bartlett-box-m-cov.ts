// Box's M Test for Homogeneity of Covariance Matrices (Roadmap S2-276).
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface BoxMGroup { name: string; rows: number[][]; }

export function parseGroupedMatrixText(raw: string): Result<{ groups: BoxMGroup[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 6) return { ok: false, error: "Provide at least 6 rows (group, x1, x2, ...)." };
  const bad = /^(nan|inf(inity)?)$/i;
  const splitRow = (l: string) => l.split(/[,\t;]+/).map((s) => s.trim()).filter(Boolean);
  const first = splitRow(lines[0]);
  if (first.length < 3 || first.length > 9) return { ok: false, error: "Each row needs group label plus 2–8 numeric variables." };
  if (first.some((t) => bad.test(t))) return { ok: false, error: "First row contains NaN/Infinity." };
  // Header only when ALL variable cells are non-numeric; a mixed first
  // data row must error below, not be silently swallowed as a header.
  const hasHeader = first.slice(1).every((t) => !Number.isFinite(Number(t)));
  const dataLines = hasHeader ? lines.slice(1) : lines;
  const map = new Map<string, number[][]>();
  const cols = first.length - 1;
  for (let i = 0; i < dataLines.length; i++) {
    const toks = splitRow(dataLines[i]);
    if (toks.length !== cols + 1) return { ok: false, error: `Row ${i + 1} needs ${cols + 1} columns.` };
    const name = toks[0];
    if (!name || bad.test(name) || toks.slice(1).some((t) => bad.test(t))) {
      return { ok: false, error: `Row ${i + 1} contains invalid label or NaN/Infinity.` };
    }
    const vals = toks.slice(1).map(Number);
    if (vals.some((v) => !Number.isFinite(v))) return { ok: false, error: `Row ${i + 1} has non-numeric values.` };
    if (!map.has(name)) map.set(name, []);
    map.get(name)!.push(vals);
  }
  const groups = [...map.entries()].map(([name, rows]) => ({ name, rows }));
  if (groups.length < 2) return { ok: false, error: "Need at least 2 distinct groups." };
  return finiteOk({ ok: true, groups });
}

function logDet(mat: number[][]): number | null {
  const m = mat.length;
  // Equilibrate to correlation form first: a pivot threshold relative
  // to the largest entry still falsely rejects well-conditioned
  // mixed-unit covariances (variances 1 and 1e-20 on the diagonal).
  // log|Sigma| = log|R| + sum log(diag Sigma).
  const diag = mat.map((r, i) => r[i]);
  if (diag.some((d) => !(d > 0) || !Number.isFinite(d))) return null;
  const a = mat.map((r, i) => r.map((v, j) => v / Math.sqrt(diag[i]) / Math.sqrt(diag[j])));
  if (a.flat().some((v) => !Number.isFinite(v))) return null;
  let sumLog = diag.reduce((s, d) => s + Math.log(d), 0);
  for (let col = 0; col < m; col++) {
    let pivRow = col;
    for (let r = col + 1; r < m; r++) {
      if (Math.abs(a[r][col]) > Math.abs(a[pivRow][col])) pivRow = r;
    }
    const piv = a[pivRow][col];
    if (Math.abs(piv) < 1e-12) return null;
    if (pivRow !== col) [a[col], a[pivRow]] = [a[pivRow], a[col]];
    sumLog += Math.log(Math.abs(a[col][col]));
    for (let r = col + 1; r < m; r++) {
      const f = a[r][col] / a[col][col];
      for (let j = col; j < m; j++) a[r][j] -= f * a[col][j];
    }
  }
  return sumLog;
}

function covMatrix(rows: number[][]): number[][] {
  const n = rows.length;
  const p = rows[0].length;
  const means = new Array<number>(p).fill(0);
  for (const r of rows) for (let j = 0; j < p; j++) means[j] += r[j] / n;
  const s: number[][] = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  for (const r of rows) {
    for (let i = 0; i < p; i++) {
      for (let j = 0; j < p; j++) s[i][j] += (r[i] - means[i]) * (r[j] - means[j]);
    }
  }
  for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) s[i][j] /= n - 1;
  return s;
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

export interface BoxMResult {
  kGroups: number;
  pVars: number;
  totalN: number;
  boxM: number;
  chiSq: number;
  df: number;
  pValue: number;
  tableData: TableData;
}

export function computeBartlettBoxMCov(input: { groups: BoxMGroup[] }): Result<BoxMResult> {
  const groups = input?.groups;
  if (!Array.isArray(groups) || groups.length < 2) return { ok: false, error: "Provide at least 2 groups." };
  const p = groups[0]?.rows?.[0]?.length ?? 0;
  if (p < 2 || p > 8) return { ok: false, error: "Require 2 to 8 numeric variables." };
  for (const g of groups) {
    if (!Array.isArray(g.rows) || g.rows.length <= p ||
        g.rows.some((r) => !Array.isArray(r) || r.length !== p || r.some((v) => !Number.isFinite(v)))) {
      return { ok: false, error: `Group "${g.name}" must have n > p (${p}) finite rows.` };
    }
  }
  const k = groups.length;
  const totalN = groups.reduce((s, g) => s + g.rows.length, 0);
  const pooled: number[][] = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  let sumGroupLog = 0;
  let invDfSum = 0;

  for (const g of groups) {
    const dfG = g.rows.length - 1;
    const sG = covMatrix(g.rows);
    const ld = logDet(sG);
    if (ld === null) return { ok: false, error: `Group "${g.name}" covariance matrix is singular.` };
    sumGroupLog += dfG * ld;
    invDfSum += 1 / dfG;
    for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) pooled[i][j] += (dfG * sG[i][j]) / (totalN - k);
  }
  const ldPool = logDet(pooled);
  if (ldPool === null) return { ok: false, error: "Pooled covariance matrix is singular." };

  const boxM = Math.max(0, (totalN - k) * ldPool - sumGroupLog);
  const c1 = ((2 * p * p + 3 * p - 1) / (6 * (p + 1) * (k - 1))) * (invDfSum - 1 / (totalN - k));
  const chiSq = Math.max(0, boxM * (1 - c1));
  const df = (p * (p + 1) * (k - 1)) / 2;
  const pValue = Math.min(1, Math.max(0, 1 - gammaP(df / 2, chiSq / 2)));
  if (![boxM, chiSq, pValue].every(Number.isFinite)) {
    return { ok: false, error: "Box's M overflowed to a non-finite value; rescale the variables." };
  }

  const tableData: TableData = {
    columns: ["Metric", "Value", "Detail"],
    rows: [
      ["Groups / Vars / Total N", `${k} / ${p} / ${totalN}`, `df=${df}`],
      ["Box's M", boxM.toFixed(3), `c₁=${c1.toFixed(4)}`],
      ["Adjusted χ²", chiSq.toFixed(3), `p=${pValue.toFixed(4)}`],
      ["Covariance Homogeneity", pValue >= 0.05 ? "CONSISTENT" : "HETEROGENEOUS", "α = 0.05"],
    ],
  };

  return finiteOk({ ok: true, kGroups: k, pVars: p, totalN, boxM, chiSq, df, pValue, tableData });
}
