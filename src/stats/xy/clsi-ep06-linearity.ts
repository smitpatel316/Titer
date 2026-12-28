// CLSI EP06-A / EP06-Ed2 Polynomial Linearity Evaluation (Roadmap S2-145).
import { centralFCdf } from "../distributions";
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type Ep06Point = { x: number; y: number };

export function parseEp06Text(
  text: string,
): { ok: true; rows: Ep06Point[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const rows: Ep06Point[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(",").map((s) => s.trim());
    if (parts.length !== 2) {
      return { ok: false, error: `Line ${i + 1} must be: concentration(x), measured(y).` };
    }
    if (
      i === 0 &&
      !/^-?\d/.test(parts[0]) &&
      /[a-zA-Z]/.test(parts[0]) &&
      !/^(nan|inf)/i.test(parts[0])
    ) {
      continue;
    }
    const x = parseStrictFinite(parts[0]);
    const y = parseStrictFinite(parts[1]);
    if (x === null || y === null) {
      return { ok: false, error: `Line ${i + 1} contains invalid numeric values.` };
    }
    if (x <= 0) return { ok: false, error: `Line ${i + 1} concentration x must be > 0.` };
    rows.push({ x, y });
  }
  if (rows.length === 0) return { ok: false, error: "No valid linearity rows found." };
  return { ok: true, rows };
}

function solveLinear(A: number[][], b: number[]): number[] | null {
  const m = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < m; col++) {
    let pivot = col;
    for (let r = col + 1; r < m; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    if (!(Math.abs(M[pivot][col]) > 1e-14)) return null;
    if (pivot !== col) [M[col], M[pivot]] = [M[pivot], M[col]];
    const pv = M[col][col];
    for (let r = col + 1; r < m; r++) {
      const f = M[r][col] / pv;
      for (let c = col; c <= m; c++) M[r][c] -= f * M[col][c];
    }
  }
  const x = new Array<number>(m).fill(0);
  for (let r = m - 1; r >= 0; r--) {
    let s = M[r][m];
    for (let c = r + 1; c < m; c++) s -= M[r][c] * x[c];
    x[r] = s / M[r][r];
    if (!Number.isFinite(x[r])) return null;
  }
  return x;
}

function fitPoly(z: number[], y: number[], deg: number) {
  const n = z.length;
  const p = deg + 1;
  const xtx = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const xty = new Array<number>(p).fill(0);
  for (let i = 0; i < n; i++) {
    const pow = new Array<number>(p).fill(1);
    for (let d = 1; d < p; d++) pow[d] = pow[d - 1] * z[i];
    for (let r = 0; r < p; r++) {
      xty[r] += pow[r] * y[i];
      for (let c = 0; c < p; c++) xtx[r][c] += pow[r] * pow[c];
    }
  }
  const beta = solveLinear(xtx, xty);
  if (!beta) return null;
  const preds = z.map((zi) => {
    let acc = 0;
    let pw = 1;
    for (let d = 0; d < p; d++) {
      acc += beta[d] * pw;
      pw *= zi;
    }
    return acc;
  });
  const rss = preds.reduce((s, yh, i) => s + (y[i] - yh) ** 2, 0);
  return { beta, preds, rss };
}

export type ClsiEp06Result =
  | {
      ok: true;
      n: number;
      distinctLevels: number;
      adlPct: number;
      selectedDegree: 1 | 2 | 3;
      pQuadVsLin: number;
      pCubicVsQuad: number;
      r2Linear: number;
      maxDeviationPct: number;
      verdict: "Linear" | "Nonlinear";
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeClsiEp06Linearity(input: {
  rows: Ep06Point[];
  adlPct?: number;
}): ClsiEp06Result {
  const { rows, adlPct = 10 } = input;
  if (!Number.isFinite(adlPct) || adlPct <= 0) {
    return { ok: false, error: "Allowable deviation from linearity (ADL%) must be finite and > 0." };
  }
  if (!Array.isArray(rows) || rows.length < 5) {
    return { ok: false, error: "At least 5 observations across ≥ 5 distinct concentration levels are required." };
  }
  for (let i = 0; i < rows.length; i++) {
    if (!Number.isFinite(rows[i].x) || rows[i].x <= 0 || !Number.isFinite(rows[i].y)) {
      return { ok: false, error: `Row ${i + 1} requires finite x > 0 and finite y.` };
    }
  }
  const distinctLevels = new Set(rows.map((r) => r.x)).size;
  if (distinctLevels < 5) {
    return { ok: false, error: "At least 5 distinct concentration levels are required for cubic EP06 testing." };
  }

  const n = rows.length;
  // Scale-safe standardization in both axes: raw x mean/sd overflow at
  // x ~1e200 and underflow at x ~1e-200; raw y RSS overflows at y ~1e200
  // (F = NaN, verdict silently "Linear") and the old absolute RSS floor
  // (1e-18) broke the scale-invariant F test at y ~1e-10. F, R^2 and
  // %-deviation are all invariant to these rescalings.
  const xShift = rows[0].x;
  let xRange = 0;
  for (const r of rows) xRange = Math.max(xRange, Math.abs(r.x - xShift));
  if (!(xRange > 0)) return { ok: false, error: "Concentration levels must not be constant." };
  const xScaled = Number.isFinite(xRange)
    ? rows.map((r) => (r.x - xShift) / xRange)
    : rows.map((r) => r.x / Math.max(...rows.map((s) => Math.abs(s.x))));
  const xMeanS = xScaled.reduce((s, v) => s + v, 0) / n;
  const xSdS = Math.sqrt(xScaled.reduce((s, v) => s + (v - xMeanS) ** 2, 0) / n);
  if (!(xSdS > 0)) return { ok: false, error: "Concentration levels must not be constant." };
  const z = xScaled.map((v) => (v - xMeanS) / xSdS);
  const yScale = Math.max(...rows.map((r) => Math.abs(r.y)));
  const y = yScale > 0 ? rows.map((r) => r.y / yScale) : rows.map(() => 0);
  const yMean = y.reduce((a, b) => a + b, 0) / n;
  const sst = y.reduce((s, v) => s + (v - yMean) ** 2, 0);

  const f1 = fitPoly(z, y, 1);
  const f2 = fitPoly(z, y, 2);
  const f3 = fitPoly(z, y, 3);
  if (!f1 || !f2 || !f3) {
    return { ok: false, error: "Polynomial design matrix is singular; check concentration spread." };
  }

  // R^2 is undefined (0/0), not 1, for constant y.
  const r2Linear = sst > 0 ? Math.min(1, Math.max(0, 1 - f1.rss / sst)) : NaN;
  const fStat = (rssReduced: number, rssFull: number, dfFull: number) =>
    rssFull > 0
      ? Math.max(0, (rssReduced - rssFull) / (rssFull / dfFull))
      : rssReduced > 0
        ? 1e300 // centralFCdf(Infinity) is NaN; p underflows to 0
        : 0;
  const f21 = fStat(f1.rss, f2.rss, n - 3);
  const pQuadVsLin = Math.min(1, Math.max(0, 1 - centralFCdf(f21, 1, n - 3)));
  const f32 = fStat(f2.rss, f3.rss, n - 4);
  const pCubicVsQuad = Math.min(1, Math.max(0, 1 - centralFCdf(f32, 1, n - 4)));

  const selectedDegree: 1 | 2 | 3 = pCubicVsQuad < 0.05 ? 3 : pQuadVsLin < 0.05 ? 2 : 1;
  const bestFit = selectedDegree === 3 ? f3 : selectedDegree === 2 ? f2 : f1;

  let maxDeviationPct = 0;
  if (selectedDegree > 1) {
    for (let i = 0; i < n; i++) {
      // No absolute denominator floor (it zeroed the deviation at small
      // y scales and forced a "Linear" verdict); a zero linear prediction
      // with nonzero polynomial deviation is an infinite % deviation.
      const denom = Math.abs(f1.preds[i]);
      const numer = 100 * Math.abs(bestFit.preds[i] - f1.preds[i]);
      const dev = denom > 0 ? numer / denom : numer > 0 ? Infinity : 0;
      if (dev > maxDeviationPct) maxDeviationPct = dev;
    }
  }
  const verdict: "Linear" | "Nonlinear" =
    selectedDegree === 1 || maxDeviationPct <= adlPct ? "Linear" : "Nonlinear";

  return {
    ok: true,
    n,
    distinctLevels,
    adlPct,
    selectedDegree,
    pQuadVsLin,
    pCubicVsQuad,
    r2Linear,
    maxDeviationPct,
    verdict,
    tableData: {
      columns: ["Metric", "Value", "Threshold / Detail"],
      rows: [
        ["Linearity Verdict", verdict, `ADL = ±${adlPct}%`],
        ["Selected Poly Degree", `Degree ${selectedDegree}`, `Quad p = ${pQuadVsLin.toFixed(4)}, Cubic p = ${pCubicVsQuad.toFixed(4)}`],
        ["Max % Deviation (DL)", `${maxDeviationPct.toFixed(2)}%`, selectedDegree === 1 ? "no significant curvature" : "poly vs linear"],
        ["Linear Fit R²", Number.isFinite(r2Linear) ? r2Linear.toFixed(5) : "—", `${distinctLevels} levels, n = ${n}`],
      ],
    },
  };
}
