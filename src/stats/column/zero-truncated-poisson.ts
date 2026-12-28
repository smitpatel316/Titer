// Zero-Truncated Poisson MLE, Horvitz-Thompson, Chao1 & Zelterman Population Size Estimators (Roadmap S2-180).
import type { TableData } from "../../store/types";

export type Result<T> = { ok: true } & T | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function parsePositiveCountsText(text: string): Result<{ counts: number[] }> {
  const tokens = text.split(/[,\s;]+/).map((t) => t.trim()).filter(Boolean);
  const counts: number[] = [];
  for (const tok of tokens) {
    const v = parseStrictFinite(tok);
    if (v === null || !Number.isInteger(v) || v < 1) {
      return { ok: false, error: `Invalid count "${tok}": zero-truncated counts must be positive integers (>= 1).` };
    }
    counts.push(v);
  }
  if (counts.length < 3) return { ok: false, error: "Need at least 3 positive integer counts." };
  return { ok: true, counts };
}

export interface ZeroTruncatedPoissonResult {
  nObserved: number;
  sampleMean: number;
  lambdaMle: number;
  seLambda: number;
  ciLo: number;
  ciHi: number;
  n0HorvitzThompson: number;
  nTotalHt: number;
  chao1Total: number;
  zeltermanTotal: number | null;
  tableData: TableData;
}

export function computeZeroTruncatedPoisson(input: { counts: number[] }): Result<ZeroTruncatedPoissonResult> {
  const { counts } = input ?? {};
  if (!Array.isArray(counts) || counts.length < 3 || !counts.every((v) => Number.isInteger(v) && v >= 1)) {
    return { ok: false, error: "Provide at least 3 positive integer counts (>= 1)." };
  }
  const n = counts.length;
  const sum = counts.reduce((a, b) => a + b, 0);
  const sampleMean = sum / n;
  if (sampleMean <= 1) {
    return { ok: false, error: "All observed counts equal 1; ZTP MLE λ = 0 is on the boundary." };
  }
  // Newton-Raphson for lambda / (1 - exp(-lambda)) = sampleMean
  let lam = Math.max(1e-4, sampleMean - 0.5);
  for (let iter = 0; iter < 50; iter++) {
    const em = Math.exp(-lam);
    const denom = 1 - em;
    const f = lam / denom - sampleMean;
    const fp = (denom - lam * em) / (denom * denom);
    const step = f / fp;
    lam = Math.max(1e-6, lam - step);
    if (Math.abs(step) < 1e-10 * Math.max(1, lam)) break;
  }
  const em = Math.exp(-lam);
  const info = n * (1 / (lam * (1 - em)) - em / ((1 - em) ** 2));
  const seLambda = 1 / Math.sqrt(Math.max(1e-12, info));
  const ciLo = Math.max(0, lam - 1.959964 * seLambda);
  const ciHi = lam + 1.959964 * seLambda;

  const nTotalHt = n / (1 - em);
  const n0HorvitzThompson = nTotalHt - n;

  const f1 = counts.filter((c) => c === 1).length;
  const f2 = counts.filter((c) => c === 2).length;
  const chao1Total = f2 > 0 ? n + (f1 * f1) / (2 * f2) : n + (f1 * (f1 - 1)) / 2;
  // f2=0 => Zelterman lambda=0 => total is infinite/undefined, not a number.
  const zeltermanTotal = f1 > 0 && f2 > 0 ? n / (1 - Math.exp(-(2 * f2) / f1)) : f1 === 0 ? n : null;

  const tableData: TableData = {
    columns: ["Metric", "Value", "Note"],
    rows: [
      ["ZTP MLE λ", lam.toFixed(4), `95% CI [${ciLo.toFixed(3)}, ${ciHi.toFixed(3)}]`],
      ["Unobserved n₀ (HT)", n0HorvitzThompson.toFixed(1), `p₀ = ${(em * 100).toFixed(2)}%`],
      ["Total N̂ (Horvitz–Thompson)", nTotalHt.toFixed(1), `n_obs = ${n}`],
      ["Total N̂ (Chao1)", chao1Total.toFixed(1), `f₁=${f1}, f₂=${f2}`],
      ["Total N̂ (Zelterman)", zeltermanTotal === null ? "undefined (f₂=0)" : zeltermanTotal.toFixed(1), "Robust"],
    ],
  };

  return {
    ok: true, nObserved: n, sampleMean, lambdaMle: lam, seLambda, ciLo, ciHi,
    n0HorvitzThompson, nTotalHt, chao1Total, zeltermanTotal, tableData,
  };
}
