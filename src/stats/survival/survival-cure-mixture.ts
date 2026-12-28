// Parametric Exponential/Weibull Mixture Cure Survival Model (EM) (Roadmap S2-171).
import type { TableData } from "../../store/types";

export type Result<T> = { ok: true } & T | { ok: false; error: string };
const VALID_DIST = ["exponential", "weibull"] as const;
export type CureDistribution = (typeof VALID_DIST)[number];

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface CureObs {
  time: number;
  event: 0 | 1;
}

export function parseCureSurvivalText(text: string): Result<{ obs: CureObs[] }> {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const obs: CureObs[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\t;]+/).map((p) => p.trim());
    if (parts.length !== 2) return { ok: false, error: `Row ${i + 1}: expected 2 columns (time, event).` };
    if (i === 0 && parseStrictFinite(parts[0]) === null && parseStrictFinite(parts[1]) === null) continue;
    const t = parseStrictFinite(parts[0]);
    const e = parseStrictFinite(parts[1]);
    if (t === null || t <= 0) return { ok: false, error: `Row ${i + 1}: time must be finite and > 0.` };
    if (e !== 0 && e !== 1) return { ok: false, error: `Row ${i + 1}: event must be 0 (censored) or 1 (event).` };
    obs.push({ time: t, event: e });
  }
  if (obs.length < 6) return { ok: false, error: "Need at least 6 survival observations." };
  return { ok: true, obs };
}

export interface MixtureCureResult {
  distribution: CureDistribution;
  cureFraction: number;
  scaleLambda: number;
  shapeK: number;
  uncuredMedian: number;
  landmarkTime: number;
  popSurvivalAtLandmark: number;
  logLik: number;
  aic: number;
  mallerZhouPlateau: boolean;
  iterations: number;
  tableData: TableData;
}

export function computeMixtureCureModel(input: {
  obs: CureObs[];
  distribution?: string;
  landmarkTime?: number;
}): Result<MixtureCureResult> {
  const { obs, distribution = "weibull", landmarkTime } = input ?? {};
  if (!VALID_DIST.includes(distribution as CureDistribution)) {
    return { ok: false, error: `distribution must be one of ${VALID_DIST.join(", ")}.` };
  }
  const dist = distribution as CureDistribution;
  if (!Array.isArray(obs) || obs.length < 6) return { ok: false, error: "Need at least 6 observations." };
  let nEvents = 0;
  let nCens = 0;
  let maxEvent = 0;
  let maxCens = 0;
  let sumT = 0;
  for (const o of obs) {
    if (!Number.isFinite(o.time) || o.time <= 0) return { ok: false, error: "All survival times must be finite and > 0." };
    if (o.event !== 0 && o.event !== 1) return { ok: false, error: "Event indicator must be 0 or 1." };
    sumT += o.time;
    if (o.event === 1) {
      nEvents++;
      if (o.time > maxEvent) maxEvent = o.time;
    } else {
      nCens++;
      if (o.time > maxCens) maxCens = o.time;
    }
  }
  if (nEvents < 2) return { ok: false, error: "Need at least 2 observed events (event = 1)." };
  if (nCens < 1) return { ok: false, error: "Need at least 1 censored observation (event = 0) to identify cure fraction." };

  const lm = landmarkTime ?? Math.max(maxEvent, maxCens) * 0.5;
  if (!Number.isFinite(lm) || lm <= 0) return { ok: false, error: "landmarkTime must be finite and > 0." };

  const n = obs.length;
  let pi = Math.min(0.8, Math.max(0.05, (nCens / n) * 0.5));
  let k = 1.0;
  let lambda = sumT / nEvents;

  const sU = (t: number, lam: number, shape: number) => Math.exp(-Math.pow(t / lam, shape));
  const fU = (t: number, lam: number, shape: number) =>
    (shape / lam) * Math.pow(t / lam, shape - 1) * Math.exp(-Math.pow(t / lam, shape));

  const weibullQ = (shape: number, w: number[]) => {
    let sumWTk = 0;
    let sumLogT = 0;
    for (let i = 0; i < n; i++) {
      sumWTk += w[i] * Math.pow(obs[i].time, shape);
      if (obs[i].event === 1) sumLogT += Math.log(obs[i].time);
    }
    const lam = Math.pow(sumWTk / nEvents, 1 / shape);
    // Weighted uncured Weibull log-likelihood
    return nEvents * Math.log(shape) - nEvents * shape * Math.log(lam) + (shape - 1) * sumLogT - nEvents;
  };

  let iterations = 0;
  const w = new Array<number>(n);
  for (let iter = 1; iter <= 150; iter++) {
    iterations = iter;
    const prevPi = pi;
    const prevLam = lambda;
    const prevK = k;
    let sumW = 0;
    for (let i = 0; i < n; i++) {
      if (obs[i].event === 1) {
        w[i] = 1;
      } else {
        const su = sU(obs[i].time, lambda, k);
        const den = pi + (1 - pi) * su;
        w[i] = den > 0 ? ((1 - pi) * su) / den : 0;
      }
      sumW += w[i];
    }
    pi = Math.min(0.99, Math.max(0, 1 - sumW / n));
    if (dist === "exponential") {
      k = 1;
      let sumWT = 0;
      for (let i = 0; i < n; i++) sumWT += w[i] * obs[i].time;
      lambda = Math.max(1e-8, sumWT / nEvents);
    } else {
      // Golden-section search over k in [0.25, 5.0]
      let a = 0.25;
      let b = 5.0;
      const phi = (Math.sqrt(5) - 1) / 2;
      let c = b - phi * (b - a);
      let d = a + phi * (b - a);
      let fc = weibullQ(c, w);
      let fd = weibullQ(d, w);
      for (let g = 0; g < 35; g++) {
        if (fc < fd) {
          a = c;
          c = d;
          fc = fd;
          d = a + phi * (b - a);
          fd = weibullQ(d, w);
        } else {
          b = d;
          d = c;
          fd = fc;
          c = b - phi * (b - a);
          fc = weibullQ(c, w);
        }
      }
      k = 0.5 * (a + b);
      let sumWTk = 0;
      for (let i = 0; i < n; i++) sumWTk += w[i] * Math.pow(obs[i].time, k);
      lambda = Math.max(1e-8, Math.pow(sumWTk / nEvents, 1 / k));
    }
    if (Math.abs(pi - prevPi) < 1e-8 && Math.abs(lambda - prevLam) < 1e-8 * Math.max(lambda, prevLam) && Math.abs(k - prevK) < 1e-8) break;
  }

  let logLik = 0;
  for (let i = 0; i < n; i++) {
    const p = obs[i].event === 1
      ? (1 - pi) * fU(obs[i].time, lambda, k)
      : pi + (1 - pi) * sU(obs[i].time, lambda, k);
    logLik += Math.log(Math.max(1e-30, p));
  }
  const nParams = dist === "exponential" ? 2 : 3;
  const aic = 2 * nParams - 2 * logLik;
  const uncuredMedian = lambda * Math.pow(Math.LN2, 1 / k);
  const popSurvivalAtLandmark = pi + (1 - pi) * sU(lm, lambda, k);
  const mallerZhouPlateau = maxCens > maxEvent;

  const tableData: TableData = {
    columns: ["Parameter", "Value", "Note"],
    rows: [
      ["Cure fraction (π)", `${(pi * 100).toFixed(2)}%`, dist],
      ["Uncured scale (λ)", lambda.toFixed(4), dist === "weibull" ? `shape k=${k.toFixed(3)}` : "exponential (k=1)"],
      ["Uncured median", uncuredMedian.toFixed(4), "Among non-cured"],
      [`S_pop(${lm.toFixed(2)})`, `${(popSurvivalAtLandmark * 100).toFixed(2)}%`, "Mixture survival"],
      ["Log-likelihood / AIC", `${logLik.toFixed(2)} / ${aic.toFixed(2)}`, `${iterations} EM iters`],
      ["Maller–Zhou plateau", mallerZhouPlateau ? "Yes" : "No", `maxC=${maxCens.toFixed(1)}, maxE=${maxEvent.toFixed(1)}`],
    ],
  };

  return {
    ok: true, distribution: dist, cureFraction: pi, scaleLambda: lambda, shapeK: k,
    uncuredMedian, landmarkTime: lm, popSurvivalAtLandmark, logLik, aic, mallerZhouPlateau, iterations, tableData,
  };
}
