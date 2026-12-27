// Landmark Conditional Survival & Nelson-Aalen Cumulative Hazard Suite (Roadmap S2-87).
import { centralChiSquareQuantile, normalQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export interface SurvivalEventObs {
  time: number;
  event: 0 | 1;
}

export interface LandmarkHazardSuccess {
  ok: true;
  n: number;
  events: number;
  totalFollowUp: number;
  landmarkT1: number;
  targetT2: number;
  nAtRiskAfterT1: number;
  kmAtT1: number;
  kmAtT2: number;
  conditionalSurvival: number;
  conditionalSe: number;
  conditionalCiLow: number;
  conditionalCiHigh: number;
  nelsonAalenT2: number;
  nelsonAalenSe: number;
  naCiLow: number;
  naCiHigh: number;
  expRate: number;
  expRateCiLow: number;
  expRateCiHigh: number;
  expMedian: number;
  tableData: TableData;
}

export interface LandmarkHazardError {
  ok: false;
  error: string;
}

export type LandmarkHazardResult = LandmarkHazardSuccess | LandmarkHazardError;

export function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function parseSurvivalEvents(
  text: string,
): { ok: true; obs: SurvivalEventObs[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 4) {
    return { ok: false, error: "Enter at least 4 (time, event) observations." };
  }

  let start = 0;
  const first = lines[0].split(/[,\t;\s]+/);
  if (first.every((t) => parseStrictFinite(t) === null)) {
    if (first.length !== 2) {
      return { ok: false, error: "Header must have 2 columns (time, event)." };
    }
    start = 1;
  }

  const dataLines = lines.slice(start);
  if (dataLines.length < 4) {
    return { ok: false, error: "Enter at least 4 numeric (time, event) rows." };
  }

  const obs: SurvivalEventObs[] = [];
  for (let i = 0; i < dataLines.length; i++) {
    const tokens = dataLines[i].split(/[,\t;\s]+/);
    if (tokens.length !== 2) {
      return { ok: false, error: `Row ${i + 1} expected 2 columns (time, event), got ${tokens.length}.` };
    }
    const time = parseStrictFinite(tokens[0]);
    const event = parseStrictFinite(tokens[1]);
    if (time === null || time < 0) {
      return { ok: false, error: `Row ${i + 1} time must be non-negative.` };
    }
    if (event !== 0 && event !== 1) {
      return { ok: false, error: `Row ${i + 1} event must be 0 (censored) or 1 (event).` };
    }
    obs.push({ time, event });
  }
  return { ok: true, obs };
}

export function analyzeLandmarkHazard(input: {
  obs: SurvivalEventObs[];
  landmarkT1: number;
  targetT2: number;
  alpha?: number;
}): LandmarkHazardResult {
  const { obs, landmarkT1, targetT2, alpha = 0.05 } = input;
  if (!Array.isArray(obs) || obs.length < 4) {
    return { ok: false, error: "Survival analysis requires at least 4 observations." };
  }
  if (!Number.isFinite(landmarkT1) || !Number.isFinite(targetT2) || landmarkT1 < 0 || landmarkT1 >= targetT2) {
    return { ok: false, error: "Times must satisfy 0 <= landmark t₁ < target t₂." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Alpha must be strictly between 0 and 1." };
  }

  let events = 0;
  let totalFollowUp = 0;
  let nAtRiskAfterT1 = 0;
  for (let i = 0; i < obs.length; i++) {
    const o = obs[i];
    if (!Number.isFinite(o.time) || o.time < 0) {
      return { ok: false, error: `Observation ${i + 1} time must be non-negative.` };
    }
    if (o.event !== 0 && o.event !== 1) {
      return { ok: false, error: `Observation ${i + 1} event must be 0 or 1.` };
    }
    events += o.event;
    totalFollowUp += o.time;
    if (o.time > landmarkT1) nAtRiskAfterT1++;
  }
  if (events < 1) {
    return { ok: false, error: "At least 1 event (event=1) is required." };
  }
  if (nAtRiskAfterT1 < 1) {
    return { ok: false, error: `No subjects remain at risk past landmark t₁ = ${landmarkT1}.` };
  }
  const maxTime = Math.max(...obs.map((o) => o.time));
  if (targetT2 > maxTime) {
    return {
      ok: false,
      error: `Target t₂ = ${targetT2} is beyond the maximum follow-up time ${maxTime}; KM/Nelson-Aalen are not estimable there.`,
    };
  }

  // Group events and censorings by distinct sorted event times
  const timesMap = new Map<number, { d: number; c: number }>();
  for (const o of obs) {
    const entry = timesMap.get(o.time) ?? { d: 0, c: 0 };
    if (o.event === 1) entry.d++;
    else entry.c++;
    timesMap.set(o.time, entry);
  }
  const uniqueTimes = [...timesMap.keys()].sort((a, b) => a - b);

  let nAtRisk = obs.length;
  let km = 1;
  let kmAtT1 = 1;
  let kmAtT2 = 1;
  let na = 0;
  let naVar = 0;
  let naAtT2 = 0;
  let naVarAtT2 = 0;
  let gwCondSum = 0;

  for (const t of uniqueTimes) {
    const { d, c } = timesMap.get(t)!;
    if (d > 0) {
      km *= 1 - d / nAtRisk;
      na += d / nAtRisk;
      naVar += d / (nAtRisk * nAtRisk);
      if (t > landmarkT1 && t <= targetT2 && nAtRisk > d) {
        gwCondSum += d / (nAtRisk * (nAtRisk - d));
      }
    }
    if (t <= landmarkT1) kmAtT1 = km;
    if (t <= targetT2) {
      kmAtT2 = km;
      naAtT2 = na;
      naVarAtT2 = naVar;
    }
    nAtRisk -= d + c;
  }

  const conditionalSurvival = kmAtT1 > 0 ? kmAtT2 / kmAtT1 : 0;
  const conditionalSe = conditionalSurvival * Math.sqrt(gwCondSum);
  const z = normalQuantile(1 - alpha / 2);
  const conditionalCiLow = Math.max(0, conditionalSurvival - z * conditionalSe);
  const conditionalCiHigh = Math.min(1, conditionalSurvival + z * conditionalSe);

  const nelsonAalenSe = Math.sqrt(naVarAtT2);
  let naCiLow = 0;
  let naCiHigh = 0;
  if (naAtT2 === 0) {
    // No events by t2: [0, 0] would claim certainty. Garwood upper
    // bound for a Poisson rate with 0 events over the person-time
    // exposure to t2, scaled to cumulative hazard at t2.
    const exposureToT2 = obs.reduce((a, o) => a + Math.min(o.time, targetT2), 0);
    if (exposureToT2 > 0) {
      naCiHigh =
        (centralChiSquareQuantile(1 - alpha / 2, 2) / (2 * exposureToT2)) * targetT2;
    }
  } else if (nelsonAalenSe > 0) {
    const seLog = nelsonAalenSe / naAtT2;
    naCiLow = naAtT2 * Math.exp(-z * seLog);
    naCiHigh = naAtT2 * Math.exp(z * seLog);
  }

  // Exponential MLE & exact Garwood chi-square CI
  const expRate = events / totalFollowUp;
  const expRateCiLow = centralChiSquareQuantile(alpha / 2, 2 * events) / (2 * totalFollowUp);
  const expRateCiHigh = centralChiSquareQuantile(1 - alpha / 2, 2 * (events + 1)) / (2 * totalFollowUp);
  const expMedian = Math.LN2 / expRate;

  const tableData: TableData = {
    columns: ["Metric", "Value", "Notes"],
    rows: [
      [`KM S(t₁ = ${landmarkT1})`, `${(kmAtT1 * 100).toFixed(2)}%`, `${nAtRiskAfterT1} at risk past t₁`],
      [`KM S(t₂ = ${targetT2})`, `${(kmAtT2 * 100).toFixed(2)}%`, `Overall survival to t₂`],
      [`Landmark S(t₂ | T > t₁)`, `${(conditionalSurvival * 100).toFixed(2)}%`, `${((1 - alpha) * 100).toFixed(0)}% CI: [${(conditionalCiLow * 100).toFixed(1)}%, ${(conditionalCiHigh * 100).toFixed(1)}%]`],
      [`Nelson–Aalen H(t₂)`, naAtT2.toFixed(4), `CI: [${naCiLow.toFixed(4)}, ${naCiHigh.toFixed(4)}]`],
      ["Exponential Hazard λ̂ (overall)", expRate.toFixed(5), `All follow-up; Garwood CI: [${expRateCiLow.toFixed(5)}, ${expRateCiHigh.toFixed(5)}]`],
      ["Exponential Median", expMedian.toFixed(2), `${events} events / ${totalFollowUp.toFixed(1)} follow-up`],
    ],
  };

  return {
    ok: true,
    n: obs.length,
    events,
    totalFollowUp,
    landmarkT1,
    targetT2,
    nAtRiskAfterT1,
    kmAtT1,
    kmAtT2,
    conditionalSurvival,
    conditionalSe,
    conditionalCiLow,
    conditionalCiHigh,
    nelsonAalenT2: naAtT2,
    nelsonAalenSe,
    naCiLow,
    naCiHigh,
    expRate,
    expRateCiLow,
    expRateCiHigh,
    expMedian,
    tableData,
  };
}
