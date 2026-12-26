// Pure Kaplan-Meier Survival Estimator & Mantel-Cox Log-Rank Test (Roadmap S2-26).
import { centralChiSquareCdf, normalQuantile } from "../distributions";

export interface SurvivalObs {
  time: number;
  /** 1 = event occurred, 0 = right-censored. */
  event: 0 | 1;
}

export interface KmStep {
  time: number;
  nRisk: number;
  nEvents: number;
  nCensored: number;
  survival: number;
  se: number;
  ciLow: number;
  ciHigh: number;
}

export interface KmGroupSummary {
  n: number;
  events: number;
  censored: number;
  medianSurvival: number | null;
  rmst: number;
  maxTime: number;
  steps: KmStep[];
}

export interface LogRankComparison {
  groupA: KmGroupSummary;
  groupB: KmGroupSummary;
  observedA: number;
  expectedA: number;
  observedB: number;
  expectedB: number;
  chi2: number;
  pValue: number;
  significant: boolean;
  hazardRatio: number | null;
  hrCiLow: number | null;
  hrCiHigh: number | null;
  alpha: number;
}

export function computeKaplanMeier(
  obs: readonly SurvivalObs[],
  alpha = 0.05,
): KmGroupSummary | { error: string } {
  if (obs.length === 0) {
    return { error: "Survival group requires at least 1 observation." };
  }
  if (obs.some((o) => !Number.isFinite(o.time) || o.time < 0)) {
    return { error: "Survival times must be finite non-negative numbers." };
  }
  const sorted = [...obs].sort((a, b) => a.time - b.time);
  const times = [...new Set(sorted.map((o) => o.time))];
  const z = normalQuantile(1 - alpha / 2);

  let nRisk = sorted.length;
  let survival = 1;
  let greenwoodSum = 0;
  let eventsTotal = 0;
  let censoredTotal = 0;
  let medianSurvival: number | null = null;
  let rmst = 0;
  let prevTime = 0;
  let prevSurv = 1;
  const steps: KmStep[] = [];

  for (const t of times) {
    rmst += prevSurv * (t - prevTime);
    const atT = sorted.filter((o) => o.time === t);
    const d = atT.filter((o) => o.event === 1).length;
    const c = atT.length - d;
    eventsTotal += d;
    censoredTotal += c;

    if (d > 0) {
      survival *= 1 - d / nRisk;
      if (nRisk > d) greenwoodSum += d / (nRisk * (nRisk - d));
    }
    const se = survival * Math.sqrt(greenwoodSum);
    let ciLow = survival;
    let ciHigh = survival;
    if (survival > 0 && survival < 1 && greenwoodSum > 0) {
      const logS = Math.log(survival);
      const seLogLog = Math.sqrt(greenwoodSum) / Math.abs(logS);
      ciLow = Math.max(0, Math.min(1, survival ** Math.exp(z * seLogLog)));
      ciHigh = Math.max(0, Math.min(1, survival ** Math.exp(-z * seLogLog)));
    } else if (survival === 0) {
      ciLow = 0;
      ciHigh = 0;
    } else if (survival === 1) {
      ciLow = 1;
      ciHigh = 1;
    }

    if (medianSurvival === null && survival <= 0.5) {
      medianSurvival = t;
    }

    steps.push({
      time: t,
      nRisk,
      nEvents: d,
      nCensored: c,
      survival,
      se,
      ciLow,
      ciHigh,
    });

    nRisk -= d + c;
    prevTime = t;
    prevSurv = survival;
  }

  return {
    n: sorted.length,
    events: eventsTotal,
    censored: censoredTotal,
    medianSurvival,
    rmst,
    maxTime: times[times.length - 1]!,
    steps,
  };
}

export function compareSurvivalLogRank(
  groupAObs: readonly SurvivalObs[],
  groupBObs: readonly SurvivalObs[],
  alpha = 0.05,
): LogRankComparison | { error: string } {
  const groupA = computeKaplanMeier(groupAObs, alpha);
  if ("error" in groupA) return groupA;
  const groupB = computeKaplanMeier(groupBObs, alpha);
  if ("error" in groupB) return groupB;

  const eventTimes = [
    ...new Set(
      [...groupAObs, ...groupBObs].filter((o) => o.event === 1).map((o) => o.time),
    ),
  ].sort((a, b) => a - b);

  let observedA = 0;
  let expectedA = 0;
  let observedB = 0;
  let expectedB = 0;
  let variance = 0;

  for (const t of eventTimes) {
    const n1 = groupAObs.filter((o) => o.time >= t).length;
    const n2 = groupBObs.filter((o) => o.time >= t).length;
    const n = n1 + n2;
    const d1 = groupAObs.filter((o) => o.time === t && o.event === 1).length;
    const d2 = groupBObs.filter((o) => o.time === t && o.event === 1).length;
    const d = d1 + d2;
    if (n === 0 || d === 0) continue;

    observedA += d1;
    observedB += d2;
    const e1 = (n1 * d) / n;
    const e2 = (n2 * d) / n;
    expectedA += e1;
    expectedB += e2;
    if (n > 1) {
      variance += (n1 * n2 * d * (n - d)) / (n * n * (n - 1));
    }
  }

  const chi2 = variance > 0 ? ((observedA - expectedA) ** 2) / variance : 0;
  const pValue = variance > 0 ? Math.max(0, Math.min(1, 1 - centralChiSquareCdf(chi2, 1))) : 1;

  let hazardRatio: number | null = null;
  let hrCiLow: number | null = null;
  let hrCiHigh: number | null = null;
  if (observedA > 0 && expectedA > 0 && observedB > 0 && expectedB > 0) {
    hazardRatio = (observedA / expectedA) / (observedB / expectedB);
    const z = normalQuantile(1 - alpha / 2);
    const seLogHr = Math.sqrt(1 / expectedA + 1 / expectedB);
    hrCiLow = Math.exp(Math.log(hazardRatio) - z * seLogHr);
    hrCiHigh = Math.exp(Math.log(hazardRatio) + z * seLogHr);
  }

  return {
    groupA,
    groupB,
    observedA,
    expectedA,
    observedB,
    expectedB,
    chi2,
    pValue,
    significant: pValue < alpha,
    hazardRatio,
    hrCiLow,
    hrCiHigh,
    alpha,
  };
}
