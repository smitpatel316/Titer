// Parametric Survival & Hazard Rate Suite: Exponential & Weibull MLE (Roadmap S2-47).
import { centralChiSquareCdf, normalQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export interface SurvivalObs {
  time: number;
  event: 0 | 1;
}

export interface ParametricSurvivalOptions {
  alpha?: number;
  milestoneTime?: number;
}

export interface ParametricSurvivalResult {
  nTotal: number;
  nEvents: number;
  alpha: number;
  milestoneTime: number;
  expRate: number;
  expScale: number;
  expMedian: number;
  expMedianCiLow: number;
  expMedianCiHigh: number;
  expMilestoneS: number;
  llExp: number;
  aicExp: number;
  weibullShape: number;
  weibullShapeSe: number;
  weibullScale: number;
  weibullScaleSe: number;
  weibullMedian: number;
  weibullMedianCiLow: number;
  weibullMedianCiHigh: number;
  weibullMilestoneS: number;
  llWeibull: number;
  aicWeibull: number;
  lrChi2: number;
  lrPValue: number;
  hazardTrend: string;
  table: TableData;
}

function fmt(v: number, digits = 3): string {
  if (!Number.isFinite(v)) return "—";
  if (Math.abs(v) > 0 && Math.abs(v) < 1e-4) return v.toExponential(2);
  return v.toFixed(digits);
}

export function fitParametricSurvival(
  obs: SurvivalObs[],
  opts: ParametricSurvivalOptions = {},
): ParametricSurvivalResult | { error: string } {
  const alpha = opts.alpha ?? 0.05;
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { error: "Alpha must be strictly between 0 and 1." };
  }
  if (!Array.isArray(obs) || obs.length < 2) {
    return { error: "Provide at least 2 survival observations." };
  }

  let nEvents = 0;
  let sumTime = 0;
  let sumLnAll = 0;
  let sumLnEvents = 0;
  const distinctEventTimes = new Set<number>();

  for (let i = 0; i < obs.length; i++) {
    const o = obs[i]!;
    if (!Number.isFinite(o.time) || o.time <= 0) {
      return { error: `Observation ${i + 1} must have a finite positive time.` };
    }
    if (o.event !== 0 && o.event !== 1) {
      return { error: `Observation ${i + 1} event must be 0 (censored) or 1 (event).` };
    }
    sumTime += o.time;
    const lt = Math.log(o.time);
    sumLnAll += lt;
    if (o.event === 1) {
      nEvents++;
      sumLnEvents += lt;
      distinctEventTimes.add(o.time);
    }
  }

  if (nEvents < 2) {
    return { error: "Need at least 2 observed events to fit Weibull/Exponential MLE." };
  }
  if (distinctEventTimes.size < 2) {
    return { error: "Need at least 2 distinct event times to estimate Weibull shape." };
  }

  const zCrit = normalQuantile(1 - alpha / 2);

  // Exponential MLE
  const expRate = nEvents / sumTime;
  const expScale = 1 / expRate;
  const expMedian = Math.LN2 / expRate;
  const rateFactor = Math.exp(zCrit / Math.sqrt(nEvents));
  const expMedianCiLow = expMedian / rateFactor;
  const expMedianCiHigh = expMedian * rateFactor;
  const llExp = nEvents * Math.log(expRate) - nEvents;
  const aicExp = 2 - 2 * llExp;

  // Normalize times by geometric mean to prevent overflow in u_i^k
  const lnGeo = sumLnAll / obs.length;
  const lnU = obs.map((o) => Math.log(o.time) - lnGeo);
  const meanEventLnU = sumLnEvents / nEvents - lnGeo;

  const evalG = (k: number): { g: number; dg: number; sumUk: number } => {
    // Log-sum-exp shift for numerical stability at large k
    let maxLog = -Infinity;
    const logs = new Array<number>(obs.length);
    for (let i = 0; i < obs.length; i++) {
      const val = k * lnU[i]!;
      logs[i] = val;
      if (val > maxLog) maxLog = val;
    }
    let s0 = 0;
    let s1 = 0;
    let s2 = 0;
    for (let i = 0; i < obs.length; i++) {
      const w = Math.exp(logs[i]! - maxLog);
      const u = lnU[i]!;
      s0 += w;
      s1 += w * u;
      s2 += w * u * u;
    }
    const r1 = s1 / s0;
    const r2 = s2 / s0;
    const g = 1 / k + meanEventLnU - r1;
    const dg = -1 / (k * k) - (r2 - r1 * r1);
    return { g, dg, sumUk: s0 * Math.exp(maxLog) };
  };

  let lo = 1e-3;
  let hi = 100;
  let k = 1.0;

  let converged = false;
  for (let iter = 0; iter < 100; iter++) {
    const { g, dg } = evalG(k);
    if (Math.abs(g) < 1e-11) {
      converged = true;
      break;
    }
    if (g > 0) {
      lo = k;
    } else {
      hi = k;
    }
    let next = k - g / dg;
    if (!Number.isFinite(next) || next <= lo || next >= hi) {
      next = 0.5 * (lo + hi);
    }
    if (Math.abs(hi - lo) < 1e-10) {
      k = next;
      converged = true;
      break;
    }
    k = next;
  }

  if (!converged || !Number.isFinite(k) || k <= 0) {
    return { error: "Weibull shape MLE failed to converge." };
  }

  // Compute scale in log-space for overflow safety
  let maxLogFinal = -Infinity;
  const logsFinal = new Array<number>(obs.length);
  for (let i = 0; i < obs.length; i++) {
    const val = k * lnU[i]!;
    logsFinal[i] = val;
    if (val > maxLogFinal) maxLogFinal = val;
  }
  let s0Scaled = 0;
  for (let i = 0; i < obs.length; i++) {
    s0Scaled += Math.exp(logsFinal[i]! - maxLogFinal);
  }
  const lnScale = lnGeo + (maxLogFinal + Math.log(s0Scaled / nEvents)) / k;
  const weibullScale = Math.exp(lnScale);

  const llWeibull = nEvents * Math.log(k) - nEvents * k * lnScale + (k - 1) * sumLnEvents - nEvents;
  const aicWeibull = 4 - 2 * llWeibull;

  // Analytical observed Fisher information for θ = (k, ln(scale))
  let iKK = nEvents / (k * k);
  let iKS = 0;
  let iSS = 0;
  for (const o of obs) {
    const lRatio = Math.log(o.time) - lnScale;
    const z = Math.exp(k * lRatio);
    iKK += z * lRatio * lRatio;
    iKS += z * (1 + k * lRatio);
    iSS += k * k * z;
  }
  // Exact sign: ∂²(-ℓ)/∂k∂lnλ = Σ z (1 + k ln(t/λ)) - d; check: at MLE Σ z = d
  // Re-evaluate directly: ∂ℓ/∂lnλ = -d k + k Σ z => ∂²(-ℓ)/∂k∂lnλ = d - Σ z - k Σ z ln(t/λ) = -k Σ z ln(t/λ)
  // Wait: ∂²(-ℓ)/∂k∂lnλ = -k Σ z ln(t/λ) since d = Σ z!
  iKS = 0;
  for (const o of obs) {
    const lRatio = Math.log(o.time) - lnScale;
    const z = Math.exp(k * lRatio);
    iKS += -k * z * lRatio;
  }

  const det = iKK * iSS - iKS * iKS;
  let weibullShapeSe = NaN;
  let weibullScaleSe = NaN;
  let weibullMedianCiLow = NaN;
  let weibullMedianCiHigh = NaN;

  const weibullMedian = weibullScale * Math.pow(Math.LN2, 1 / k);

  if (Number.isFinite(det) && det > 1e-18) {
    const vKK = iSS / det;
    const vKS = -iKS / det;
    const vSS = iKK / det;
    weibullShapeSe = Math.sqrt(Math.max(0, vKK));
    weibullScaleSe = weibullScale * Math.sqrt(Math.max(0, vSS));

    // ln(median) = ln(scale) + ln(ln 2) / k
    const gK = -Math.log(Math.LN2) / (k * k);
    const gS = 1;
    const varLnMed = gK * gK * vKK + 2 * gK * gS * vKS + gS * gS * vSS;
    const seLnMed = Math.sqrt(Math.max(0, varLnMed));
    weibullMedianCiLow = weibullMedian * Math.exp(-zCrit * seLnMed);
    weibullMedianCiHigh = weibullMedian * Math.exp(zCrit * seLnMed);
  }

  const lrChi2 = Math.max(0, 2 * (llWeibull - llExp));
  const lrPValue = Math.max(0, Math.min(1, 1 - centralChiSquareCdf(lrChi2, 1)));

  let hazardTrend: string;
  if (lrPValue >= alpha) {
    hazardTrend = "Constant hazard (≈ Exponential)";
  } else if (k > 1) {
    hazardTrend = "Increasing hazard (k > 1)";
  } else {
    hazardTrend = "Decreasing hazard (k < 1)";
  }

  const milestoneTime =
    opts.milestoneTime !== undefined && Number.isFinite(opts.milestoneTime) && opts.milestoneTime > 0
      ? opts.milestoneTime
      : weibullMedian;

  const expMilestoneS = Math.exp(-expRate * milestoneTime);
  const weibullMilestoneS = Math.exp(-Math.pow(milestoneTime / weibullScale, k));

  const ciPct = Math.round((1 - alpha) * 100);
  const table: TableData = {
    columns: ["Model", "Shape (k)", "Scale (λ)", "Median", `${ciPct}% CI Low`, `${ciPct}% CI High`, "AIC"],
    rows: [
      [
        "Exponential",
        "1.000",
        fmt(expScale),
        fmt(expMedian),
        fmt(expMedianCiLow),
        fmt(expMedianCiHigh),
        fmt(aicExp, 2),
      ],
      [
        "Weibull",
        fmt(k),
        fmt(weibullScale),
        fmt(weibullMedian),
        fmt(weibullMedianCiLow),
        fmt(weibullMedianCiHigh),
        fmt(aicWeibull, 2),
      ],
    ],
  };

  return {
    nTotal: obs.length,
    nEvents,
    alpha,
    milestoneTime,
    expRate,
    expScale,
    expMedian,
    expMedianCiLow,
    expMedianCiHigh,
    expMilestoneS,
    llExp,
    aicExp,
    weibullShape: k,
    weibullShapeSe,
    weibullScale,
    weibullScaleSe,
    weibullMedian,
    weibullMedianCiLow,
    weibullMedianCiHigh,
    weibullMilestoneS,
    llWeibull,
    aicWeibull,
    lrChi2,
    lrPValue,
    hazardTrend,
    table,
  };
}
