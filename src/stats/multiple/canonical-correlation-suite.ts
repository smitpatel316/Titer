// Two-Block 2×2 Canonical Correlation Analysis (CCA) & Bartlett's Test (Roadmap S2-111).
import { centralChiSquareCdf } from "../distributions";
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseCcaRows(
  text: string,
): { ok: true; matrix: number[][]; colNames: [string, string, string, string] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) {
    return { ok: false, error: "Enter rows with 4 columns: X1, X2, Y1, Y2." };
  }
  let colNames: [string, string, string, string] = ["X1", "X2", "Y1", "Y2"];
  const matrix: number[][] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\s,;]+/).filter(Boolean);
    if (parts.length < 4) {
      return { ok: false, error: `Line ${i + 1}: expected 4 numeric columns (X1, X2, Y1, Y2).` };
    }
    const vals = parts.slice(0, 4).map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      if (i === 0 && matrix.length === 0) {
        colNames = [parts[0], parts[1], parts[2], parts[3]];
        continue;
      }
      return { ok: false, error: `Line ${i + 1}: all entries must be finite numbers.` };
    }
    matrix.push(vals as number[]);
  }
  if (matrix.length === 0) {
    return { ok: false, error: "No valid 4-column rows found." };
  }
  return { ok: true, matrix, colNames };
}

function standardize(col: number[]): number[] | null {
  const n = col.length;
  const mean = col.reduce((s, v) => s + v, 0) / n;
  const ss = col.reduce((s, v) => s + (v - mean) * (v - mean), 0);
  if (!(ss > 1e-12)) return null;
  const sd = Math.sqrt(ss / (n - 1));
  return col.map((v) => (v - mean) / sd);
}

function corr(a: number[], b: number[]): number {
  const n = a.length;
  let s = 0;
  for (let i = 0; i < n; i++) s += a[i] * b[i];
  return s / (n - 1);
}

type Mat2 = [[number, number], [number, number]];

function inv2(M: Mat2): Mat2 | null {
  const det = M[0][0] * M[1][1] - M[0][1] * M[1][0];
  if (Math.abs(det) <= 1e-10) return null;
  return [
    [M[1][1] / det, -M[0][1] / det],
    [-M[1][0] / det, M[0][0] / det],
  ];
}

function mul2(A: Mat2, B: Mat2): Mat2 {
  return [
    [A[0][0] * B[0][0] + A[0][1] * B[1][0], A[0][0] * B[0][1] + A[0][1] * B[1][1]],
    [A[1][0] * B[0][0] + A[1][1] * B[1][0], A[1][0] * B[0][1] + A[1][1] * B[1][1]],
  ];
}

function matVec2(A: Mat2, v: [number, number]): [number, number] {
  return [A[0][0] * v[0] + A[0][1] * v[1], A[1][0] * v[0] + A[1][1] * v[1]];
}

function quadForm2(v: [number, number], M: Mat2): number {
  const mv = matVec2(M, v);
  return v[0] * mv[0] + v[1] * mv[1];
}

export type CcaResult =
  | {
      ok: true;
      n: number;
      rho1: number;
      rho2: number;
      weightsX1: [number, number];
      weightsY1: [number, number];
      wilksLambda: number;
      chiSq: number;
      df: number;
      pValue: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function fitCanonicalCorrelation(
  matrix: number[][],
  colNames: [string, string, string, string] = ["X1", "X2", "Y1", "Y2"],
): CcaResult {
  const n = matrix.length;
  if (n < 8) {
    return { ok: false, error: "At least 8 observations are required." };
  }
  const cols = [0, 1, 2, 3].map((j) => matrix.map((r) => r[j]));
  const std = cols.map(standardize);
  if (std.some((c) => c === null)) {
    return { ok: false, error: "All four variables must have non-zero variance." };
  }
  const [x1, x2, y1, y2] = std as number[][];

  const Rxx: Mat2 = [
    [1, corr(x1, x2)],
    [corr(x1, x2), 1],
  ];
  const Ryy: Mat2 = [
    [1, corr(y1, y2)],
    [corr(y1, y2), 1],
  ];
  const Rxy: Mat2 = [
    [corr(x1, y1), corr(x1, y2)],
    [corr(x2, y1), corr(x2, y2)],
  ];
  const Ryx: Mat2 = [
    [Rxy[0][0], Rxy[1][0]],
    [Rxy[0][1], Rxy[1][1]],
  ];

  const invRxx = inv2(Rxx);
  const invRyy = inv2(Ryy);
  if (!invRxx || !invRyy) {
    return { ok: false, error: "Collinear predictors or outcomes (singular correlation block)." };
  }

  const M = mul2(mul2(invRxx, Rxy), mul2(invRyy, Ryx));
  const trace = M[0][0] + M[1][1];
  const det = M[0][0] * M[1][1] - M[0][1] * M[1][0];
  const disc = Math.sqrt(Math.max(0, trace * trace - 4 * det));
  const lam1 = Math.max(0, Math.min(1, 0.5 * (trace + disc)));
  const lam2 = Math.max(0, Math.min(1, 0.5 * (trace - disc)));
  const rho1 = Math.sqrt(lam1);
  const rho2 = Math.sqrt(lam2);

  // Eigenvector of M for lam1
  let rawA: [number, number];
  if (Math.abs(M[0][1]) >= Math.abs(M[1][0])) {
    rawA = Math.abs(M[0][1]) > 1e-12 ? [M[0][1], lam1 - M[0][0]] : [1, 0];
  } else {
    rawA = [lam1 - M[1][1], M[1][0]];
  }
  if (Math.hypot(rawA[0], rawA[1]) <= 1e-12) rawA = [1, 0];
  const normA = Math.sqrt(Math.max(1e-15, quadForm2(rawA, Rxx)));
  const weightsX1: [number, number] = [rawA[0] / normA, rawA[1] / normA];

  let weightsY1: [number, number] = [1, 0];
  if (rho1 > 1e-8) {
    const rawB = matVec2(mul2(invRyy, Ryx), weightsX1);
    const normB = Math.sqrt(Math.max(1e-15, quadForm2(rawB, Ryy)));
    weightsY1 = [rawB[0] / normB, rawB[1] / normB];
  }

  const wilksLambda = Math.max(0, Math.min(1, (1 - lam1) * (1 - lam2)));
  const df = 4;
  const chiSq = Math.max(0, -(n - 1 - (2 + 2 + 1) / 2) * Math.log(Math.max(1e-15, wilksLambda)));
  const pValue = Math.max(0, Math.min(1, 1 - centralChiSquareCdf(chiSq, df)));
  const fmtP = pValue < 1e-4 && pValue > 0 ? pValue.toExponential(2) : pValue.toFixed(4);

  const tableData: TableData = {
    columns: ["Metric", "Estimate", "Notes"],
    rows: [
      ["Canonical r₁", rho1.toFixed(4), `r₁² = ${(lam1 * 100).toFixed(1)}%`],
      ["Canonical r₂", rho2.toFixed(4), `r₂² = ${(lam2 * 100).toFixed(1)}%`],
      ["Wilks' Λ", wilksLambda.toFixed(4), `χ²(${df}) = ${chiSq.toFixed(2)}, p = ${fmtP}`],
      [`U₁ (${colNames[0]}, ${colNames[1]})`, `${weightsX1[0].toFixed(3)}, ${weightsX1[1].toFixed(3)}`, "X canonical weights"],
      [`V₁ (${colNames[2]}, ${colNames[3]})`, `${weightsY1[0].toFixed(3)}, ${weightsY1[1].toFixed(3)}`, "Y canonical weights"],
    ],
  };

  return {
    ok: true,
    n,
    rho1,
    rho2,
    weightsX1,
    weightsY1,
    wilksLambda,
    chiSq,
    df,
    pValue,
    tableData,
  };
}
