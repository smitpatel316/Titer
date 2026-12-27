// Zero-Inflated Poisson (ZIP) EM Estimator & Boundary-Adjusted LRT (Roadmap S2-110).
import { centralChiSquareCdf, lgamma } from "../distributions";
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseCountSeries(
  text: string,
): { ok: true; counts: number[] } | { ok: false; error: string } {
  const tokens = text
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  if (tokens.length === 0) {
    return { ok: false, error: "Enter at least 10 non-negative integer counts." };
  }
  const counts: number[] = [];
  for (const tok of tokens) {
    const v = parseStrictFinite(tok);
    if (v === null || !Number.isInteger(v) || v < 0) {
      return { ok: false, error: `Invalid non-negative integer count: "${tok}".` };
    }
    counts.push(v);
  }
  return { ok: true, counts };
}

function logPoisPmf(k: number, lam: number): number {
  if (lam <= 0) return k === 0 ? 0 : -Infinity;
  return k * Math.log(lam) - lam - lgamma(k + 1);
}

export type ZipResult =
  | {
      ok: true;
      n: number;
      nZeros: number;
      observedZeroPct: number;
      expectedPoisZeroPct: number;
      structuralZeroPi: number;
      poissonLambda: number;
      meanZip: number;
      varZip: number;
      llZip: number;
      llPois: number;
      lrtStat: number;
      pValue: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function fitZeroInflatedPoisson(counts: number[]): ZipResult {
  const n = counts.length;
  if (n < 10) {
    return { ok: false, error: "At least 10 count observations are required." };
  }
  let nZeros = 0;
  let sumY = 0;
  for (const k of counts) {
    if (!Number.isInteger(k) || k < 0) {
      return { ok: false, error: "All counts must be non-negative integers." };
    }
    if (k === 0) nZeros++;
    sumY += k;
  }
  if (sumY === 0) {
    return { ok: false, error: "At least one positive count is required." };
  }

  const lambda0 = sumY / n;
  const llPois = counts.reduce((s, k) => s + logPoisPmf(k, lambda0), 0);
  const expectedPoisZeroPct = 100 * Math.exp(-lambda0);
  const observedZeroPct = (100 * nZeros) / n;

  // EM algorithm for 1-sample ZIP
  let pi = Math.max(0, (nZeros / n - Math.exp(-lambda0)) / Math.max(1e-6, 1 - Math.exp(-lambda0)));
  pi = Math.min(0.95, Math.max(nZeros > 0 ? 0.01 : 0, pi));
  let lam = sumY / Math.max(1, n - nZeros * pi);

  if (nZeros > 0) {
    for (let iter = 0; iter < 200; iter++) {
      const p0 = Math.exp(-lam);
      const z0 = pi / (pi + (1 - pi) * p0);
      const newPi = Math.max(0, Math.min(0.9999, (nZeros * z0) / n));
      const newLam = sumY / Math.max(1e-9, n - nZeros * z0);
      if (Math.abs(newPi - pi) < 1e-9 && Math.abs(newLam - lam) < 1e-9) {
        pi = newPi;
        lam = newLam;
        break;
      }
      pi = newPi;
      lam = newLam;
    }
  } else {
    pi = 0;
    lam = lambda0;
  }

  let llZip = 0;
  for (const k of counts) {
    if (k === 0) {
      llZip += Math.log(Math.max(1e-300, pi + (1 - pi) * Math.exp(-lam)));
    } else {
      llZip += Math.log(Math.max(1e-300, 1 - pi)) + logPoisPmf(k, lam);
    }
  }
  const lrtStat = Math.max(0, 2 * (llZip - llPois));
  // 50:50 boundary mixture of point mass at 0 and chi-square(1)
  const pValue = lrtStat <= 1e-12 ? 1 : Math.max(0, Math.min(1, 0.5 * (1 - centralChiSquareCdf(lrtStat, 1))));
  const meanZip = (1 - pi) * lam;
  const varZip = meanZip * (1 + pi * lam);
  const fmtP = pValue < 1e-4 && pValue > 0 ? pValue.toExponential(2) : pValue.toFixed(4);

  const tableData: TableData = {
    columns: ["Metric", "Estimate", "Notes"],
    rows: [
      ["Structural zero (π)", `${(pi * 100).toFixed(2)}%`, "Excess-zero probability"],
      ["Count rate (λ)", lam.toFixed(3), "Poisson component mean"],
      ["Observed zeros", `${observedZeroPct.toFixed(1)}%`, `${nZeros} / ${n}`],
      ["Expected Poisson zeros", `${expectedPoisZeroPct.toFixed(1)}%`, `λ₀ = ${lambda0.toFixed(3)}`],
      ["ZIP Mean / Variance", `${meanZip.toFixed(2)} / ${varZip.toFixed(2)}`, "Overdispersion from π"],
      ["LRT vs Poisson", lrtStat.toFixed(3), `p = ${fmtP} (50:50 boundary χ²₁)`],
    ],
  };

  return {
    ok: true,
    n,
    nZeros,
    observedZeroPct,
    expectedPoisZeroPct,
    structuralZeroPi: pi,
    poissonLambda: lam,
    meanZip,
    varZip,
    llZip,
    llPois,
    lrtStat,
    pValue,
    tableData,
  };
}
