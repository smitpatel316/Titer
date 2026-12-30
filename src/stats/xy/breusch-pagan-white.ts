// Breusch-Pagan (Koenker studentized) and White tests for
// heteroscedasticity in a simple linear regression: LM = n R^2 of
// the squared-residual auxiliary regression (on x for BP, on x and
// x^2 for White), chi-square reference (Roadmap S2-233).
import type { TableData } from "../../store/types";
import { centralChiSquareCdf } from "../distributions";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseXyPairText(raw: string): Result<{ x: number[]; y: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,;\t\s]+/).filter(Boolean);
    if (parts.length !== 2) return { ok: false, error: `Row ${i + 1} must be: x, y.` };
    if (parts.some((t) => /^[+-]?(nan|inf(inity)?)$/i.test(t) || !Number.isFinite(Number(t)))) {
      if (i === 0 && parts.every((t) => /^[a-z]/i.test(t) && !/^[+-]?(nan|inf(inity)?)$/i.test(t))) continue;
      return { ok: false, error: `Row ${i + 1} contains an invalid value.` };
    }
    x.push(Number(parts[0]));
    y.push(Number(parts[1]));
  }
  if (x.length < 6) return { ok: false, error: "Provide at least 6 x,y rows." };
  return { ok: true, x, y };
}

function olsR2(predictors: number[][], target: number[]):
  { r2: number; rank: number } | null {
  // R2 of target on predictors + intercept, via Gram-Schmidt projection
  // of the centred target onto centred predictor columns (as in
  // ljung-box-arch). Collinear columns (e.g. White's z^2 when x is a
  // balanced binary indicator, where z^2 is constant) are skipped
  // instead of making normal equations singular, R2 stays in [0, 1],
  // and rank gives the effective auxiliary-regression df.
  const n = target.length;
  const mean = target.reduce((a, b) => a + b, 0) / n;
  const y = target.map((v) => v - mean);
  const sst = y.reduce((a, v) => a + v * v, 0);
  if (!(sst > 0)) return null;
  const basis: number[][] = [];
  let explained = 0;
  for (const col of predictors) {
    const cm = col.reduce((a, b) => a + b, 0) / n;
    let v = col.map((x) => x - cm);
    const origNorm = Math.sqrt(v.reduce((a, x) => a + x * x, 0));
    if (!(origNorm > 0)) continue;
    for (const q of basis) {
      const d = v.reduce((a, x, k) => a + x * q[k], 0);
      v = v.map((x, k) => x - d * q[k]);
    }
    const norm = Math.sqrt(v.reduce((a, x) => a + x * x, 0));
    if (!(norm > 1e-12 * origNorm)) continue;
    const q = v.map((x) => x / norm);
    basis.push(q);
    const proj = y.reduce((a, x, k) => a + x * q[k], 0);
    explained += proj * proj;
  }
  return { r2: Math.min(1, Math.max(0, explained / sst)), rank: basis.length };
}

export interface BpWhiteResult {
  n: number;
  slope: number;
  intercept: number;
  bpLm: number;
  bpP: number;
  whiteLm: number;
  whiteP: number;
  tableData: TableData;
}

export function computeBreuschPaganWhite(input: { x: number[]; y: number[] }): Result<BpWhiteResult> {
  const { x, y } = input ?? ({} as never);
  if (!Array.isArray(x) || !Array.isArray(y) || x.length !== y.length || x.length < 6) {
    return { ok: false, error: "Provide equal-length x/y arrays with at least 6 points." };
  }
  if (x.length > 50000) return { ok: false, error: "At most 50000 points are supported." };
  if ([...x, ...y].some((v) => !Number.isFinite(v))) return { ok: false, error: "All values must be finite." };
  const n = x.length;
  // Primary fit in max-scaled coordinates too (sweep189 E1): raw sums
  // overflow sxx at x ~1e200 and underflow it to 0 at x ~1e-200,
  // although LM is scale-invariant. Slope/intercept rescale back,
  // with a log-space fallback when the scale ratio itself overflows.
  const xScale = x.reduce((a, v) => Math.max(a, Math.abs(v)), 0) || 1;
  const yScale = y.reduce((a, v) => Math.max(a, Math.abs(v)), 0) || 1;
  const xs = x.map((v) => v / xScale);
  const ys = y.map((v) => v / yScale);
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  const sxx = xs.reduce((a, v) => a + (v - mx) ** 2, 0);
  if (!(sxx > 0)) return { ok: false, error: "x must vary." };
  const slopeScaled = xs.reduce((a, v, i) => a + (v - mx) * (ys[i] - my), 0) / sxx;
  const interceptScaled = my - slopeScaled * mx;
  const rescale = (v: number, num: number, den: number) => {
    if (v === 0) return 0;
    const direct = (v * num) / den;
    return Number.isFinite(direct) && direct !== 0 ? direct
      : Math.sign(v) * Math.exp(Math.log(Math.abs(v)) + Math.log(num) - Math.log(den));
  };
  const slope = rescale(slopeScaled, yScale, xScale);
  const intercept = interceptScaled * yScale;
  // Auxiliary R^2 is invariant under affine transforms of x and
  // positive scaling of the squared residuals, so standardize x
  // and scale residuals before squaring. The uncentered normal
  // equations on raw x/x^2 are catastrophically ill-conditioned
  // for large-offset (timestamps, years) or tiny-scale x, and
  // squaring huge residuals overflowed (sweep188).
  const resid = ys.map((v, i) => (v - my) - slopeScaled * (xs[i] - mx));
  const maxResid = resid.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
  const sqResid = resid.map((v) => (maxResid > 0 ? (v / maxResid) ** 2 : 0));
  const sdX = Math.sqrt(sxx / n);
  const z = xs.map((v) => (v - mx) / sdX);
  const r2Bp = olsR2([z], sqResid);
  const r2White = olsR2([z, z.map((v) => v * v)], sqResid);
  if (r2Bp === null || r2White === null) {
    return { ok: false, error: "Squared residuals have no variation (perfect fit?)." };
  }
  const bpLm = n * r2Bp.r2;
  const whiteLm = n * r2White.r2;
  const bpP = 1 - centralChiSquareCdf(bpLm, r2Bp.rank);
  const whiteP = 1 - centralChiSquareCdf(whiteLm, r2White.rank);
  if (![slope, intercept, bpLm, whiteLm].every(Number.isFinite)) {
    return { ok: false, error: "Result is not finite; check input magnitudes." };
  }
  const tableData: TableData = {
    columns: ["Breusch-Pagan / White heteroscedasticity", "Value"],
    rows: [
      ["Points", String(n)],
      ["OLS fit", `y = ${intercept.toPrecision(5)} + ${slope.toPrecision(5)} x`],
      [`Breusch-Pagan LM (df ${r2Bp.rank})`, `${bpLm.toPrecision(5)}, p=${bpP.toPrecision(3)}`],
      [`White LM (df ${r2White.rank})`, `${whiteLm.toPrecision(5)}, p=${whiteP.toPrecision(3)}`],
    ],
  };
  return { ok: true, n, slope, intercept, bpLm, bpP, whiteLm, whiteP, tableData };
}
