// CUSUM & EWMA Statistical Process Control (Roadmap S2-128).
// Two-sided tabular CUSUM (slack k, decision interval h, in sigma units)
// and EWMA (lambda, L-sigma time-varying limits) against a target mean.
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseSeriesText(
  text: string,
): { ok: true; values: number[] } | { ok: false; error: string } {
  const parts = text.split(/[,\s;\t]+/).map((s) => s.trim()).filter((s) => s.length > 0);
  const values: number[] = [];
  for (const p of parts) {
    const v = parseStrictFinite(p);
    if (v === null) return { ok: false, error: `Invalid number "${p}" in series.` };
    values.push(v);
  }
  if (values.length === 0) return { ok: false, error: "No valid values found." };
  return { ok: true, values };
}

export type CusumEwmaResult =
  | {
      ok: true; n: number; target: number; sigma: number;
      cusumPlus: number[]; cusumMinus: number[];
      cusumSignalIndex: number | null; // 1-based
      ewma: number[]; ewmaUcl: number[]; ewmaLcl: number[];
      ewmaSignalIndex: number | null;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeCusumEwma(
  values: number[],
  options: { target?: number; sigma?: number; k?: number; h?: number; lambda?: number; L?: number } = {},
): CusumEwmaResult {
  if (!Array.isArray(values) || values.length < 3)
    return { ok: false, error: "Series must contain at least 3 observations." };
  for (let i = 0; i < values.length; i++)
    if (!Number.isFinite(values[i])) return { ok: false, error: `Observation ${i + 1} is not finite.` };
  const n = values.length;
  const target = options.target ?? values.slice(0, Math.min(10, n)).reduce((s, v) => s + v, 0) / Math.min(10, n);
  if (!Number.isFinite(target)) return { ok: false, error: "Target mean must be finite." };
  let sigma = options.sigma;
  if (sigma === undefined) {
    const m = values.reduce((s, v) => s + v, 0) / n;
    sigma = Math.sqrt(values.reduce((s, v) => s + (v - m) ** 2, 0) / (n - 1));
  }
  if (!Number.isFinite(sigma) || sigma <= 0)
    return { ok: false, error: "Sigma must be > 0 (series has zero variance)." };
  const k = options.k ?? 0.5;
  const h = options.h ?? 5;
  const lambda = options.lambda ?? 0.2;
  const L = options.L ?? 3;
  if (!(k >= 0) || !Number.isFinite(k)) return { ok: false, error: "CUSUM slack k must be >= 0 (sigma units)." };
  if (!(h > 0) || !Number.isFinite(h)) return { ok: false, error: "CUSUM decision interval h must be > 0 (sigma units)." };
  if (!(lambda > 0 && lambda <= 1)) return { ok: false, error: "EWMA lambda must be in (0, 1]." };
  if (!(L > 0) || !Number.isFinite(L)) return { ok: false, error: "EWMA L must be > 0." };

  const cusumPlus: number[] = [];
  const cusumMinus: number[] = [];
  let cp = 0; let cm = 0;
  let cusumSignalIndex: number | null = null;
  const ewma: number[] = [];
  const ewmaUcl: number[] = [];
  const ewmaLcl: number[] = [];
  let z = target;
  let ewmaSignalIndex: number | null = null;
  for (let i = 0; i < n; i++) {
    const std = (values[i] - target) / sigma;
    cp = Math.max(0, cp + std - k);
    cm = Math.max(0, cm - std - k);
    cusumPlus.push(cp); cusumMinus.push(cm);
    if (cusumSignalIndex === null && (cp > h || cm > h)) cusumSignalIndex = i + 1;
    z = lambda * values[i] + (1 - lambda) * z;
    const t = i + 1;
    // -expm1(2t*log1p(-lambda)) stays accurate for tiny lambda, where
    // 1 - (1-lambda)^(2t) rounds to 0 and falsely signals (CR #817).
    const sd = sigma * Math.sqrt((lambda / (2 - lambda)) * (-Math.expm1(2 * t * Math.log1p(-lambda))));
    ewma.push(z); ewmaUcl.push(target + L * sd); ewmaLcl.push(target - L * sd);
    if (ewmaSignalIndex === null && (z > target + L * sd || z < target - L * sd)) ewmaSignalIndex = t;
  }
  if (![...cusumPlus, ...cusumMinus, ...ewma, ...ewmaUcl, ...ewmaLcl].every(Number.isFinite))
    return { ok: false, error: "Series/target/sigma overflow double precision; rescale units and retry." };
  // Full precision in the exported table: toFixed(4) zeroed small-
  // magnitude series (CR #817).
  const f = (v: number) => String(v);
  return {
    ok: true, n, target, sigma, cusumPlus, cusumMinus, cusumSignalIndex,
    ewma, ewmaUcl, ewmaLcl, ewmaSignalIndex,
    tableData: {
      columns: ["Index", "Value", "CUSUM+", "CUSUM-", "EWMA", "EWMA UCL", "EWMA LCL"],
      rows: values.map((v, i) => [
        String(i + 1), f(v), f(cusumPlus[i]), f(cusumMinus[i]), f(ewma[i]), f(ewmaUcl[i]), f(ewmaLcl[i]),
      ]),
    },
  };
}
