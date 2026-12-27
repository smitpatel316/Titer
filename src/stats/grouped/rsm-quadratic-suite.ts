// 2-Factor RSM Quadratic Response Surface Optimization (Roadmap S2-79).
import { centralFCdf, centralTCdf } from "../distributions";
import type { TableData } from "../../store/types";

export interface RsmRun {
  x1: number;
  x2: number;
  y: number;
}

export interface RsmTermRow {
  term: string;
  estimate: number;
  se: number;
  tStat: number;
  pValue: number;
  significant: boolean;
}

export type StationaryType = "maximum" | "minimum" | "saddle" | "ridge";

export interface RsmQuadraticSuccess {
  ok: true;
  n: number;
  dfReg: 5;
  dfRes: number;
  r2: number;
  r2Adj: number;
  fModel: number;
  pModel: number;
  dfPureError: number;
  dfLackOfFit: number;
  fLackOfFit: number | null;
  pLackOfFit: number | null;
  stationaryType: StationaryType;
  x1Star: number | null;
  x2Star: number | null;
  yStar: number | null;
  eigenvalues: [number, number];
  terms: RsmTermRow[];
  tableData: TableData;
}

export interface RsmQuadraticError {
  ok: false;
  error: string;
}

export type RsmQuadraticResult = RsmQuadraticSuccess | RsmQuadraticError;

function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function invertMatrix(mat: number[][]): number[][] | null {
  const n = mat.length;
  // Symmetric diagonal equilibration: factor scales (e.g. x ~ 1e-7) make
  // X'X entries span ~14 orders of magnitude and an absolute pivot
  // threshold would call a perfectly good design singular.
  const scale = mat.map((row, i) => {
    const d = Math.abs(row[i]);
    return d > 0 ? 1 / Math.sqrt(d) : 1;
  });
  const scaled = mat.map((row, i) => row.map((v, j) => v * scale[i] * scale[j]));
  const invScaled = invertMatrixRaw(scaled);
  if (invScaled === null) return null;
  return invScaled.map((row, i) => row.map((v, j) => v * scale[i] * scale[j]));
}

function invertMatrixRaw(mat: number[][]): number[][] | null {
  const n = mat.length;
  const aug = mat.map((row, i) => [
    ...row,
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);
  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let pivotAbs = Math.abs(aug[col][col]);
    for (let r = col + 1; r < n; r++) {
      const cand = Math.abs(aug[r][col]);
      if (cand > pivotAbs) {
        pivotAbs = cand;
        pivotRow = r;
      }
    }
    if (pivotAbs < 1e-12) return null;
    if (pivotRow !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivotRow];
      aug[pivotRow] = tmp;
    }
    const pivot = aug[col][col];
    for (let c = 0; c < 2 * n; c++) aug[col][c] /= pivot;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = aug[r][col];
      for (let c = 0; c < 2 * n; c++) aug[r][c] -= factor * aug[col][c];
    }
  }
  return aug.map((row) => row.slice(n));
}

export function parseRsmRuns(
  text: string,
): { ok: true; runs: RsmRun[]; factorNames: [string, string] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 7) {
    return { ok: false, error: "Enter at least 7 experimental runs (x1, x2, y)." };
  }

  let start = 0;
  let factorNames: [string, string] = ["X1", "X2"];
  const first = lines[0].split(/[,\t;\s]+/);
  if (first.every((t) => parseStrictFinite(t) === null)) {
    if (first.length !== 3) {
      return { ok: false, error: "Header must have 3 columns (X1, X2, Y)." };
    }
    factorNames = [first[0] || "X1", first[1] || "X2"];
    start = 1;
  }

  const dataLines = lines.slice(start);
  if (dataLines.length < 7) {
    return { ok: false, error: "Enter at least 7 numeric data rows (x1, x2, y)." };
  }

  const runs: RsmRun[] = [];
  for (let i = 0; i < dataLines.length; i++) {
    const tokens = dataLines[i].split(/[,\t;\s]+/);
    if (tokens.length !== 3) {
      return { ok: false, error: `Row ${i + 1} expected 3 columns (x1, x2, y), got ${tokens.length}.` };
    }
    const x1 = parseStrictFinite(tokens[0]);
    const x2 = parseStrictFinite(tokens[1]);
    const y = parseStrictFinite(tokens[2]);
    if (x1 === null || x2 === null || y === null) {
      return { ok: false, error: `Row ${i + 1} contains an invalid numeric value.` };
    }
    runs.push({ x1, x2, y });
  }
  return { ok: true, runs, factorNames };
}

export function fitRsmQuadratic(input: {
  runs: RsmRun[];
  factorNames?: [string, string];
  alpha?: number;
}): RsmQuadraticResult {
  const { runs, factorNames = ["X1", "X2"], alpha = 0.05 } = input;
  if (!Array.isArray(runs) || runs.length < 7) {
    return { ok: false, error: "At least 7 runs are required to fit a 6-term quadratic surface." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Alpha must be strictly between 0 and 1." };
  }
  for (let i = 0; i < runs.length; i++) {
    const r = runs[i];
    if (!Number.isFinite(r.x1) || !Number.isFinite(r.x2) || !Number.isFinite(r.y)) {
      return { ok: false, error: `Row ${i + 1} contains non-finite values.` };
    }
  }

  const n = runs.length;
  const p = 6;
  const X = runs.map((r) => [1, r.x1, r.x2, r.x1 * r.x1, r.x2 * r.x2, r.x1 * r.x2]);
  const XtX = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const Xty = new Array<number>(p).fill(0);

  for (let i = 0; i < n; i++) {
    const row = X[i];
    const yi = runs[i].y;
    for (let j = 0; j < p; j++) {
      Xty[j] += row[j] * yi;
      for (let k = 0; k < p; k++) XtX[j][k] += row[j] * row[k];
    }
  }

  const invXtX = invertMatrix(XtX);
  if (invXtX === null) {
    return {
      ok: false,
      error: "Design matrix is singular; include axial/interior points to estimate quadratic terms.",
    };
  }

  const beta = new Array<number>(p).fill(0);
  for (let j = 0; j < p; j++) {
    for (let k = 0; k < p; k++) beta[j] += invXtX[j][k] * Xty[k];
  }

  const yMean = runs.reduce((acc, r) => acc + r.y, 0) / n;
  let ssRes = 0;
  let ssTot = 0;
  for (let i = 0; i < n; i++) {
    let pred = 0;
    for (let j = 0; j < p; j++) pred += X[i][j] * beta[j];
    const resid = runs[i].y - pred;
    ssRes += resid * resid;
    ssTot += (runs[i].y - yMean) ** 2;
  }

  const dfReg = 5;
  const dfRes = n - p;
  const msRes = ssRes / dfRes;
  const ssReg = Math.max(0, ssTot - ssRes);
  const r2 = ssTot > 0 ? Math.min(1, Math.max(0, 1 - ssRes / ssTot)) : 1;
  const r2Adj = ssTot > 0 ? 1 - (1 - r2) * ((n - 1) / dfRes) : 1;

  let fModel = 0;
  let pModel = 1;
  if (msRes === 0) {
    fModel = ssReg > 0 ? Infinity : 0;
    pModel = ssReg > 0 ? 0 : 1;
  } else {
    fModel = ssReg / dfReg / msRes;
    pModel = Math.min(1, Math.max(0, 1 - centralFCdf(fModel, dfReg, dfRes)));
  }

  const [f1, f2] = factorNames;
  const labels = ["Intercept", f1, f2, `${f1}²`, `${f2}²`, `${f1}×${f2}`];
  const terms: RsmTermRow[] = labels.map((term, j) => {
    const se = Math.sqrt(Math.max(0, msRes * invXtX[j][j]));
    const tStat =
      se > 0 ? beta[j] / se : beta[j] !== 0 ? Math.sign(beta[j]) * 1e12 : 0;
    const pValue =
      se > 0
        ? Math.min(1, Math.max(0, 2 * (1 - centralTCdf(Math.abs(tStat), dfRes))))
        : beta[j] !== 0
          ? 0
          : 1;
    return {
      term,
      estimate: beta[j],
      se,
      tStat,
      pValue,
      significant: pValue < alpha,
    };
  });

  // Pure error & lack-of-fit from exact replicated design points
  const groups = new Map<string, number[]>();
  for (const r of runs) {
    const key = `${r.x1}|${r.x2}`;
    const bucket = groups.get(key);
    if (bucket) bucket.push(r.y);
    else groups.set(key, [r.y]);
  }
  let ssPe = 0;
  let dfPureError = 0;
  for (const vals of groups.values()) {
    if (vals.length > 1) {
      const m = vals.reduce((a, b) => a + b, 0) / vals.length;
      ssPe += vals.reduce((a, v) => a + (v - m) ** 2, 0);
      dfPureError += vals.length - 1;
    }
  }
  const dfLackOfFit = dfRes - dfPureError;
  const ssLof = Math.max(0, ssRes - ssPe);
  let fLackOfFit: number | null = null;
  let pLackOfFit: number | null = null;
  if (dfPureError >= 1 && dfLackOfFit >= 1) {
    const msPe = ssPe / dfPureError;
    const msLof = ssLof / dfLackOfFit;
    if (msPe === 0) {
      fLackOfFit = msLof > 0 ? Infinity : 0;
      pLackOfFit = msLof > 0 ? 0 : 1;
    } else {
      fLackOfFit = msLof / msPe;
      pLackOfFit = Math.min(1, Math.max(0, 1 - centralFCdf(fLackOfFit, dfLackOfFit, dfPureError)));
    }
  }

  // Stationary point & Hessian eigenvalue classification
  const b1 = beta[1];
  const b2 = beta[2];
  const b11 = beta[3];
  const b22 = beta[4];
  const b12 = beta[5];
  const detB = b11 * b22 - 0.25 * b12 * b12;
  const tr = b11 + b22;
  const disc = Math.sqrt(Math.max(0, (b11 - b22) ** 2 + b12 ** 2));
  const eigenvalues: [number, number] = [0.5 * (tr + disc), 0.5 * (tr - disc)];

  let stationaryType: StationaryType = "ridge";
  let x1Star: number | null = null;
  let x2Star: number | null = null;
  let yStar: number | null = null;
  if (detB !== 0) {
    x1Star = -(b22 * b1 - 0.5 * b12 * b2) / (2 * detB);
    x2Star = -(-0.5 * b12 * b1 + b11 * b2) / (2 * detB);
    yStar =
      beta[0] +
      b1 * x1Star +
      b2 * x2Star +
      b11 * x1Star * x1Star +
      b22 * x2Star * x2Star +
      b12 * x1Star * x2Star;
    if (eigenvalues[0] < 0 && eigenvalues[1] < 0) {
      stationaryType = "maximum";
    } else if (eigenvalues[0] > 0 && eigenvalues[1] > 0) {
      stationaryType = "minimum";
    } else {
      stationaryType = "saddle";
    }
  }

  const fmtP = (pv: number | null) =>
    pv === null ? "—" : pv < 1e-4 && pv > 0 ? pv.toExponential(2) : pv.toFixed(4);
  const rows: (string | null)[][] = terms.map((t) => [
    t.term,
    t.estimate.toFixed(4),
    t.se.toFixed(4),
    Number.isFinite(t.tStat) ? t.tStat.toFixed(3) : "Inf",
    fmtP(t.pValue),
    t.significant ? "Yes" : "No",
  ]);
  if (x1Star !== null && x2Star !== null && yStar !== null) {
    rows.push([
      `Stationary Point (${stationaryType})`,
      yStar.toFixed(3),
      `(${x1Star.toFixed(3)}, ${x2Star.toFixed(3)})`,
      "—",
      "—",
      "—",
    ]);
  }
  if (pLackOfFit !== null) {
    rows.push([
      "Lack-of-Fit",
      fLackOfFit !== null && Number.isFinite(fLackOfFit) ? fLackOfFit.toFixed(3) : "Inf",
      `df=${dfLackOfFit},${dfPureError}`,
      "—",
      fmtP(pLackOfFit),
      pLackOfFit < alpha ? "Yes" : "No",
    ]);
  }

  return {
    ok: true,
    n,
    dfReg,
    dfRes,
    r2,
    r2Adj,
    fModel,
    pModel,
    dfPureError,
    dfLackOfFit,
    fLackOfFit,
    pLackOfFit,
    stationaryType,
    x1Star,
    x2Star,
    yStar,
    eigenvalues,
    terms,
    tableData: {
      columns: ["Term", "Estimate", "SE", "t-stat", "p-value", "Significant"],
      rows,
    },
  };
}
