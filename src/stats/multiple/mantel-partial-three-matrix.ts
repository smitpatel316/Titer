// Smouse-Long-Sokal partial Mantel test r_{AB·C} across 3 symmetric matrices (Roadmap S2-279).
import type { TableData } from "../../store/types";
import { centralTCdf } from "../distributions";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface PartialMantelResult {
  n: number;
  pairs: number;
  rAb: number;
  rAc: number;
  rBc: number;
  rPartial: number;
  tStat: number;
  df: number;
  pValue: number;
  tableData: TableData;
}

function parseMatrixBlock(lines: string[], label: string): Result<{ mat: number[][] }> {
  const mat: number[][] = [];
  for (let i = 0; i < lines.length; i++) {
    const tokens = lines[i].split(/[\s,;]+/).filter(Boolean);
    const row: number[] = [];
    for (let j = 0; j < tokens.length; j++) {
      const val = Number(tokens[j]);
      if (!Number.isFinite(val)) {
        return { ok: false, error: `${label} row ${i + 1}: invalid number "${tokens[j]}".` };
      }
      row.push(val);
    }
    mat.push(row);
  }
  const n = mat.length;
  if (n < 4) return { ok: false, error: `${label}: require at least a 4×4 matrix.` };
  for (let i = 0; i < n; i++) {
    if (mat[i].length !== n) {
      return { ok: false, error: `${label} row ${i + 1}: expected ${n} columns, got ${mat[i].length}.` };
    }
  }
  return finiteOk({ ok: true, mat });
}

export function parseThreeMatricesText(
  raw: string,
): Result<{ matrixA: number[][]; matrixB: number[][]; matrixC: number[][] }> {
  const blocks: string[][] = [];
  let cur: string[] = [];
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || /^-{3,}$/.test(line) || /^#[ABCabc]?\b/.test(line)) {
      if (cur.length > 0) {
        blocks.push(cur);
        cur = [];
      }
      continue;
    }
    cur.push(line);
  }
  if (cur.length > 0) blocks.push(cur);
  if (blocks.length !== 3) {
    return {
      ok: false,
      error: `Expected exactly 3 symmetric matrices separated by blank lines or "---" (got ${blocks.length}).`,
    };
  }
  const a = parseMatrixBlock(blocks[0], "Matrix A");
  if (!a.ok) return a;
  const b = parseMatrixBlock(blocks[1], "Matrix B");
  if (!b.ok) return b;
  const c = parseMatrixBlock(blocks[2], "Matrix C");
  if (!c.ok) return c;
  return finiteOk({ ok: true, matrixA: a.mat, matrixB: b.mat, matrixC: c.mat });
}

function upperTriangle(mat: number[][]): number[] {
  const v: number[] = [];
  for (let i = 0; i < mat.length; i++) {
    for (let j = i + 1; j < mat.length; j++) v.push(mat[i][j]);
  }
  return v;
}

function pearsonR(xIn: number[], yIn: number[]): number | null {
  // Correlation is scale-invariant: normalize each vector by its largest
  // magnitude first so 1e200-scale entries cannot overflow sums/squares
  // into NaN (which previously surfaced as ok:true with p = 0).
  const sx = xIn.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const sy = yIn.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  if (!(sx > 0) || !(sy > 0)) return null;
  const x = xIn.map((v) => v / sx);
  const y = yIn.map((v) => v / sy);
  const n = x.length;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += x[i];
    my += y[i];
  }
  mx /= n;
  my /= n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i] - mx;
    const dy = y[i] - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  if (sxx <= 0 || syy <= 0 || !Number.isFinite(sxy)) return null;
  const r = sxy / Math.sqrt(sxx * syy);
  return Number.isFinite(r) ? Math.max(-1, Math.min(1, r)) : null;
}

function validateSquareSym(mat: unknown, label: string): Result<{ n: number }> {
  if (!Array.isArray(mat) || mat.length < 4) {
    return { ok: false, error: `${label}: require at least a 4×4 matrix.` };
  }
  const n = mat.length;
  for (let i = 0; i < n; i++) {
    const row = mat[i];
    if (!Array.isArray(row) || row.length !== n) {
      return { ok: false, error: `${label}: row ${i + 1} must have ${n} entries.` };
    }
    for (let j = 0; j < n; j++) {
      if (typeof row[j] !== "number" || !Number.isFinite(row[j])) {
        return { ok: false, error: `${label}: non-finite entry at (${i + 1}, ${j + 1}).` };
      }
    }
  }
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (Math.abs(mat[i][j] - mat[j][i]) > 1e-6 * Math.max(1, Math.abs(mat[i][j]), Math.abs(mat[j][i]))) {
        return { ok: false, error: `${label}: matrix must be symmetric.` };
      }
    }
  }
  return finiteOk({ ok: true, n });
}

export function computeMantelPartialThreeMatrix(input: {
  matrixA: number[][];
  matrixB: number[][];
  matrixC: number[][];
}): Result<PartialMantelResult> {
  const va = validateSquareSym(input?.matrixA, "Matrix A");
  if (!va.ok) return va;
  const vb = validateSquareSym(input?.matrixB, "Matrix B");
  if (!vb.ok) return vb;
  const vc = validateSquareSym(input?.matrixC, "Matrix C");
  if (!vc.ok) return vc;
  if (va.n !== vb.n || va.n !== vc.n) {
    return { ok: false, error: `All 3 matrices must share dimension n (got ${va.n}, ${vb.n}, ${vc.n}).` };
  }
  const a = upperTriangle(input.matrixA);
  const b = upperTriangle(input.matrixB);
  const c = upperTriangle(input.matrixC);
  const rAb = pearsonR(a, b);
  const rAc = pearsonR(a, c);
  const rBc = pearsonR(b, c);
  if (rAb === null || rAc === null || rBc === null) {
    return { ok: false, error: "Off-diagonal entries must have non-zero variance in all 3 matrices." };
  }
  const denom = Math.sqrt(Math.max(0, 1 - rAc * rAc) * Math.max(0, 1 - rBc * rBc));
  if (denom < 1e-12) {
    return { ok: false, error: "Partial correlation denominator is zero (A or B is collinear with C)." };
  }
  const rPartial = Math.max(-1, Math.min(1, (rAb - rAc * rBc) / denom));
  const pairs = a.length;
  const df = pairs - 3;
  const tStat = Math.abs(rPartial) >= 1 - 1e-15 ? Math.sign(rPartial) * Infinity : rPartial * Math.sqrt(df / (1 - rPartial * rPartial));
  const pValue = Number.isFinite(tStat) ? 2 * (1 - centralTCdf(Math.abs(tStat), df)) : 0;

  const tableData: TableData = {
    columns: ["Partial Mantel Metric", "Value", "Note"],
    rows: [
      ["Matrix Size / Pairs", `${va.n} × ${va.n}`, `${pairs} upper-triangle pairs`],
      ["Pairwise r(A,B)", rAb.toFixed(4), "Zero-order Mantel"],
      ["Pairwise r(A,C) / r(B,C)", `${rAc.toFixed(4)} / ${rBc.toFixed(4)}`, "Covariate C links"],
      ["Partial r(A,B·C)", rPartial.toFixed(4), "Smouse-Long-Sokal"],
      ["Approx. t / p-value", `${Number.isFinite(tStat) ? tStat.toFixed(3) : "±Inf"} (df=${df})`, `p = ${pValue === 0 ? "<1e-300" : pValue < 0.0001 ? pValue.toExponential(2) : pValue.toFixed(4)}`],
    ],
  };

  return finiteOk({ ok: true, n: va.n, pairs, rAb, rAc, rBc, rPartial, tStat, df, pValue, tableData });
}
