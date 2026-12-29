// Ljung-Box portmanteau test for residual autocorrelation and
// Engle ARCH-LM test for conditional heteroscedasticity, both on a
// residual series (Roadmap S2-237).
import type { TableData } from "../../store/types";
import { centralChiSquareCdf } from "../distributions";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseResidualText(raw: string): Result<{ values: number[] }> {
  const tokens = raw.split(/[,;\t\s]+/).map((t) => t.trim()).filter(Boolean);
  const values: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (/^[+-]?(nan|inf(inity)?)$/i.test(t) || !Number.isFinite(Number(t))) {
      if (i === 0 && /^[a-z]/i.test(t) && !/^(nan|inf(inity)?)$/i.test(t)) continue;
      return { ok: false, error: `Value ${i + 1} is invalid.` };
    }
    values.push(Number(t));
  }
  if (values.length < 20) return { ok: false, error: "Provide at least 20 residuals." };
  return { ok: true, values };
}

function olsR2(predictors: number[][], target: number[]):
  { r2: number; rank: number } | null {
  // R2 of target on predictors + intercept, via Gram-Schmidt projection of
  // the centred target onto centred predictor columns. Collinear/duplicate
  // lag columns are skipped instead of making normal equations singular,
  // and the projection form keeps R2 inside [0, 1].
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

export interface LjungBoxArchResult {
  n: number;
  lags: number;
  q: number;
  qP: number;
  archLm: number;
  archP: number;
  tableData: TableData;
}

export function computeLjungBoxArch(input: { values: number[]; lags?: number }): Result<LjungBoxArchResult> {
  const values = input?.values;
  const lags = input?.lags ?? 5;
  if (!Array.isArray(values) || values.length < 20) return { ok: false, error: "Provide at least 20 residuals." };
  if (values.length > 50000) return { ok: false, error: "At most 50000 residuals are supported." };
  if (values.some((v) => !Number.isFinite(v))) return { ok: false, error: "All residuals must be finite." };
  // ARCH regression has lags + 1 parameters on n - lags observations;
  // require at least one residual degree of freedom so it cannot saturate.
  if (!Number.isInteger(lags) || lags < 1 || lags > 20 || values.length < 2 * lags + 2) {
    return { ok: false, error: "Lags must be an integer in [1, 20] with at least 2*lags+2 residuals." };
  }
  const n = values.length;
  // Q and ARCH-LM are scale-invariant; normalize so 1e200 / 1e-200-scale
  // residuals do not overflow/underflow the squared terms.
  const scale = Math.max(...values.map((v) => Math.abs(v)));
  if (!(scale > 0)) return { ok: false, error: "Residuals must vary." };
  const scaled = values.map((v) => v / scale);
  const mean = scaled.reduce((a, b) => a + b, 0) / n;
  const denom = scaled.reduce((a, v) => a + (v - mean) ** 2, 0);
  if (!(denom > 0)) return { ok: false, error: "Residuals must vary." };
  let q = 0;
  for (let k = 1; k <= lags; k++) {
    let num = 0;
    for (let t = k; t < n; t++) num += (scaled[t] - mean) * (scaled[t - k] - mean);
    const rho = num / denom;
    q += (rho * rho) / (n - k);
  }
  q *= n * (n + 2);
  const qP = 1 - centralChiSquareCdf(q, lags);
  // ARCH-LM: squared residuals on their own lags.
  const sq = scaled.map((v) => v * v);
  const target = sq.slice(lags);
  const predictors: number[][] = [];
  for (let k = 1; k <= lags; k++) predictors.push(sq.slice(lags - k, n - k));
  const r2 = olsR2(predictors, target);
  if (r2 === null) return { ok: false, error: "Squared residuals have no variation." };
  const archLm = target.length * r2.r2;
  // Effective df is the rank of the lag columns: duplicate/collinear
  // squared-lag columns were skipped in olsR2, so lags overstates df
  // (and the p-value) for periodic squared residuals.
  const archP = r2.rank > 0 ? 1 - centralChiSquareCdf(archLm, r2.rank) : 1;
  if (![q, qP, archLm, archP].every(Number.isFinite)) {
    return { ok: false, error: "Result is not finite; check input magnitudes." };
  }
  const tableData: TableData = {
    columns: ["Ljung-Box / ARCH-LM residual diagnostics", "Value"],
    rows: [
      ["Residuals / lags", `${n} / ${lags}`],
      ["Ljung-Box Q (df " + lags + ")", `${q.toPrecision(5)}, p=${qP.toPrecision(3)}`],
      ["ARCH-LM (df " + r2.rank + ")", `${archLm.toPrecision(5)}, p=${archP.toPrecision(3)}`],
      ["Note", "Small p rejects no-autocorrelation (Q) / no-ARCH (LM); df not adjusted for fitted model parameters"],
    ],
  };
  return { ok: true, n, lags, q, qP, archLm, archP, tableData };
}
