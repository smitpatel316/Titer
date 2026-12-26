// Pure 2×2 contingency risk-ratio, odds-ratio, Woolf/Katz CIs & exact Fisher test (Roadmap S2-19).
import { lgamma, normalQuantile } from "../distributions";

export interface Contingency2x2 {
  exposedEvent: number;
  exposedNoEvent: number;
  unexposedEvent: number;
  unexposedNoEvent: number;
}

export interface EstimateCi {
  value: number | null;
  ciLow: number | null;
  ciHigh: number | null;
}

export interface RiskRatioResult {
  riskExposed: number;
  riskUnexposed: number;
  relativeRisk: EstimateCi;
  oddsRatio: EstimateCi;
  riskDifference: EstimateCi;
  attributableRiskPct: number | null;
  nnt: { value: number | null; label: "NNT" | "NNH" | "No difference" };
  fisherExactPValue: number;
  continuityCorrected: boolean;
}

function logHypergeom(a: number, b: number, c: number, d: number): number {
  const n = a + b + c + d;
  return (
    lgamma(a + b + 1) +
    lgamma(c + d + 1) +
    lgamma(a + c + 1) +
    lgamma(b + d + 1) -
    lgamma(n + 1) -
    lgamma(a + 1) -
    lgamma(b + 1) -
    lgamma(c + 1) -
    lgamma(d + 1)
  );
}

function fisherExactTwoSided(aObs: number, bObs: number, cObs: number, dObs: number): number {
  const r1 = aObs + bObs;
  const r2 = cObs + dObs;
  const c1 = aObs + cObs;
  const pObs = Math.exp(logHypergeom(aObs, bObs, cObs, dObs));

  const aMin = Math.max(0, c1 - r2);
  const aMax = Math.min(r1, c1);
  let pSum = 0;
  for (let a = aMin; a <= aMax; a++) {
    const b = r1 - a;
    const c = c1 - a;
    const d = r2 - c;
    const p = Math.exp(logHypergeom(a, b, c, d));
    if (p <= pObs * (1 + 1e-12) + 1e-15) {
      pSum += p;
    }
  }
  return Math.min(1, pSum);
}

export function computeContingencyRiskMetrics(
  counts: Contingency2x2,
  opts?: { alpha?: number; continuityCorrection?: boolean },
): RiskRatioResult | { error: string } {
  const raw = [
    counts.exposedEvent,
    counts.exposedNoEvent,
    counts.unexposedEvent,
    counts.unexposedNoEvent,
  ];
  if (raw.some((v) => !Number.isInteger(v) || v < 0)) {
    return { error: "All 2×2 counts must be non-negative integers." };
  }
  const [a0, b0, c0, d0] = raw as [number, number, number, number];
  if (a0 + b0 === 0 || c0 + d0 === 0) {
    return { error: "Both exposed and unexposed row totals must be > 0." };
  }

  const alpha = opts?.alpha ?? 0.05;
  const z = normalQuantile(1 - alpha / 2);
  const fisherExactPValue = fisherExactTwoSided(a0, b0, c0, d0);

  const hasZero = a0 === 0 || b0 === 0 || c0 === 0 || d0 === 0;
  const applyCc = Boolean(opts?.continuityCorrection && hasZero);
  const a = applyCc ? a0 + 0.5 : a0;
  const b = applyCc ? b0 + 0.5 : b0;
  const c = applyCc ? c0 + 0.5 : c0;
  const d = applyCc ? d0 + 0.5 : d0;

  const r1 = a + b;
  const r2 = c + d;
  const riskExposed = a / r1;
  const riskUnexposed = c / r2;

  // Relative Risk (Katz log CI)
  let relativeRisk: EstimateCi;
  if (a > 0 && c > 0) {
    const rr = riskExposed / riskUnexposed;
    const seLogRr = Math.sqrt(1 / a - 1 / r1 + 1 / c - 1 / r2);
    relativeRisk = {
      value: rr,
      ciLow: Math.exp(Math.log(rr) - z * seLogRr),
      ciHigh: Math.exp(Math.log(rr) + z * seLogRr),
    };
  } else {
    relativeRisk = { value: null, ciLow: null, ciHigh: null };
  }

  // Odds Ratio (Woolf log CI)
  let oddsRatio: EstimateCi;
  if (a > 0 && b > 0 && c > 0 && d > 0) {
    const or = (a * d) / (b * c);
    const seLogOr = Math.sqrt(1 / a + 1 / b + 1 / c + 1 / d);
    oddsRatio = {
      value: or,
      ciLow: Math.exp(Math.log(or) - z * seLogOr),
      ciHigh: Math.exp(Math.log(or) + z * seLogOr),
    };
  } else {
    oddsRatio = { value: null, ciLow: null, ciHigh: null };
  }

  // Risk Difference (Wald CI)
  const rd = a0 / (a0 + b0) - c0 / (c0 + d0);
  const p1 = a0 / (a0 + b0);
  const p2 = c0 / (c0 + d0);
  const seRd = Math.sqrt((p1 * (1 - p1)) / (a0 + b0) + (p2 * (1 - p2)) / (c0 + d0));
  const riskDifference: EstimateCi = {
    value: rd,
    ciLow: rd - z * seRd,
    ciHigh: rd + z * seRd,
  };

  const attributableRiskPct =
    relativeRisk.value !== null && relativeRisk.value > 1
      ? ((relativeRisk.value - 1) / relativeRisk.value) * 100
      : null;

  const nnt =
    Math.abs(rd) < 1e-12
      ? { value: null, label: "No difference" as const }
      : { value: 1 / Math.abs(rd), label: rd > 0 ? ("NNH" as const) : ("NNT" as const) };

  return {
    riskExposed: p1,
    riskUnexposed: p2,
    relativeRisk,
    oddsRatio,
    riskDifference,
    attributableRiskPct,
    nnt,
    fisherExactPValue,
    continuityCorrected: applyCc,
  };
}
