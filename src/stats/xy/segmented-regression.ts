// Segmented (Piecewise / Broken-Stick) Linear Regression (Roadmap S2-81).
import { centralFCdf, centralFQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export interface XYPoint {
  x: number;
  y: number;
}

export interface SegmentedRegressionSuccess {
  ok: true;
  n: number;
  breakpoint: number;
  breakpointCiLow: number;
  breakpointCiHigh: number;
  intercept: number;
  slope1: number;
  slope2: number;
  slopeChange: number;
  yAtBreakpoint: number;
  sseSegmented: number;
  sseLinear: number;
  r2Segmented: number;
  r2Linear: number;
  fStat: number;
  pBreakpoint: number;
  aiccLinear: number;
  aiccSegmented: number;
  deltaAicc: number;
  preferredModel: "segmented" | "linear";
  tableData: TableData;
}

export interface SegmentedRegressionError {
  ok: false;
  error: string;
}

export type SegmentedRegressionResult = SegmentedRegressionSuccess | SegmentedRegressionError;

function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function solve3x3(A: number[][], b: number[]): number[] | null {
  // Column scaling so the pivot test is scale-free: raw XtX entries span
  // the units of x (e.g. x ~ 1e-8 makes an unscaled pivot look singular).
  const colScale = [0, 1, 2].map((j) => Math.max(...A.map((row) => Math.abs(row[j]))));
  if (colScale.some((s) => s === 0)) return null;
  const m = A.map((row, i) => [...row.map((v, j) => v / colScale[j]), b[i]]);
  for (let col = 0; col < 3; col++) {
    let pivotRow = col;
    let pivotAbs = Math.abs(m[col][col]);
    for (let r = col + 1; r < 3; r++) {
      const cand = Math.abs(m[r][col]);
      if (cand > pivotAbs) {
        pivotAbs = cand;
        pivotRow = r;
      }
    }
    if (pivotAbs <= 1e-12) return null;
    if (pivotRow !== col) {
      const tmp = m[col];
      m[col] = m[pivotRow];
      m[pivotRow] = tmp;
    }
    const piv = m[col][col];
    for (let c = col; c < 4; c++) m[col][c] /= piv;
    for (let r = 0; r < 3; r++) {
      if (r === col) continue;
      const f = m[r][col];
      for (let c = col; c < 4; c++) m[r][c] -= f * m[col][c];
    }
  }
  return [m[0][3] / colScale[0], m[1][3] / colScale[1], m[2][3] / colScale[2]];
}

export function parseSegmentedPoints(
  text: string,
): { ok: true; points: XYPoint[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 7) {
    return { ok: false, error: "Enter at least 7 (X, Y) data points." };
  }

  let start = 0;
  const first = lines[0].split(/[,\t;\s]+/);
  if (first.every((t) => parseStrictFinite(t) === null)) {
    if (first.length !== 2) {
      return { ok: false, error: "Header must have 2 columns (X, Y)." };
    }
    start = 1;
  }

  const dataLines = lines.slice(start);
  if (dataLines.length < 7) {
    return { ok: false, error: "Enter at least 7 numeric (X, Y) data rows." };
  }

  const points: XYPoint[] = [];
  for (let i = 0; i < dataLines.length; i++) {
    const tokens = dataLines[i].split(/[,\t;\s]+/);
    if (tokens.length !== 2) {
      return { ok: false, error: `Row ${i + 1} expected 2 columns (X, Y), got ${tokens.length}.` };
    }
    const x = parseStrictFinite(tokens[0]);
    const y = parseStrictFinite(tokens[1]);
    if (x === null || y === null) {
      return { ok: false, error: `Row ${i + 1} contains an invalid numeric value.` };
    }
    points.push({ x, y });
  }
  return { ok: true, points };
}

export function fitSegmentedRegression(input: {
  points: XYPoint[];
  alpha?: number;
}): SegmentedRegressionResult {
  const { points, alpha = 0.05 } = input;
  if (!Array.isArray(points) || points.length < 7) {
    return { ok: false, error: "Segmented regression requires at least 7 points." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Alpha must be strictly between 0 and 1." };
  }
  for (let i = 0; i < points.length; i++) {
    if (!Number.isFinite(points[i].x) || !Number.isFinite(points[i].y)) {
      return { ok: false, error: `Point ${i + 1} contains non-finite values.` };
    }
  }

  const sorted = [...points].sort((a, b) => a.x - b.x);
  const n = sorted.length;
  const distinctX: number[] = [];
  for (const p of sorted) {
    if (distinctX.length === 0 || p.x !== distinctX[distinctX.length - 1]) {
      distinctX.push(p.x);
    }
  }
  if (distinctX.length < 4) {
    return { ok: false, error: "At least 4 distinct X values are required to identify a breakpoint." };
  }

  const span = sorted[n - 1].x - sorted[0].x;
  const lo = sorted[1].x + 1e-6 * span;
  const hi = sorted[n - 2].x - 1e-6 * span;
  if (hi <= lo) {
    return { ok: false, error: "Insufficient X spread to leave at least 2 points on each side of the breakpoint." };
  }

  const fitAtPsi = (psi: number) => {
    const XtX = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ];
    const Xty = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const x = sorted[i].x;
      const y = sorted[i].y;
      const h = x > psi ? x - psi : 0;
      const r0 = 1;
      const r1 = x;
      const r2 = h;
      XtX[0][0] += r0 * r0;
      XtX[0][1] += r0 * r1;
      XtX[0][2] += r0 * r2;
      XtX[1][1] += r1 * r1;
      XtX[1][2] += r1 * r2;
      XtX[2][2] += r2 * r2;
      Xty[0] += r0 * y;
      Xty[1] += r1 * y;
      Xty[2] += r2 * y;
    }
    XtX[1][0] = XtX[0][1];
    XtX[2][0] = XtX[0][2];
    XtX[2][1] = XtX[1][2];

    const beta = solve3x3(XtX, Xty);
    if (!beta) return null;
    let sse = 0;
    for (let i = 0; i < n; i++) {
      const x = sorted[i].x;
      const h = x > psi ? x - psi : 0;
      const pred = beta[0] + beta[1] * x + beta[2] * h;
      const e = sorted[i].y - pred;
      sse += e * e;
    }
    return { beta0: beta[0], beta1: beta[1], beta2: beta[2], sse };
  };

  // Candidate grid: 200 evenly spaced points + interior midpoints of distinct X values
  const gridSet: number[] = [];
  const steps = 200;
  for (let i = 0; i <= steps; i++) {
    gridSet.push(lo + ((hi - lo) * i) / steps);
  }
  for (let i = 0; i < distinctX.length - 1; i++) {
    const mid = 0.5 * (distinctX[i] + distinctX[i + 1]);
    if (mid >= lo && mid <= hi) gridSet.push(mid);
  }
  gridSet.sort((a, b) => a - b);

  const gridSse: number[] = new Array<number>(gridSet.length).fill(Infinity);
  let bestIdx = -1;
  let bestSse = Infinity;
  for (let i = 0; i < gridSet.length; i++) {
    const fit = fitAtPsi(gridSet[i]);
    if (fit) {
      gridSse[i] = fit.sse;
      if (fit.sse < bestSse) {
        bestSse = fit.sse;
        bestIdx = i;
      }
    }
  }
  if (bestIdx < 0) {
    return { ok: false, error: "Could not fit a non-singular segmented regression model." };
  }

  // Golden-section refinement around best grid point
  let a = gridSet[Math.max(0, bestIdx - 1)];
  let b = gridSet[Math.min(gridSet.length - 1, bestIdx + 1)];
  const phi = (Math.sqrt(5) - 1) / 2;
  let c = b - phi * (b - a);
  let d = a + phi * (b - a);
  let fc = fitAtPsi(c)?.sse ?? Infinity;
  let fd = fitAtPsi(d)?.sse ?? Infinity;
  for (let iter = 0; iter < 50; iter++) {
    if (fc <= fd) {
      b = d;
      d = c;
      fd = fc;
      c = b - phi * (b - a);
      fc = fitAtPsi(c)?.sse ?? Infinity;
    } else {
      a = c;
      c = d;
      fc = fd;
      d = a + phi * (b - a);
      fd = fitAtPsi(d)?.sse ?? Infinity;
    }
  }
  const psiRefined = 0.5 * (a + b);
  const refinedFit = fitAtPsi(psiRefined) ?? fitAtPsi(gridSet[bestIdx])!;
  const gridFit = fitAtPsi(gridSet[bestIdx])!;
  const useRefined = refinedFit.sse <= gridFit.sse;
  const breakpoint = useRefined ? psiRefined : gridSet[bestIdx];
  const finalFit = useRefined ? refinedFit : gridFit;

  const { beta0: intercept, beta1: slope1, beta2: slopeChange, sse: sseSegmented } = finalFit;
  const slope2 = slope1 + slopeChange;
  const yAtBreakpoint = intercept + slope1 * breakpoint;

  // Null simple OLS linear model
  const mx = sorted.reduce((acc, p) => acc + p.x, 0) / n;
  const my = sorted.reduce((acc, p) => acc + p.y, 0) / n;
  let sxx = 0;
  let sxy = 0;
  let ssTot = 0;
  for (const p of sorted) {
    const dx = p.x - mx;
    const dy = p.y - my;
    sxx += dx * dx;
    sxy += dx * dy;
    ssTot += dy * dy;
  }
  const linSlope = sxy / sxx;
  const linIntercept = my - linSlope * mx;
  let sseLinear = 0;
  for (const p of sorted) {
    const e = p.y - (linIntercept + linSlope * p.x);
    sseLinear += e * e;
  }

  const r2Linear = ssTot > 0 ? Math.min(1, Math.max(0, 1 - sseLinear / ssTot)) : 1;
  const r2Segmented = ssTot > 0 ? Math.min(1, Math.max(0, 1 - sseSegmented / ssTot)) : 1;

  const dfRes = n - 4;
  let fStat = 0;
  let pBreakpoint = 1;
  if (sseSegmented === 0) {
    fStat = sseLinear > 0 ? Infinity : 0;
    pBreakpoint = sseLinear > 0 ? 0 : 1;
  } else {
    fStat = Math.max(0, ((sseLinear - sseSegmented) / 2) / (sseSegmented / dfRes));
    pBreakpoint = Math.min(1, Math.max(0, 1 - centralFCdf(fStat, 2, dfRes)));
  }

  const kLin = 3;
  const kSeg = 5;
  const sseFloor = Math.max(ssTot * 1e-15, Number.MIN_VALUE);
  const aiccLinear =
    n * Math.log(Math.max(sseFloor, sseLinear) / n) +
    2 * kLin +
    (2 * kLin * (kLin + 1)) / (n - kLin - 1);
  const aiccSegmented =
    n * Math.log(Math.max(sseFloor, sseSegmented) / n) +
    2 * kSeg +
    (2 * kSeg * (kSeg + 1)) / (n - kSeg - 1);
  const deltaAicc = aiccLinear - aiccSegmented;
  // The breakpoint is unidentified under the linear null (Davies
  // problem), so the naive F(2, n-4) p-value is anti-conservative and
  // must not drive model choice; it is reported as descriptive only.
  // Preferred model follows the AICc difference, which penalizes the
  // extra parameters (incl. psi).
  const preferredModel: "segmented" | "linear" = deltaAicc > 2 ? "segmented" : "linear";

  // Inverted-F profile CI for breakpoint
  let breakpointCiLow = breakpoint;
  let breakpointCiHigh = breakpoint;
  if (sseSegmented > 0) {
    const thresh = sseSegmented * (1 + centralFQuantile(1 - alpha, 1, dfRes) / dfRes);
    let low = Infinity;
    let high = -Infinity;
    for (let i = 0; i < gridSet.length; i++) {
      if (gridSse[i] <= thresh) {
        if (gridSet[i] < low) low = gridSet[i];
        if (gridSet[i] > high) high = gridSet[i];
      }
    }
    if (Number.isFinite(low) && Number.isFinite(high)) {
      breakpointCiLow = Math.min(low, breakpoint);
      breakpointCiHigh = Math.max(high, breakpoint);
    }
  }

  const fmtP = pBreakpoint < 1e-4 && pBreakpoint > 0 ? pBreakpoint.toExponential(2) : pBreakpoint.toFixed(4);
  const tableData: TableData = {
    columns: ["Parameter", "Estimate", "Notes"],
    rows: [
      ["Breakpoint (ψ)", breakpoint.toFixed(4), `${((1 - alpha) * 100).toFixed(0)}% profile CI: [${breakpointCiLow.toFixed(3)}, ${breakpointCiHigh.toFixed(3)}]${breakpointCiLow === breakpointCiHigh ? " (grid-resolution limited)" : ""}`],
      ["Y at Breakpoint", yAtBreakpoint.toFixed(4), "Continuous hinge value"],
      ["Intercept (β0)", intercept.toFixed(4), "Before breakpoint"],
      ["Slope 1 (x ≤ ψ)", slope1.toFixed(4), "Left segment"],
      ["Slope 2 (x > ψ)", slope2.toFixed(4), `Δslope = ${slopeChange >= 0 ? "+" : ""}${slopeChange.toFixed(4)}`],
      ["R² (Segmented vs Linear)", r2Segmented.toFixed(4), `Linear R² = ${r2Linear.toFixed(4)}`],
      ["F-test vs Linear (descriptive)", Number.isFinite(fStat) ? fStat.toFixed(3) : "Inf", `naive p = ${fmtP}, df = (2, ${dfRes}); anti-conservative (Davies problem), not used for model choice`],
      ["ΔAICc (Lin − Seg)", deltaAicc.toFixed(2), preferredModel === "segmented" ? "Favors Segmented" : "Favors Linear"],
      ["Preferred Model", preferredModel === "segmented" ? "Segmented" : "Linear", `α = ${alpha}`],
    ],
  };

  return {
    ok: true,
    n,
    breakpoint,
    breakpointCiLow,
    breakpointCiHigh,
    intercept,
    slope1,
    slope2,
    slopeChange,
    yAtBreakpoint,
    sseSegmented,
    sseLinear,
    r2Segmented,
    r2Linear,
    fStat,
    pBreakpoint,
    aiccLinear,
    aiccSegmented,
    deltaAicc,
    preferredModel,
    tableData,
  };
}
