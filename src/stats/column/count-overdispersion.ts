// Count Overdispersion Diagnostics: Poisson vs NB MLE vs ZIP EM (Roadmap S2-64).
import { centralChiSquareCdf, lgamma } from "../distributions";
import type { TableData } from "../../store/types";

export type RecommendedCountModel =
  | "Poisson"
  | "Negative Binomial"
  | "Zero-Inflated Poisson";

export interface CountOverdispersionSuccess {
  ok: true;
  n: number;
  mean: number;
  variance: number;
  fanoFactor: number;
  pearsonChi2: number;
  pOverdispersion: number;
  observedZeroFrac: number;
  expectedPoissonZeroFrac: number;
  llPoisson: number;
  aicPoisson: number;
  bicPoisson: number;
  nbSizeR: number | null;
  llNb: number;
  aicNb: number;
  bicNb: number;
  lrtNb: number;
  pLrtNb: number;
  zipPi: number;
  zipLambda: number;
  llZip: number;
  aicZip: number;
  bicZip: number;
  recommendedModel: RecommendedCountModel;
  tableData: TableData;
}

export interface CountOverdispersionError {
  ok: false;
  error: string;
}

export type CountOverdispersionResult =
  | CountOverdispersionSuccess
  | CountOverdispersionError;

export function parseCountVector(
  text: string,
): { ok: true; counts: number[] } | { ok: false; error: string } {
  const trimmed = text.trim();
  if (!trimmed) {
    return { ok: false, error: "Enter at least 5 non-negative integer counts." };
  }
  const tokens = trimmed.split(/[,\s;]+/);
  const counts: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].trim() === "") {
      return { ok: false, error: `Token ${i + 1} is empty.` };
    }
    const n = Number(tokens[i]);
    if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0) {
      return {
        ok: false,
        error: `Value "${tokens[i]}" must be a non-negative integer.`,
      };
    }
    counts.push(n);
  }
  if (counts.length < 5) {
    return { ok: false, error: "Provide at least 5 counts for overdispersion diagnostics." };
  }
  return { ok: true, counts };
}

function logLikPoisson(counts: number[], lambda: number): number {
  let ll = 0;
  const lnLam = Math.log(lambda);
  for (let i = 0; i < counts.length; i++) {
    const x = counts[i];
    ll += x * lnLam - lambda - lgamma(x + 1);
  }
  return ll;
}

function logLikNb(counts: number[], mu: number, r: number): number {
  const logR = Math.log(r);
  const logMu = Math.log(mu);
  const logSum = Math.log(r + mu);
  const lgR = lgamma(r);
  let ll = 0;
  for (let i = 0; i < counts.length; i++) {
    const x = counts[i];
    ll +=
      lgamma(x + r) -
      lgR -
      lgamma(x + 1) +
      r * (logR - logSum) +
      x * (logMu - logSum);
  }
  return ll;
}

function maximizeNbLogLik(counts: number[], mu: number): { r: number; ll: number } {
  const phi = (Math.sqrt(5) - 1) / 2;
  let a = -6;
  let b = 10;
  let c = b - phi * (b - a);
  let d = a + phi * (b - a);
  let fc = logLikNb(counts, mu, Math.exp(c));
  let fd = logLikNb(counts, mu, Math.exp(d));

  for (let iter = 0; iter < 80; iter++) {
    if (fc < fd) {
      a = c;
      c = d;
      fc = fd;
      d = a + phi * (b - a);
      fd = logLikNb(counts, mu, Math.exp(d));
    } else {
      b = d;
      d = c;
      fd = fc;
      c = b - phi * (b - a);
      fc = logLikNb(counts, mu, Math.exp(c));
    }
  }
  const bestLogR = 0.5 * (a + b);
  const r = Math.exp(bestLogR);
  return { r, ll: logLikNb(counts, mu, r) };
}

function fitZipEm(counts: number[], mean: number, nZeros: number): { pi: number; lambda: number; ll: number } {
  const n = counts.length;
  const zeroFrac = nZeros / n;
  let pi = Math.min(0.95, Math.max(0.05, zeroFrac * 0.5));
  let lambda = Math.max(1e-6, mean / (1 - pi));

  for (let iter = 0; iter < 100; iter++) {
    const expNegLam = Math.exp(-lambda);
    const pZeroMix = pi + (1 - pi) * expNegLam;
    const zWeight = pZeroMix > 0 ? pi / pZeroMix : 0;
    const sumZ = nZeros * zWeight;
    const sumX = mean * n;
    pi = Math.min(0.999, Math.max(0, sumZ / n));
    const denom = n - sumZ;
    lambda = denom > 1e-9 ? Math.max(1e-9, sumX / denom) : mean;
  }

  let ll = 0;
  const lnLam = Math.log(lambda);
  const logZero = Math.log(Math.max(1e-300, pi + (1 - pi) * Math.exp(-lambda)));
  const logOneMinusPi = Math.log(Math.max(1e-300, 1 - pi));
  for (let i = 0; i < n; i++) {
    const x = counts[i];
    if (x === 0) {
      ll += logZero;
    } else {
      ll += logOneMinusPi + x * lnLam - lambda - lgamma(x + 1);
    }
  }
  return { pi, lambda, ll };
}

export function computeCountOverdispersion(counts: number[]): CountOverdispersionResult {
  if (!Array.isArray(counts) || counts.length < 5) {
    return { ok: false, error: "Provide at least 5 non-negative integer counts." };
  }
  let sum = 0;
  let nZeros = 0;
  for (let i = 0; i < counts.length; i++) {
    const x = counts[i];
    if (!Number.isFinite(x) || !Number.isInteger(x) || x < 0) {
      return { ok: false, error: `Count at index ${i + 1} must be a non-negative integer.` };
    }
    sum += x;
    if (x === 0) nZeros++;
  }
  const n = counts.length;
  const mean = sum / n;
  if (mean <= 0) {
    return { ok: false, error: "All counts are zero; sample mean must be > 0." };
  }

  let ss = 0;
  for (let i = 0; i < n; i++) {
    const d = counts[i] - mean;
    ss += d * d;
  }
  const variance = ss / (n - 1);
  const fanoFactor = variance / mean;
  const observedZeroFrac = nZeros / n;
  const expectedPoissonZeroFrac = Math.exp(-mean);

  const pearsonChi2 = ((n - 1) * variance) / mean;
  const pOverdispersion = Math.min(1, Math.max(0, 1 - centralChiSquareCdf(pearsonChi2, n - 1)));

  const llPoisson = logLikPoisson(counts, mean);
  const aicPoisson = -2 * llPoisson + 2;
  const bicPoisson = -2 * llPoisson + Math.log(n);

  let nbSizeR: number | null = null;
  let llNb = llPoisson;
  if (variance > mean) {
    const nb = maximizeNbLogLik(counts, mean);
    // r at the search ceiling (e^10) means the MLE is r -> infinity (Poisson limit).
    if (nb.ll >= llPoisson && nb.r < Math.exp(9.5)) {
      nbSizeR = nb.r;
      llNb = nb.ll;
    }
  }
  const aicNb = -2 * llNb + 4;
  const bicNb = -2 * llNb + 2 * Math.log(n);
  const lrtNb = Math.max(0, 2 * (llNb - llPoisson));
  const pLrtNb = lrtNb <= 1e-12 ? 1 : 0.5 * (1 - centralChiSquareCdf(lrtNb, 1));

  let zipPi = 0;
  let zipLambda = mean;
  let llZip = llPoisson;
  if (nZeros > 0) {
    const zip = fitZipEm(counts, mean, nZeros);
    if (zip.ll >= llPoisson) {
      zipPi = zip.pi;
      zipLambda = zip.lambda;
      llZip = zip.ll;
    }
  }
  const aicZip = -2 * llZip + 4;
  const bicZip = -2 * llZip + 2 * Math.log(n);

  let recommendedModel: RecommendedCountModel = "Poisson";
  let bestAic = aicPoisson;
  if (aicNb < bestAic) {
    recommendedModel = "Negative Binomial";
    bestAic = aicNb;
  }
  if (aicZip < bestAic) {
    recommendedModel = "Zero-Inflated Poisson";
  }

  const tableData: TableData = {
    columns: ["Model", "LogLik", "AIC", "BIC", "Key Parameters"],
    rows: [
      ["Poisson", llPoisson.toFixed(2), aicPoisson.toFixed(2), bicPoisson.toFixed(2), `λ = ${mean.toFixed(3)}`],
      [
        "Negative Binomial",
        llNb.toFixed(2),
        aicNb.toFixed(2),
        bicNb.toFixed(2),
        nbSizeR !== null ? `μ = ${mean.toFixed(3)}, r = ${nbSizeR.toFixed(3)}` : "Converges to Poisson",
      ],
      [
        "Zero-Inflated Poisson",
        llZip.toFixed(2),
        aicZip.toFixed(2),
        bicZip.toFixed(2),
        `π = ${zipPi.toFixed(3)}, λ = ${zipLambda.toFixed(3)}`,
      ],
      [
        "Dispersion Summary",
        `Fano = ${fanoFactor.toFixed(3)}`,
        `χ² = ${pearsonChi2.toFixed(2)}`,
        `p = ${pOverdispersion < 1e-4 ? pOverdispersion.toExponential(2) : pOverdispersion.toFixed(4)}`,
        `Recommended: ${recommendedModel}`,
      ],
    ],
  };

  return {
    ok: true,
    n,
    mean,
    variance,
    fanoFactor,
    pearsonChi2,
    pOverdispersion,
    observedZeroFrac,
    expectedPoissonZeroFrac,
    llPoisson,
    aicPoisson,
    bicPoisson,
    nbSizeR,
    llNb,
    aicNb,
    bicNb,
    lrtNb,
    pLrtNb,
    zipPi,
    zipLambda,
    llZip,
    aicZip,
    bicZip,
    recommendedModel,
    tableData,
  };
}
