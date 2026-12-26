// Pure survival log-rank sample-size & power planner: Schoenfeld & Freedman (Roadmap S2-12).
import { normalCdf, normalQuantile } from "../distributions";

export type SurvivalPowerMethod = "schoenfeld" | "freedman";

export interface SurvivalSampleSizeInput {
  hazardRatio: number;
  /** Two-sided alpha (default 0.05). */
  alpha?: number;
  /** Target power in (0, 1) (default 0.80). */
  power?: number;
  /** Ratio n_treatment / n_control (default 1 = 1:1). */
  allocationRatio?: number;
  /** Overall fraction of subjects expected to experience an event (default 1.0). */
  eventProbability?: number;
  method?: SurvivalPowerMethod;
}

export interface SurvivalSampleSizeResult {
  method: SurvivalPowerMethod;
  hazardRatio: number;
  alpha: number;
  power: number;
  allocationRatio: number;
  eventProbability: number;
  requiredEvents: number;
  nControl: number;
  nTreatment: number;
  nTotal: number;
}

export function computeSurvivalSampleSize(
  input: SurvivalSampleSizeInput,
): SurvivalSampleSizeResult | { error: string } {
  const hr = input.hazardRatio;
  const alpha = input.alpha ?? 0.05;
  const power = input.power ?? 0.8;
  const r = input.allocationRatio ?? 1;
  const pEvent = input.eventProbability ?? 1;
  const method = input.method ?? "schoenfeld";

  if (!Number.isFinite(hr) || hr <= 0 || hr === 1) {
    return { error: "Hazard ratio must be a positive finite number != 1." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 0.5) {
    return { error: "Alpha must lie strictly between 0 and 0.5." };
  }
  if (!Number.isFinite(power) || power <= 0 || power >= 1) {
    return { error: "Power must lie strictly between 0 and 1." };
  }
  if (power <= alpha / 2) {
    return {
      error: "Target power must exceed alpha/2 (below that floor the z-sum is negative and no event count is meaningful).",
    };
  }
  if (!Number.isFinite(r) || r <= 0) {
    return { error: "Allocation ratio must be strictly positive." };
  }
  if (!Number.isFinite(pEvent) || pEvent <= 0 || pEvent > 1) {
    return { error: "Event probability must lie in (0, 1]." };
  }

  const zAlpha = normalQuantile(1 - alpha / 2);
  const zBeta = normalQuantile(power);
  const zSumSq = (zAlpha + zBeta) ** 2;

  let rawEvents: number;
  if (method === "freedman") {
    rawEvents = (zSumSq * (r * hr + 1) ** 2) / (r * (hr - 1) ** 2);
  } else {
    const p1 = 1 / (1 + r);
    const p2 = r / (1 + r);
    rawEvents = zSumSq / (p1 * p2 * Math.log(hr) ** 2);
  }

  const requiredEvents = Math.ceil(rawEvents);
  const nTotalRaw = Math.ceil(requiredEvents / pEvent);
  const nControl = Math.ceil(nTotalRaw / (1 + r));
  const nTreatment = Math.ceil(nControl * r);

  return {
    method,
    hazardRatio: hr,
    alpha,
    power,
    allocationRatio: r,
    eventProbability: pEvent,
    requiredEvents,
    nControl,
    nTreatment,
    nTotal: nControl + nTreatment,
  };
}

/** Exact Schoenfeld power achieved with a given total event count D and hazard ratio. */
export function computeSurvivalPowerForEvents(
  events: number,
  hazardRatio: number,
  opts?: { alpha?: number; allocationRatio?: number },
): number | { error: string } {
  const alpha = opts?.alpha ?? 0.05;
  const r = opts?.allocationRatio ?? 1;
  if (!Number.isFinite(events) || events <= 0) {
    return { error: "Event count must be strictly positive." };
  }
  if (!Number.isFinite(hazardRatio) || hazardRatio <= 0 || hazardRatio === 1) {
    return { error: "Hazard ratio must be positive and != 1." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 0.5) {
    return { error: "Alpha must lie strictly between 0 and 0.5." };
  }
  if (!Number.isFinite(r) || r <= 0) {
    return { error: "Allocation ratio must be strictly positive." };
  }
  const zAlpha = normalQuantile(1 - alpha / 2);
  const p1 = 1 / (1 + r);
  const p2 = r / (1 + r);
  const z = Math.sqrt(events * p1 * p2) * Math.abs(Math.log(hazardRatio)) - zAlpha;
  return normalCdf(z);
}
