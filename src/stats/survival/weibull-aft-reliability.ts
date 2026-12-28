// Censored 2-Parameter Weibull AFT & Reliability Suite (Roadmap S2-99).
import { centralChiSquareCdf, lgamma } from "../distributions";
import type { TableData } from "../../store/types";

export interface SurvivalRow {
  time: number;
  event: 0 | 1;
}

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseSurvivalRows(
  text: string,
): { ok: true; rows: SurvivalRow[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) {
    return { ok: false, error: "Enter time, event rows (event: 1=failed, 0=censored)." };
  }

  const rows: SurvivalRow[] = [];
  for (let idx = 0; idx < lines.length; idx++) {
    const parts = lines[idx].split(/[\s,;]+/).filter((s) => s.length > 0);
    if (parts.length < 2) {
      if (idx === 0 && /[a-zA-Z]/.test(lines[idx])) continue;
      return { ok: false, error: `Line ${idx + 1}: expected "time, event".` };
    }
    const t = parseStrictFinite(parts[0]);
    const e = parseStrictFinite(parts[1]);
    if (t === null || e === null) {
      if (idx === 0 && /[a-zA-Z]/.test(lines[idx])) continue;
      return { ok: false, error: `Line ${idx + 1}: invalid numeric value.` };
    }
    if (t <= 0) {
      return { ok: false, error: `Line ${idx + 1}: time must be strictly positive.` };
    }
    if (e !== 0 && e !== 1) {
      return { ok: false, error: `Line ${idx + 1}: event must be 0 (censored) or 1 (event).` };
    }
    rows.push({ time: t, event: e });
  }
  if (rows.length === 0) {
    return { ok: false, error: "No valid time, event rows found." };
  }
  return { ok: true, rows };
}

export function weibullProfileScore(rows: SurvivalRow[], k: number): number {
  let d = 0;
  let sumLogTEvent = 0;
  let maxLogT = -Infinity;
  for (const r of rows) {
    const lt = Math.log(r.time);
    if (lt > maxLogT) maxLogT = lt;
    if (r.event === 1) {
      d++;
      sumLogTEvent += lt;
    }
  }
  // Stabilize sums by shifting log(t) by maxLogT so k*lt never overflows
  let sumTk = 0;
  let sumTkLogT = 0;
  for (const r of rows) {
    const lt = Math.log(r.time);
    const w = Math.exp(k * (lt - maxLogT));
    sumTk += w;
    sumTkLogT += w * lt;
  }
  return 1 / k + sumLogTEvent / d - sumTkLogT / sumTk;
}

export type WeibullResult =
  | {
      ok: true;
      n: number;
      events: number;
      censored: number;
      shapeK: number;
      scaleLambda: number;
      b10Life: number;
      medianLife: number;
      b90Life: number;
      meanLife: number;
      llWeibull: number;
      llExp: number;
      lrtStat: number;
      pLrtExp: number;
      scoreResidual: number;
      hazardRegime:
        | "Infant Mortality (Decreasing)"
        | "Constant (Exponential-like)"
        | "Wear-Out (Increasing)";
      tableData: TableData;
    }
  | { ok: false; error: string };

function weibullLogLik(rows: SurvivalRow[], k: number, lambda: number): number {
  const lnK = Math.log(k);
  const lnLam = Math.log(lambda);
  let ll = 0;
  for (const r of rows) {
    const lt = Math.log(r.time);
    const z = lt - lnLam;
    if (r.event === 1) {
      ll += lnK - lnLam + (k - 1) * z;
    }
    ll -= Math.exp(k * z);
  }
  return ll;
}

export function fitWeibullReliability(rows: SurvivalRow[]): WeibullResult {
  const n = rows.length;
  if (n < 5) {
    return { ok: false, error: "At least 5 observations are required." };
  }
  let events = 0;
  let minEventT = Infinity;
  let maxEventT = -Infinity;
  for (const r of rows) {
    if (!Number.isFinite(r.time) || r.time <= 0) {
      return { ok: false, error: "All times must be finite and strictly positive." };
    }
    if (r.event !== 0 && r.event !== 1) {
      return { ok: false, error: "Event indicators must be 0 or 1." };
    }
    if (r.event === 1) {
      events++;
      if (r.time < minEventT) minEventT = r.time;
      if (r.time > maxEventT) maxEventT = r.time;
    }
  }
  if (events < 3) {
    return { ok: false, error: "At least 3 uncensored events (event=1) are required." };
  }
  if (maxEventT <= minEventT) {
    return { ok: false, error: "Uncensored event times must not all be identical." };
  }

  let lo = 0.05;
  let hi = 20;
  while (lo > 1e-4 && weibullProfileScore(rows, lo) <= 0) {
    lo *= 0.5;
  }
  // Tight event times (CV ~ 0.001) have shape k ~ 1000; the score is
  // log-shift stabilized, so expansion is safe far beyond the old cap.
  while (hi < 1e6 && weibullProfileScore(rows, hi) >= 0) {
    hi *= 2;
  }
  if (weibullProfileScore(rows, lo) <= 0 || weibullProfileScore(rows, hi) >= 0) {
    return { ok: false, error: "Could not bracket Weibull shape parameter k." };
  }

  for (let iter = 0; iter < 60; iter++) {
    const mid = 0.5 * (lo + hi);
    const g = weibullProfileScore(rows, mid);
    if (g > 0) lo = mid;
    else hi = mid;
  }
  const shapeK = 0.5 * (lo + hi);
  const scoreResidual = weibullProfileScore(rows, shapeK);

  // Compute scale lambda safely via log-sum-exp
  let maxLogT = -Infinity;
  for (const r of rows) {
    const lt = Math.log(r.time);
    if (lt > maxLogT) maxLogT = lt;
  }
  let sumShifted = 0;
  for (const r of rows) {
    sumShifted += Math.exp(shapeK * (Math.log(r.time) - maxLogT));
  }
  const lnScale = maxLogT + (Math.log(sumShifted) - Math.log(events)) / shapeK;
  const scaleLambda = Math.exp(lnScale);

  const b10Life = scaleLambda * Math.pow(-Math.log(0.9), 1 / shapeK);
  const medianLife = scaleLambda * Math.pow(Math.LN2, 1 / shapeK);
  const b90Life = scaleLambda * Math.pow(-Math.log(0.1), 1 / shapeK);
  const meanLife = scaleLambda * Math.exp(lgamma(1 + 1 / shapeK));

  const llWeibull = weibullLogLik(rows, shapeK, scaleLambda);
  // Scale-safe exponential MLE: a plain sum of times overflows at
  // t ~ 1e308, making llExp = -Infinity and the LRT fabricated.
  const maxT = rows.reduce((m, r) => Math.max(m, r.time), 0);
  const lambdaExp = maxT * (rows.reduce((s, r) => s + r.time / maxT, 0) / events);
  const llExp = weibullLogLik(rows, 1, lambdaExp);
  const lrtStat = Math.max(0, 2 * (llWeibull - llExp));
  const pLrtExp = Math.max(0, Math.min(1, 1 - centralChiSquareCdf(lrtStat, 1)));
  if (
    ![shapeK, scaleLambda, b10Life, medianLife, b90Life, meanLife, llWeibull, llExp, lrtStat].every(
      (v) => Number.isFinite(v),
    )
  ) {
    return { ok: false, error: "Weibull fit overflowed double precision; rescale the times." };
  }

  const hazardRegime =
    shapeK < 0.9
      ? "Infant Mortality (Decreasing)"
      : shapeK > 1.1
        ? "Wear-Out (Increasing)"
        : "Constant (Exponential-like)";

  const fmtP = pLrtExp < 1e-4 && pLrtExp > 0 ? pLrtExp.toExponential(2) : pLrtExp.toFixed(4);
  const tableData: TableData = {
    columns: ["Metric", "Estimate", "Notes"],
    rows: [
      ["Shape (k)", shapeK.toFixed(4), hazardRegime],
      ["Scale (λ)", scaleLambda.toFixed(4), "63.2% characteristic life"],
      ["B10 Life", b10Life.toFixed(4), "10% failure quantile"],
      ["Median Life (B50)", medianLife.toFixed(4), "50% failure quantile"],
      ["B90 Life", b90Life.toFixed(4), "90% failure quantile"],
      ["Mean Life (MTTF)", meanLife.toFixed(4), "λ · Γ(1 + 1/k)"],
      ["LRT vs Exp (k=1)", lrtStat.toFixed(3), `p = ${fmtP}`],
      ["Counts", `${n} total`, `${events} events, ${n - events} censored`],
    ],
  };

  return {
    ok: true,
    n,
    events,
    censored: n - events,
    shapeK,
    scaleLambda,
    b10Life,
    medianLife,
    b90Life,
    meanLife,
    llWeibull,
    llExp,
    lrtStat,
    pLrtExp,
    scoreResidual,
    hazardRegime,
    tableData,
  };
}
