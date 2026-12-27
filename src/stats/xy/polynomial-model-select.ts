// Polynomial Regression (Degree 1–4) with Nested Extra-SS F-Test & AICc Selection (Roadmap S2-53).
import { centralFCdf } from "../distributions";
import type { TableData } from "../../store/types";

export interface PolyPoint {
  x: number;
  y: number;
}

export interface PolyModelSummary {
  degree: number;
  coeffs: number[]; // unscaled [c0, c1, ..., cd]
  sse: number;
  rSquared: number;
  adjRSquared: number;
  rmse: number;
  aic: number;
  aicc: number;
  akaikeWeight: number;
  fVsPrev: number | null;
  pVsPrev: number | null;
  significantVsPrev: boolean | null;
}

export interface PolyModelSelectResult {
  n: number;
  maxDegree: number;
  alpha: number;
  recommendedDegree: number;
  models: PolyModelSummary[];
  table: TableData;
}

export function evaluatePolynomial(coeffs: readonly number[], x: number): number {
  let acc = 0;
  for (let i = coeffs.length - 1; i >= 0; i--) {
    acc = acc * x + coeffs[i]!;
  }
  return acc;
}

function solveLinear(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const aug = A.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let pivotAbs = Math.abs(aug[col]![col]!);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(aug[r]![col]!);
      if (v > pivotAbs) {
        pivotAbs = v;
        pivotRow = r;
      }
    }
    if (!Number.isFinite(pivotAbs) || pivotAbs <= 1e-14) return null;
    if (pivotRow !== col) {
      const tmp = aug[col]!;
      aug[col] = aug[pivotRow]!;
      aug[pivotRow] = tmp;
    }
    const diag = aug[col]![col]!;
    for (let c = col; c <= n; c++) aug[col]![c] = aug[col]![c]! / diag;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = aug[r]![col]!;
      for (let c = col; c <= n; c++) {
        aug[r]![c] = aug[r]![c]! - factor * aug[col]![c]!;
      }
    }
  }
  return aug.map((row) => row[n]!);
}

// Convert Σ b_k ((x - meanX) / scaleX)^k -> Σ c_j x^j via exact polynomial composition
function unscalePolynomial(b: number[], meanX: number, scaleX: number): number[] {
  const d = b.length - 1;
  const c = new Array<number>(d + 1).fill(0);
  // basisPoly represents ((x - meanX)/scaleX)^k
  let basis = [1];
  for (let k = 0; k <= d; k++) {
    const bk = b[k]!;
    for (let j = 0; j < basis.length; j++) {
      c[j] = c[j]! + bk * basis[j]!;
    }
    // Multiply basis by (-meanX/scaleX) + (1/scaleX)*x
    if (k < d) {
      const next = new Array<number>(basis.length + 1).fill(0);
      const a0 = -meanX / scaleX;
      const a1 = 1 / scaleX;
      for (let j = 0; j < basis.length; j++) {
        next[j] = next[j]! + basis[j]! * a0;
        next[j + 1] = next[j + 1]! + basis[j]! * a1;
      }
      basis = next;
    }
  }
  return c;
}

export function fitPolynomialModelSelect(
  points: PolyPoint[],
  opts: { maxDegree?: 2 | 3 | 4; alpha?: number } = {},
): PolyModelSelectResult | { error: string } {
  const maxDegree = opts.maxDegree ?? 3;
  const alpha = opts.alpha ?? 0.05;
  if (maxDegree !== 2 && maxDegree !== 3 && maxDegree !== 4) {
    return { error: "maxDegree must be 2, 3, or 4." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { error: "Alpha must be strictly between 0 and 1." };
  }
  if (!Array.isArray(points) || points.length < maxDegree + 4) {
    return {
      error: `Need at least ${maxDegree + 4} points for finite AICc selection up to degree ${maxDegree}.`,
    };
  }

  const distinctX = new Set<number>();
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      return { error: `Point ${i + 1} contains a non-finite value.` };
    }
    distinctX.add(p.x);
  }
  if (distinctX.size < maxDegree + 1) {
    return { error: `Need at least ${maxDegree + 1} distinct X values for degree ${maxDegree}.` };
  }

  const n = points.length;
  const meanX = points.reduce((acc, p) => acc + p.x, 0) / n;
  const meanY = points.reduce((acc, p) => acc + p.y, 0) / n;
  let maxAbsDx = 0;
  let sst = 0;
  for (const p of points) {
    const dx = Math.abs(p.x - meanX);
    if (dx > maxAbsDx) maxAbsDx = dx;
    const dy = p.y - meanY;
    sst += dy * dy;
  }
  const scaleX = maxAbsDx > 0 ? maxAbsDx : 1;
  const us = points.map((p) => (p.x - meanX) / scaleX);

  const models: PolyModelSummary[] = [];

  for (let d = 1; d <= maxDegree; d++) {
    const m = d + 1;
    const xtx: number[][] = Array.from({ length: m }, () => new Array<number>(m).fill(0));
    const xty: number[] = new Array<number>(m).fill(0);

    for (let i = 0; i < n; i++) {
      const u = us[i]!;
      const y = points[i]!.y;
      const pows = new Array<number>(m);
      pows[0] = 1;
      for (let j = 1; j < m; j++) pows[j] = pows[j - 1]! * u;
      for (let r = 0; r < m; r++) {
        xty[r] = xty[r]! + pows[r]! * y;
        for (let c = r; c < m; c++) {
          xtx[r]![c] = xtx[r]![c]! + pows[r]! * pows[c]!;
        }
      }
    }
    for (let r = 0; r < m; r++) {
      for (let c = 0; c < r; c++) xtx[r]![c] = xtx[c]![r]!;
    }

    const scaledCoeffs = solveLinear(xtx, xty);
    if (!scaledCoeffs) {
      return { error: `Normal equations are singular at degree ${d}.` };
    }
    const coeffs = unscalePolynomial(scaledCoeffs, meanX, scaleX);

    // SSE in the scaled basis: unscaled coeffs at large-offset x cancel
    // catastrophically in Horner evaluation and corrupt R²/AICc/F.
    let sse = 0;
    for (let i = 0; i < n; i++) {
      const err = points[i]!.y - evaluatePolynomial(scaledCoeffs, us[i]!);
      sse += err * err;
    }

    const dfError = n - m;
    const rSquared = sst > 0 ? Math.max(0, 1 - sse / sst) : 1;
    const adjRSquared = sst > 0 ? 1 - (sse / dfError) / (sst / (n - 1)) : 1;
    const rmse = Math.sqrt(sse / dfError);

    const kParams = d + 2; // coefficients + variance
    // Scale-relative exactness: an absolute SSE threshold declares tiny-y
    // data "exact" regardless of fit quality.
    const exactFit = sse === 0 || (sst > 0 && sse <= 1e-20 * sst);
    const aic = exactFit ? -Infinity : n * Math.log(sse / n) + 2 * kParams;
    const aicc = Number.isFinite(aic)
      ? aic + (2 * kParams * (kParams + 1)) / (n - kParams - 1)
      : -Infinity;

    let fVsPrev: number | null = null;
    let pVsPrev: number | null = null;
    if (d >= 2) {
      const prev = models[d - 2]!;
      const extraSs = Math.max(0, prev.sse - sse);
      const msError = sse / dfError;
      fVsPrev =
        msError > 0
          ? extraSs / msError
          : sst > 0 && extraSs > 1e-20 * sst
            ? Infinity
            : 0;
      pVsPrev = Number.isFinite(fVsPrev)
        ? Math.max(0, Math.min(1, 1 - centralFCdf(fVsPrev, 1, dfError)))
        : 0;
    }

    models.push({
      degree: d,
      coeffs,
      sse,
      rSquared,
      adjRSquared,
      rmse,
      aic,
      aicc,
      akaikeWeight: 0,
      fVsPrev,
      pVsPrev,
      significantVsPrev: pVsPrev === null ? null : pVsPrev < alpha,
    });
  }

  // Akaike weights & recommended degree
  const exactIdx = models.findIndex((m) => !Number.isFinite(m.aicc));
  let recommendedDegree: number;
  if (exactIdx !== -1) {
    recommendedDegree = models[exactIdx]!.degree;
    models[exactIdx]!.akaikeWeight = 1;
  } else {
    const minAicc = Math.min(...models.map((m) => m.aicc));
    const exps = models.map((m) => Math.exp(-0.5 * (m.aicc - minAicc)));
    const sumExp = exps.reduce((a, b) => a + b, 0);
    // Exact AICc tie -> lowest degree (parsimony), not the highest.
    recommendedDegree = models[models.findIndex((m) => m.aicc === minAicc)]!.degree;
    for (let i = 0; i < models.length; i++) {
      models[i]!.akaikeWeight = exps[i]! / sumExp;
    }
  }

  const table: TableData = {
    columns: ["Degree", "R²", "Adj R²", "RMSE", "AICc", "Akaike Weight", "F vs Prev", "p vs Prev"],
    rows: models.map((m) => [
      `Degree ${m.degree}`,
      m.rSquared.toFixed(5),
      m.adjRSquared.toFixed(5),
      m.rmse.toFixed(4),
      Number.isFinite(m.aicc) ? m.aicc.toFixed(2) : "-∞",
      `${(m.akaikeWeight * 100).toFixed(1)}%`,
      m.fVsPrev === null ? "—" : Number.isFinite(m.fVsPrev) ? m.fVsPrev.toFixed(2) : "∞",
      m.pVsPrev === null
        ? "—"
        : m.pVsPrev < 0.0001
          ? m.pVsPrev.toExponential(2)
          : m.pVsPrev.toFixed(4),
    ]),
  };

  return { n, maxDegree, alpha, recommendedDegree, models, table };
}
