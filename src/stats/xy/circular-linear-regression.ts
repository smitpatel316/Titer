// Mardia (1976) Circular–Linear Correlation & Trigonometric Regression (Roadmap S2-102).
import { centralFCdf } from "../distributions";
import type { TableData } from "../../store/types";

export type AngleUnit = "deg" | "rad";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseCircularLinearRows(
  text: string,
): { ok: true; pairs: { angle: number; y: number }[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) {
    return { ok: false, error: "Enter rows as: angle, y." };
  }
  const pairs: { angle: number; y: number }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\s,;]+/).filter(Boolean);
    if (parts.length < 2) {
      if (i === 0 && /[a-zA-Z]/.test(lines[i])) continue;
      return { ok: false, error: `Line ${i + 1}: expected "angle, y".` };
    }
    const a = parseStrictFinite(parts[0]);
    const y = parseStrictFinite(parts[1]);
    if (a === null || y === null) {
      if (i === 0 && /[a-zA-Z]/.test(lines[i])) continue;
      return { ok: false, error: `Line ${i + 1}: invalid numeric value.` };
    }
    pairs.push({ angle: a, y });
  }
  if (pairs.length === 0) {
    return { ok: false, error: "No valid angle, y rows found." };
  }
  return { ok: true, pairs };
}

function pearson(a: number[], b: number[]): number {
  const n = a.length;
  const ma = a.reduce((s, v) => s + v, 0) / n;
  const mb = b.reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    const xa = a[i] - ma;
    const xb = b[i] - mb;
    num += xa * xb;
    da += xa * xa;
    db += xb * xb;
  }
  const denom = Math.sqrt(da * db);
  return denom > 0 ? num / denom : 0;
}

function solve3x3(A: number[][], b: number[]): number[] | null {
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < 3; col++) {
    let pivotRow = col;
    for (let r = col + 1; r < 3; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivotRow][col])) pivotRow = r;
    }
    if (Math.abs(M[pivotRow][col]) < 1e-12) return null;
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }
    const piv = M[col][col];
    for (let c = col; c < 4; c++) M[col][c] /= piv;
    for (let r = 0; r < 3; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let c = col; c < 4; c++) M[r][c] -= factor * M[col][c];
    }
  }
  return [M[0][3], M[1][3], M[2][3]];
}

export type CircularLinearResult =
  | {
      ok: true;
      n: number;
      unit: AngleUnit;
      r: number;
      r2: number;
      b0: number;
      b1: number;
      b2: number;
      amplitude: number;
      acrophaseRad: number;
      acrophaseDeg: number;
      fStat: number;
      pValue: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function fitCircularLinear(
  pairs: { angle: number; y: number }[],
  unit: AngleUnit = "deg",
): CircularLinearResult {
  const n = pairs.length;
  if (n < 5) {
    return { ok: false, error: "At least 5 (angle, y) observations are required." };
  }
  const cosT: number[] = [];
  const sinT: number[] = [];
  const y: number[] = [];
  for (const p of pairs) {
    if (!Number.isFinite(p.angle) || !Number.isFinite(p.y)) {
      return { ok: false, error: "All angles and responses must be finite numbers." };
    }
    const theta = unit === "deg" ? (p.angle * Math.PI) / 180 : p.angle;
    cosT.push(Math.cos(theta));
    sinT.push(Math.sin(theta));
    y.push(p.y);
  }

  const yMean = y.reduce((s, v) => s + v, 0) / n;
  const ssTot = y.reduce((s, v) => s + (v - yMean) * (v - yMean), 0);
  if (!(ssTot > 1e-12)) {
    return { ok: false, error: "Response variable y must have non-zero variance." };
  }

  const rcs = pearson(cosT, sinT);
  if (1 - rcs * rcs <= 1e-12) {
    return { ok: false, error: "Angles are degenerate (singular cos/sin design matrix)." };
  }
  const rxc = pearson(y, cosT);
  const rxs = pearson(y, sinT);
  const r2 = Math.max(0, Math.min(1, (rxc * rxc + rxs * rxs - 2 * rxc * rxs * rcs) / (1 - rcs * rcs)));
  const r = Math.sqrt(r2);

  // Exact OLS normal equations: y = b0 + b1*cos(theta) + b2*sin(theta)
  const A = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  const rhs = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const row = [1, cosT[i], sinT[i]];
    for (let j = 0; j < 3; j++) {
      rhs[j] += row[j] * y[i];
      for (let k = 0; k < 3; k++) A[j][k] += row[j] * row[k];
    }
  }
  const beta = solve3x3(A, rhs);
  if (!beta) {
    return { ok: false, error: "Design matrix is singular." };
  }
  const [b0, b1, b2] = beta;
  const amplitude = Math.hypot(b1, b2);
  const acrophaseRad = (Math.atan2(b2, b1) + 2 * Math.PI) % (2 * Math.PI);
  const acrophaseDeg = (acrophaseRad * 180) / Math.PI;

  const df1 = 2;
  const df2 = n - 3;
  const oneMinusR2 = Math.max(0, 1 - r2);
  const fStat = oneMinusR2 <= 1e-15 ? Infinity : (r2 / df1) / (oneMinusR2 / df2);
  const pValue = Number.isFinite(fStat)
    ? Math.max(0, Math.min(1, 1 - centralFCdf(fStat, df1, df2)))
    : 0;
  const fmtP = pValue < 1e-4 && pValue > 0 ? pValue.toExponential(2) : pValue.toFixed(4);

  const tableData: TableData = {
    columns: ["Metric", "Estimate", "Notes"],
    rows: [
      ["Mardia r", r.toFixed(4), `R² = ${(r2 * 100).toFixed(2)}%`],
      ["Mesor (b₀)", b0.toFixed(4), "Intercept"],
      ["cos coef (b₁)", b1.toFixed(4), "b₁ · cos(θ)"],
      ["sin coef (b₂)", b2.toFixed(4), "b₂ · sin(θ)"],
      ["Amplitude", amplitude.toFixed(4), "√(b₁² + b₂²)"],
      ["Acrophase", `${acrophaseDeg.toFixed(2)}°`, `${acrophaseRad.toFixed(4)} rad`],
      ["F-test", Number.isFinite(fStat) ? fStat.toFixed(3) : "Inf", `p = ${fmtP} (df=${df1},${df2})`],
    ],
  };

  return {
    ok: true,
    n,
    unit,
    r,
    r2,
    b0,
    b1,
    b2,
    amplitude,
    acrophaseRad,
    acrophaseDeg,
    fStat,
    pValue,
    tableData,
  };
}
