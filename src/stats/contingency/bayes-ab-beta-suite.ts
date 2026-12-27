// Bayesian Beta-Binomial A/B & Evidence Suite (Roadmap S2-86).
import { lgamma, regularizedIncompleteBeta } from "../distributions";
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export interface BayesAbSuccess {
  ok: true;
  aA: number;
  bA: number;
  aB: number;
  bB: number;
  meanA: number;
  meanB: number;
  diffMean: number;
  diffCiLow: number;
  diffCiHigh: number;
  probBGtA: number;
  expectedLossA: number;
  expectedLossB: number;
  logBf10: number;
  bf10: number;
  evidenceTier: string;
  tableData: TableData;
}

export interface BayesAbError {
  ok: false;
  error: string;
}

export type BayesAbResult = BayesAbSuccess | BayesAbError;

function logBeta(a: number, b: number): number {
  return lgamma(a) + lgamma(b) - lgamma(a + b);
}

function evidenceLabel(bf10: number): string {
  const b = bf10 >= 1 ? bf10 : 1 / Math.max(1e-300, bf10);
  const dir = bf10 >= 1 ? "H₁ (different)" : "H₀ (equal)";
  if (b < 3) return `Anecdotal for ${dir}`;
  if (b < 10) return `Moderate for ${dir}`;
  if (b < 30) return `Strong for ${dir}`;
  if (b < 100) return `Very strong for ${dir}`;
  return `Extreme for ${dir}`;
}

export function analyzeBayesAbBeta(input: {
  kA: number;
  nA: number;
  kB: number;
  nB: number;
  alpha0?: number;
  beta0?: number;
  credLevel?: number;
}): BayesAbResult {
  const { kA, nA, kB, nB, alpha0 = 1, beta0 = 1, credLevel = 0.95 } = input;
  if (!Number.isInteger(nA) || nA < 1 || !Number.isInteger(nB) || nB < 1) {
    return { ok: false, error: "Sample sizes nA and nB must be integers >= 1." };
  }
  if (!Number.isInteger(kA) || kA < 0 || kA > nA || !Number.isInteger(kB) || kB < 0 || kB > nB) {
    return { ok: false, error: "Success counts kA, kB must be integers with 0 <= k <= n." };
  }
  if (!Number.isFinite(alpha0) || alpha0 <= 0 || !Number.isFinite(beta0) || beta0 <= 0) {
    return { ok: false, error: "Prior parameters α₀ and β₀ must be positive finite numbers." };
  }
  if (!Number.isFinite(credLevel) || credLevel <= 0 || credLevel >= 1) {
    return { ok: false, error: "Credible level must be strictly between 0 and 1." };
  }

  const aA = alpha0 + kA;
  const bA = beta0 + (nA - kA);
  const aB = alpha0 + kB;
  const bB = beta0 + (nB - kB);
  const meanA = aA / (aA + bA);
  const meanB = aB / (aB + bB);
  const diffMean = meanB - meanA;

  // Exact analytic Bayes factor H1 (pA != pB) vs H0 (pA == pB) under shared Beta(alpha0, beta0) prior
  const logBf10 =
    logBeta(aA, bA) +
    logBeta(aB, bB) -
    logBeta(alpha0, beta0) -
    logBeta(alpha0 + kA + kB, beta0 + (nA - kA) + (nB - kB));
  const bf10 = Math.exp(Math.max(-700, Math.min(700, logBf10)));

  // Singularity-free x = sin²(θ) midpoint quadrature on (0, π/2)
  const logBA = logBeta(aA, bA);
  const NQ = 1000;
  const dTheta = Math.PI / 2 / NQ;
  let probBGtA = 0;
  let expectedLossB = 0;

  for (let i = 0; i < NQ; i++) {
    const theta = (i + 0.5) * dTheta;
    const s = Math.sin(theta);
    const c = Math.cos(theta);
    const x = s * s;
    const w =
      Math.exp(
        (2 * aA - 1) * Math.log(s) +
          (2 * bA - 1) * Math.log(c) +
          Math.LN2 -
          logBA,
      ) * dTheta;
    const cdfB = regularizedIncompleteBeta(x, aB, bB);
    const cdfB1 = regularizedIncompleteBeta(x, aB + 1, bB);
    probBGtA += w * (1 - cdfB);
    expectedLossB += w * (x * cdfB - meanB * cdfB1);
  }
  probBGtA = Math.max(0, Math.min(1, probBGtA));
  expectedLossB = Math.max(0, expectedLossB);
  const expectedLossA = Math.max(0, expectedLossB + (meanB - meanA));

  // Bisection on CDF of Δ = pB - pA using 200-pt θ-quadrature
  const NQ_CI = 200;
  const dThetaCi = Math.PI / 2 / NQ_CI;
  const ciNodesX = new Float64Array(NQ_CI);
  const ciNodesW = new Float64Array(NQ_CI);
  for (let i = 0; i < NQ_CI; i++) {
    const theta = (i + 0.5) * dThetaCi;
    const s = Math.sin(theta);
    const c = Math.cos(theta);
    ciNodesX[i] = s * s;
    ciNodesW[i] =
      Math.exp(
        (2 * aA - 1) * Math.log(s) +
          (2 * bA - 1) * Math.log(c) +
          Math.LN2 -
          logBA,
      ) * dThetaCi;
  }

  const cdfDiff = (d: number) => {
    let acc = 0;
    for (let i = 0; i < NQ_CI; i++) {
      const u = ciNodesX[i] + d;
      if (u <= 0) continue;
      if (u >= 1) {
        acc += ciNodesW[i];
      } else {
        acc += ciNodesW[i] * regularizedIncompleteBeta(u, aB, bB);
      }
    }
    return acc;
  };

  const invertDiff = (q: number) => {
    let lo = -1;
    let hi = 1;
    for (let iter = 0; iter < 36; iter++) {
      const mid = 0.5 * (lo + hi);
      if (cdfDiff(mid) < q) lo = mid;
      else hi = mid;
    }
    return 0.5 * (lo + hi);
  };

  const tail = (1 - credLevel) / 2;
  const diffCiLow = invertDiff(tail);
  const diffCiHigh = invertDiff(1 - tail);
  const evidenceTier = evidenceLabel(bf10);

  const fmtBf = bf10 > 1e5 || (bf10 > 0 && bf10 < 1e-4) ? bf10.toExponential(2) : bf10.toFixed(3);
  const tableData: TableData = {
    columns: ["Metric", "Value", "Notes"],
    rows: [
      ["Posterior Mean A", `${(meanA * 100).toFixed(2)}%`, `Beta(${aA}, ${bA})`],
      ["Posterior Mean B", `${(meanB * 100).toFixed(2)}%`, `Beta(${aB}, ${bB})`],
      ["Difference (pB − pA)", `${(diffMean * 100).toFixed(2)}%`, `${(credLevel * 100).toFixed(0)}% CrI: [${(diffCiLow * 100).toFixed(2)}%, ${(diffCiHigh * 100).toFixed(2)}%]`],
      ["P(pB > pA)", `${(probBGtA * 100).toFixed(2)}%`, "Posterior superiority probability"],
      ["Expected Loss (Pick B)", `${(expectedLossB * 100).toFixed(3)}%`, "E[max(pA − pB, 0)]"],
      ["Expected Loss (Pick A)", `${(expectedLossA * 100).toFixed(3)}%`, "E[max(pB − pA, 0)]"],
      ["Bayes Factor BF₁₀", fmtBf, evidenceTier],
    ],
  };

  return {
    ok: true,
    aA,
    bA,
    aB,
    bB,
    meanA,
    meanB,
    diffMean,
    diffCiLow,
    diffCiHigh,
    probBGtA,
    expectedLossA,
    expectedLossB,
    logBf10,
    bf10,
    evidenceTier,
    tableData,
  };
}
