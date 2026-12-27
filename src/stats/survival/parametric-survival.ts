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
  weibullEstimable: boolean;
  warnings: string[];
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

  if (nEvents < 1) {
    return { error: "Need at least 1 observed event to fit Exponential MLE." };
  }
  if (opts.milestoneTime !== undefined && (!Number.isFinite(opts.milestoneTime) || opts.milestoneTime <= 0)) {
    return { error: "Milestone time must be a positive finite number (omit it for the Weibull median)." };
  }
  // Exponential is defined with 1 event / 1 distinct event time; Weibull is
  // not — report it as not estimable instead of refusing the whole suite (C16).
  const weibullEstimable = nEvents >= 2 && distinctEventTimes.size >= 2;
  const warnings: string[] = [];
  if (!weibullEstimable) {
    warnings.push("Weibull shape not estimable (needs >= 2 events at >= 2 distinct times); Exponential fit only.");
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

  if (!weibullEstimable) {
    const milestoneTime = opts.milestoneTime ?? expMedian;
    const ciPct0 = Math.round((1 - alpha) * 100);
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
      expMilestoneS: Math.exp(-expRate * milestoneTime),
      llExp,
      aicExp,
      weibullShape: NaN,
      weibullShapeSe: NaN,
      weibullScale: NaN,
      weibullScaleSe: NaN,
      weibullMedian: NaN,
      weibullMedianCiLow: NaN,
      weibullMedianCiHigh: NaN,
      weibullMilestoneS: NaN,
      llWeibull: NaN,
      aicWeibull: NaN,
      lrChi2: NaN,
      lrPValue: NaN,
      hazardTrend: "Weibull not estimable — Exponential only",
      weibullEstimable,
      warnings,
      table: {
        columns: [
          "Model",
          "Shape (k)",
          "Scale (λ)",
          "Median",
          `${ciPct0}% CI Low`,
          `${ciPct0}% CI High`,
          "AIC",
          "Milestone S(t)",
          "LR p vs Exp",
          "Shape SE",
          "Scale SE",
        ],
        rows: [
          [
            "Exponential",
            "1.000",
            fmt(expScale),
            fmt(expMedian),
            fmt(expMedianCiLow),
            fmt(expMedianCiHigh),
            fmt(aicExp, 2),
            fmt(Math.exp(-expRate * milestoneTime)),
            "—",
            "—",
            "—",
          ],
          ["Weibull (not estimable)", "—", "—", "—", "—", "—", "—", "—", "—", "—", "—"],
        ],
      },
    };
  }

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

  // Expand the bracket until g actually changes sign — a fixed hi=100 silently
  // capped tight event times whose true shape is ~700 (C6). g is decreasing.
  let lo = 1e-3;
  let hi = 100;
  while (evalG(hi).g > 0 && hi < 1e9) hi *= 10;
  while (evalG(lo).g < 0 && lo > 1e-12) lo /= 10;
  if (evalG(hi).g > 0 || evalG(lo).g < 0) {
    return { error: "Weibull shape MLE is outside the searchable bracket [1e-12, 1e9]." };
  }
  let k = Math.min(Math.max(1.0, lo * 1.0001), hi * 0.9999);

  let converged = false;
  for (let iter = 0; iter < 300; iter++) {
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
    if (Math.abs(hi - lo) < 1e-10 * Math.max(1, k)) {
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
    // ∂²(-ℓ)/∂k∂lnλ = -k Σ z ln(t/λ) at the MLE (where Σ z = d).
    iKS += -k * z * lRatio;
    iSS += k * k * z;
  }

  const det = iKK * iSS - iKS * iKS;
  let weibullShapeSe = NaN;
  let weibullScaleSe = NaN;
  let weibullMedianCiLow = NaN;
  let weibullMedianCiHigh = NaN;

  const weibullMedian = weibullScale * Math.pow(Math.LN2, 1 / k);

  if (Number.isFinite(det) && det > 1e-18 * Math.max(1e-300, iKK * iSS)) {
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

  if (!Number.isFinite(weibullShapeSe)) {
    warnings.push("Weibull standard errors / median CI unavailable (singular Fisher information).");
  }

  const lrChi2 = Math.max(0, 2 * (llWeibull - llExp));
  const lrPValue = Math.max(0, Math.min(1, 1 - centralChiSquareCdf(lrChi2, 1)));

  let hazardTrend: string;
  if (lrPValue >= alpha) {
    hazardTrend = `No significant departure from constant hazard (LR p=${lrPValue < 0.0001 ? "<0.0001" : lrPValue.toFixed(4)}; not proof of Exponential)`;
  } else if (k > 1) {
    hazardTrend = "Increasing hazard (k > 1)";
  } else {
    hazardTrend = "Decreasing hazard (k < 1)";
  }

  const milestoneTime = opts.milestoneTime ?? weibullMedian;

  const expMilestoneS = Math.exp(-expRate * milestoneTime);
  const weibullMilestoneS = Math.exp(-Math.pow(milestoneTime / weibullScale, k));

  const ciPct = Math.round((1 - alpha) * 100);
  const table: TableData = {
    columns: [
      "Model",
      "Shape (k)",
      "Scale (λ)",
      "Median",
      `${ciPct}% CI Low`,
      `${ciPct}% CI High`,
      "AIC",
      "Milestone S(t)",
      "LR p vs Exp",
      "Shape SE",
      "Scale SE",
    ],
    rows: [
      [
        "Exponential",
        "1.000",
        fmt(expScale),
        fmt(expMedian),
        fmt(expMedianCiLow),
        fmt(expMedianCiHigh),
        fmt(aicExp, 2),
        fmt(expMilestoneS),
        "—",
        "—",
        "—",
      ],
      [
        "Weibull",
        fmt(k),
        fmt(weibullScale),
        fmt(weibullMedian),
        fmt(weibullMedianCiLow),
        fmt(weibullMedianCiHigh),
        fmt(aicWeibull, 2),
        fmt(weibullMilestoneS),
        lrPValue < 0.0001 ? "<0.0001" : lrPValue.toFixed(4),
        fmt(weibullShapeSe),
        fmt(weibullScaleSe),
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
    weibullEstimable,
    warnings,
    table,
  };
}
