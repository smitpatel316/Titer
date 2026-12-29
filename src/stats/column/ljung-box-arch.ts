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
      if (i === 0 && /^[a-z]/i.test(t)) continue;
      return { ok: false, error: `Value ${i + 1} is invalid.` };
    }
    values.push(Number(t));
  }
  if (values.length < 20) return { ok: false, error: "Provide at least 20 residuals." };
  return { ok: true, values };
}

function olsR2(predictors: number[][], target: number[]): number | null {
  const cols = [target.map(() => 1), ...predictors];
  const p = cols.length;
  const n = target.length;
  const a: number[][] = Array.from({ length: p }, (_, i) =>
    Array.from({ length: p + 1 }, (_, j) =>
      j < p
        ? cols[i].reduce((s, v, k) => s + v * cols[j][k], 0)
        : cols[i].reduce((s, v, k) => s + v * target[k], 0)));
  for (let i = 0; i < p; i++) {
    let piv = i;
    for (let r = i + 1; r < p; r++) if (Math.abs(a[r][i]) > Math.abs(a[piv][i])) piv = r;
    if (Math.abs(a[piv][i]) < 1e-300) return null;
    [a[i], a[piv]] = [a[piv], a[i]];
    for (let r = 0; r < p; r++) {
      if (r === i) continue;
      const f = a[r][i] / a[i][i];
      for (let c = i; c <= p; c++) a[r][c] -= f * a[i][c];
    }
  }
  const beta = a.map((row, i) => row[p] / row[i]);
  const mean = target.reduce((s, v) => s + v, 0) / n;
  const sst = target.reduce((s, v) => s + (v - mean) ** 2, 0);
  if (!(sst > 0)) return null;
  const sse = target.reduce((s, v, k) => {
    const fit = cols.reduce((f, col, j) => f + beta[j] * col[k], 0);
    return s + (v - fit) ** 2;
  }, 0);
  return 1 - sse / sst;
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
  if (!Number.isInteger(lags) || lags < 1 || lags > 20 || lags >= values.length / 2) {
    return { ok: false, error: "Lags must be an integer in [1, 20] and under n/2." };
  }
  const n = values.length;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const denom = values.reduce((a, v) => a + (v - mean) ** 2, 0);
  if (!(denom > 0)) return { ok: false, error: "Residuals must vary." };
  let q = 0;
  for (let k = 1; k <= lags; k++) {
    let num = 0;
    for (let t = k; t < n; t++) num += (values[t] - mean) * (values[t - k] - mean);
    const rho = num / denom;
    q += (rho * rho) / (n - k);
  }
  q *= n * (n + 2);
  const qP = 1 - centralChiSquareCdf(q, lags);
  // ARCH-LM: squared residuals on their own lags.
  const sq = values.map((v) => v * v);
  const target = sq.slice(lags);
  const predictors: number[][] = [];
  for (let k = 1; k <= lags; k++) predictors.push(sq.slice(lags - k, n - k));
  const r2 = olsR2(predictors, target);
  if (r2 === null) return { ok: false, error: "Squared residuals have no variation." };
  const archLm = target.length * Math.max(0, r2);
  const archP = 1 - centralChiSquareCdf(archLm, lags);
  if (![q, archLm].every(Number.isFinite)) {
    return { ok: false, error: "Result is not finite; check input magnitudes." };
  }
  const tableData: TableData = {
    columns: ["Ljung-Box / ARCH-LM residual diagnostics", "Value"],
    rows: [
      ["Residuals / lags", `${n} / ${lags}`],
      ["Ljung-Box Q (df " + lags + ")", `${q.toPrecision(5)}, p=${qP.toPrecision(3)}`],
      ["ARCH-LM (df " + lags + ")", `${archLm.toPrecision(5)}, p=${archP.toPrecision(3)}`],
      ["Note", "Small p rejects no-autocorrelation (Q) / no-ARCH (LM); df not adjusted for fitted model parameters"],
    ],
  };
  return { ok: true, n, lags, q, qP, archLm, archP, tableData };
}
