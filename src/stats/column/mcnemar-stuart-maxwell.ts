// kxk Stuart-Maxwell & Bhapkar Marginal Homogeneity + Exact 2x2 McNemar Mid-P (Roadmap S2-165).
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseSquareMatrixText(text: string): { ok: true; matrix: number[][]; labels?: string[] } | { ok: false; error: string } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return { ok: false, error: "Enter a square k×k matrix (k >= 2)." };
  let labels: string[] | undefined;
  const matrix: number[][] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\t;\s]+/).map((p) => p.trim()).filter(Boolean);
    if (i === 0 && !/^-?\d/.test(parts[0] ?? "") && /[a-zA-Z]/.test(parts[0] ?? "") && !/^(nan|inf)/i.test(parts[0] ?? "")) {
      labels = parts; continue;
    }
    const row: number[] = [];
    for (let j = 0; j < parts.length; j++) {
      const v = parseStrictFinite(parts[j]);
      if (v === null || !Number.isInteger(v) || v < 0) return { ok: false, error: `Row ${i + 1}, col ${j + 1} must be a non-negative integer.` };
      row.push(v);
    }
    matrix.push(row);
  }
  const k = matrix.length;
  if (k < 2 || matrix.some((r) => r.length !== k)) return { ok: false, error: `Matrix must be square k×k (got ${k} rows).` };
  return { ok: true, matrix, labels };
}

function logGamma(z: number): number {
  const p = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  let x = 0.99999999999980993; const zm = z - 1;
  for (let i = 0; i < p.length; i++) x += p[i] / (zm + i + 1);
  const t = zm + p.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (zm + 0.5) * Math.log(t) - t + Math.log(x);
}

function chi2UpperP(x: number, df: number): number {
  if (x <= 0) return 1;
  const a = df / 2;
  const z = x / 2;
  if (z < a + 1) {
    let sum = 1 / a; let term = sum;
    for (let n = 1; n < 200; n++) { term *= z / (a + n); sum += term; if (Math.abs(term) < Math.abs(sum) * 1e-13) break; }
    return Math.max(0, Math.min(1, 1 - sum * Math.exp(-z + a * Math.log(z) - logGamma(a))));
  }
  let b = z + 1 - a; let c = 1e30; let d = 1 / b; let h = d;
  for (let i = 1; i < 200; i++) {
    const an = -i * (i - a); b += 2;
    d = an * d + b; if (Math.abs(d) < 1e-30) d = 1e-30;
    c = b + an / c; if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d; const del = d * c; h *= del;
    if (Math.abs(del - 1) < 1e-13) break;
  }
  return Math.max(0, Math.min(1, h * Math.exp(-z + a * Math.log(z) - logGamma(a))));
}

function solveLinear(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    if (Math.abs(M[piv][col]) < 1e-12) return null;
    [M[col], M[piv]] = [M[piv], M[col]];
    const div = M[col][col];
    for (let j = col; j <= n; j++) M[col][j] /= div;
    for (let r = 0; r < n; r++) if (r !== col) {
      const f = M[r][col];
      for (let j = col; j <= n; j++) M[r][j] -= f * M[col][j];
    }
  }
  return M.map((r) => r[n]);
}

function exactMcNemarMidP(b: number, c: number): number {
  const n = b + c;
  if (n === 0) return 1;
  const kObs = Math.min(b, c);
  const logFact = new Array<number>(n + 1).fill(0);
  for (let i = 2; i <= n; i++) logFact[i] = logFact[i - 1] + Math.log(i);
  const pmf = (k: number) => Math.exp(logFact[n] - logFact[k] - logFact[n - k] - n * Math.LN2);
  let tail = 0;
  for (let k = 0; k < kObs; k++) tail += pmf(k);
  const pObs = pmf(kObs);
  return Math.min(1, 2 * (tail + 0.5 * pObs));
}

export type StuartMaxwellResult =
  | {
      ok: true;
      k: number;
      nTotal: number;
      df: number;
      stuartMaxwellQ: number;
      pValue: number;
      bhapkarW: number;
      bhapkarP: number;
      mcnemarMidP: number | null;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeStuartMaxwell(input: { matrix: number[][]; labels?: string[] }): StuartMaxwellResult {
  const { matrix } = input;
  if (!Array.isArray(matrix) || matrix.length < 2) return { ok: false, error: "Provide a square k×k matrix (k >= 2)." };
  const k = matrix.length;
  if (matrix.some((r) => !Array.isArray(r) || r.length !== k || !r.every((v) => Number.isInteger(v) && v >= 0))) {
    return { ok: false, error: "Matrix must be square k×k with non-negative integer counts." };
  }
  const R = new Array<number>(k).fill(0);
  const C = new Array<number>(k).fill(0);
  let nTotal = 0;
  let offDiag = 0;
  for (let i = 0; i < k; i++) {
    for (let j = 0; j < k; j++) {
      R[i] += matrix[i][j];
      C[j] += matrix[i][j];
      nTotal += matrix[i][j];
      if (i !== j) offDiag += matrix[i][j];
    }
  }
  if (offDiag === 0) return { ok: false, error: "Off-diagonal counts are all zero; marginal differences are degenerate." };

  const df = k - 1;
  const d = Array.from({ length: df }, (_, i) => R[i] - C[i]);
  const V: number[][] = Array.from({ length: df }, (_, i) =>
    Array.from({ length: df }, (_, j) => (i === j ? R[i] + C[i] - 2 * matrix[i][i] : -(matrix[i][j] + matrix[j][i]))),
  );
  const x = solveLinear(V, d);
  if (!x) return { ok: false, error: "Marginal covariance matrix is singular." };
  const stuartMaxwellQ = Math.max(0, d.reduce((a, di, i) => a + di * x[i], 0));
  const pValue = chi2UpperP(stuartMaxwellQ, df);
  const bhapkarW = stuartMaxwellQ < nTotal ? stuartMaxwellQ / (1 - stuartMaxwellQ / nTotal) : Infinity;
  const bhapkarP = Number.isFinite(bhapkarW) ? chi2UpperP(bhapkarW, df) : 0;
  const mcnemarMidP = k === 2 ? exactMcNemarMidP(matrix[0][1], matrix[1][0]) : null;

  return {
    ok: true,
    k,
    nTotal,
    df,
    stuartMaxwellQ,
    pValue,
    bhapkarW,
    bhapkarP,
    mcnemarMidP,
    tableData: {
      columns: ["Test", "Statistic", "p-value", "Detail"],
      rows: [
        ["Stuart–Maxwell Q", stuartMaxwellQ.toFixed(4), pValue < 0.0001 ? "<0.0001" : pValue.toFixed(4), `df = ${df}, N = ${nTotal}`],
        ["Bhapkar W", Number.isFinite(bhapkarW) ? bhapkarW.toFixed(4) : "∞", bhapkarP < 0.0001 ? "<0.0001" : bhapkarP.toFixed(4), "Wald marginal"],
        ...(mcnemarMidP !== null ? [["Exact McNemar mid-p", `${matrix[0][1]} vs ${matrix[1][0]}`, mcnemarMidP < 0.0001 ? "<0.0001" : mcnemarMidP.toFixed(4), "2×2 exact"]] : []),
      ],
    },
  };
}
