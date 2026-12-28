// Exact Beta-Binomial BF_10 & Ly-Verhagen-Wagenmakers Correlation BF_10 (Roadmap S2-174).
import type { TableData } from "../../store/types";

export type Result<T> = { ok: true } & T | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function logGamma(z: number): number {
  const c = [
    76.1800917294715, -86.5053203294168, 24.0140982408309,
    -1.23173957245016, 0.00120865097386618, -5.395239384953e-6,
  ];
  let y = z;
  let tmp = z + 5.5;
  tmp -= (z + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += c[j] / ++y;
  return -tmp + Math.log((2.506628274631 * ser) / z);
}

function logBeta(a: number, b: number): number {
  return logGamma(a) + logGamma(b) - logGamma(a + b);
}

function betaInc(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  const cf = (xx: number, aa: number, bb: number): number => {
    const qab = aa + bb;
    const qap = aa + 1;
    const qam = aa - 1;
    let c = 1;
    let d = 1 - (qab * xx) / qap;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    d = 1 / d;
    let h = d;
    for (let m = 1; m <= 200; m++) {
      const m2 = 2 * m;
      let num = (m * (bb - m) * xx) / ((qam + m2) * (aa + m2));
      d = 1 + num * d;
      if (Math.abs(d) < 1e-30) d = 1e-30;
      c = 1 + num / c;
      if (Math.abs(c) < 1e-30) c = 1e-30;
      d = 1 / d;
      h *= d * c;
      num = (-(aa + m) * (qab + m) * xx) / ((aa + m2) * (qap + m2));
      d = 1 + num * d;
      if (Math.abs(d) < 1e-30) d = 1e-30;
      c = 1 + num / c;
      if (Math.abs(c) < 1e-30) c = 1e-30;
      d = 1 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1) < 1e-12) break;
    }
    return h;
  };
  return x < (a + 1) / (a + b + 2) ? (bt * cf(x, a, b)) / a : 1 - (bt * cf(1 - x, b, a)) / b;
}

function betaInv(p: number, a: number, b: number): number {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    if (betaInc(mid, a, b) < p) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

function jeffreysLabel(bf10: number): string {
  if (bf10 >= 100) return "Extreme evidence for H₁";
  if (bf10 >= 30) return "Very strong evidence for H₁";
  if (bf10 >= 10) return "Strong evidence for H₁";
  if (bf10 >= 3) return "Moderate evidence for H₁";
  if (bf10 > 1) return "Anecdotal evidence for H₁";
  if (bf10 === 1) return "No evidence";
  if (bf10 > 1 / 3) return "Anecdotal evidence for H₀";
  if (bf10 > 1 / 10) return "Moderate evidence for H₀";
  if (bf10 > 1 / 30) return "Strong evidence for H₀";
  return "Very strong / extreme for H₀";
}

/** 64-point composite midpoint / Gauss-Legendre-like rule on (-1, 1) via tanh-sinh for endpoint accuracy. */
function integrateCorrLikelihood(r: number, n: number, kappa: number): number {
  const m = 64;
  const h = 3.0 / m;
  const alphaPrior = 1 / kappa;
  const logNorm = Math.log(2) * (1 - 2 * alphaPrior) - logBeta(alphaPrior, alphaPrior);
  const logLikAt = (rho: number) => {
    const omr2 = 1 - rho * rho;
    if (omr2 <= 0) return -Infinity;
    const term = Math.max(1e-15, 1 - r * rho);
    // Jeffreys/Ly-Verhagen-Wagenmakers asymptotic marginal likelihood kernel
    const l = ((n - 1) / 2) * Math.log(omr2) - ((n - 1.5) / 1) * Math.log(term);
    const p = logNorm + (alphaPrior - 1) * Math.log(omr2);
    return l + p;
  };
  const logVals: number[] = [];
  const weights: number[] = [];
  let maxLog = -Infinity;
  for (let k = -m; k <= m; k++) {
    const u = k * h;
    const s = Math.sinh(u);
    const c = Math.cosh(u);
    const rho = Math.tanh(0.5 * Math.PI * s);
    const drho = (0.5 * Math.PI * c) / (Math.cosh(0.5 * Math.PI * s) ** 2);
    if (!Number.isFinite(drho) || drho <= 0 || Math.abs(rho) >= 1) continue;
    const lv = logLikAt(rho) + Math.log(drho * h);
    if (Number.isFinite(lv)) {
      logVals.push(lv);
      weights.push(1);
      if (lv > maxLog) maxLog = lv;
    }
  }
  let sum = 0;
  for (let i = 0; i < logVals.length; i++) sum += weights[i] * Math.exp(logVals[i] - maxLog);
  return maxLog + Math.log(sum);
}

export interface BinomialBfResult {
  bf10: number;
  bf01: number;
  logBf10: number;
  posteriorMean: number;
  ciLo: number;
  ciHi: number;
  probGtP0: number;
  evidence: string;
  tableData: TableData;
}

export function computeBinomialBf10(input: {
  k: number;
  n: number;
  p0?: number;
  alphaPrior?: number;
  betaPrior?: number;
}): Result<BinomialBfResult> {
  const { k, n, p0 = 0.5, alphaPrior = 1, betaPrior = 1 } = input ?? {};
  if (!Number.isInteger(n) || n < 1) return { ok: false, error: "n must be an integer >= 1." };
  if (!Number.isInteger(k) || k < 0 || k > n) return { ok: false, error: "k must be an integer with 0 <= k <= n." };
  if (!Number.isFinite(p0) || p0 <= 0 || p0 >= 1) return { ok: false, error: "p0 must be in (0, 1)." };
  if (!Number.isFinite(alphaPrior) || alphaPrior <= 0 || !Number.isFinite(betaPrior) || betaPrior <= 0) {
    return { ok: false, error: "Prior parameters alphaPrior and betaPrior must be > 0." };
  }
  const logBf10 = logBeta(alphaPrior + k, betaPrior + n - k) - logBeta(alphaPrior, betaPrior) -
    k * Math.log(p0) - (n - k) * Math.log(1 - p0);
  const bf10 = Math.exp(logBf10);
  const bf01 = 1 / bf10;
  const aPost = alphaPrior + k;
  const bPost = betaPrior + n - k;
  const posteriorMean = aPost / (aPost + bPost);
  const ciLo = betaInv(0.025, aPost, bPost);
  const ciHi = betaInv(0.975, aPost, bPost);
  const probGtP0 = 1 - betaInc(p0, aPost, bPost);
  const evidence = jeffreysLabel(bf10);
  const tableData: TableData = {
    columns: ["Metric", "Value", "Note"],
    rows: [
      ["BF₁₀", bf10 > 1e5 ? bf10.toExponential(3) : bf10.toFixed(4), evidence],
      ["BF₀₁", bf01 > 1e5 ? bf01.toExponential(3) : bf01.toFixed(4), `H₀: p = ${p0}`],
      ["Posterior mean", posteriorMean.toFixed(4), `Beta(${aPost}, ${bPost})`],
      ["95% Credible Interval", `[${ciLo.toFixed(4)}, ${ciHi.toFixed(4)}]`, "Equal-tailed"],
      ["P(p > p₀ | data)", `${(probGtP0 * 100).toFixed(2)}%`, `k=${k}, n=${n}`],
    ],
  };
  return { ok: true, bf10, bf01, logBf10, posteriorMean, ciLo, ciHi, probGtP0, evidence, tableData };
}

export interface CorrelationBfResult {
  bf10: number;
  bf01: number;
  logBf10: number;
  ciLo: number;
  ciHi: number;
  evidence: string;
  tableData: TableData;
}

export function computeCorrelationBf10(input: {
  r: number;
  n: number;
  kappa?: number;
}): Result<CorrelationBfResult> {
  const { r, n, kappa = 1 } = input ?? {};
  if (!Number.isFinite(r) || r <= -1 || r >= 1) return { ok: false, error: "Pearson r must be strictly in (-1, 1)." };
  if (!Number.isInteger(n) || n < 4) return { ok: false, error: "Sample size n must be an integer >= 4." };
  if (!Number.isFinite(kappa) || kappa <= 0 || kappa > 5) return { ok: false, error: "Prior scale kappa must be in (0, 5]." };
  const logBf10 = integrateCorrLikelihood(r, n, kappa);
  const bf10 = Math.exp(logBf10);
  const bf01 = 1 / bf10;
  const z = 0.5 * Math.log((1 + r) / (1 - r));
  const seZ = 1 / Math.sqrt(n - 3);
  const ciLo = Math.tanh(z - 1.959964 * seZ);
  const ciHi = Math.tanh(z + 1.959964 * seZ);
  const evidence = jeffreysLabel(bf10);
  const tableData: TableData = {
    columns: ["Metric", "Value", "Note"],
    rows: [
      ["BF₁₀", bf10 > 1e5 ? bf10.toExponential(3) : bf10.toFixed(4), evidence],
      ["BF₀₁", bf01 > 1e5 ? bf01.toExponential(3) : bf01.toFixed(4), `H₀: ρ = 0 (n=${n})`],
      ["Fisher-z 95% CI", `[${ciLo.toFixed(4)}, ${ciHi.toFixed(4)}]`, `r = ${r.toFixed(4)}`],
    ],
  };
  return { ok: true, bf10, bf01, logBf10, ciLo, ciHi, evidence, tableData };
}
