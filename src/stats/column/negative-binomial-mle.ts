// Negative Binomial (NB2) Profile MLE & Overdispersion LRT (Roadmap S2-116).
import { centralChiSquareCdf, lgamma } from "../distributions";
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseCountSeries(
  text: string,
): { ok: true; counts: number[] } | { ok: false; error: string } {
  const tokens = text
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  if (tokens.length === 0) {
    return { ok: false, error: "Enter at least 10 non-negative integer counts." };
  }
  const counts: number[] = [];
  for (const tok of tokens) {
    const v = parseStrictFinite(tok);
    if (v === null || !Number.isInteger(v) || v < 0) {
      return { ok: false, error: `Invalid non-negative integer count: "${tok}".` };
    }
    counts.push(v);
  }
  return { ok: true, counts };
}

function nb2LogLik(counts: number[], mu: number, r: number): number {
  const lnR = Math.log(r);
  const lnMu = Math.log(mu);
  const lnDen = Math.log(r + mu);
  const lgR = lgamma(r);
  let ll = 0;
  for (const y of counts) {
    ll += lgamma(y + r) - lgR - lgamma(y + 1) + r * (lnR - lnDen) + y * (lnMu - lnDen);
  }
  return ll;
}

export type NbMleResult =
  | {
      ok: true;
      n: number;
      meanMu: number;
      sampleVar: number;
      dispersionR: number;
      alphaDisp: number;
      varToMeanRatio: number;
      llNb: number;
      llPois: number;
      lrtStat: number;
      pValue: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function fitNegativeBinomialMle(counts: number[]): NbMleResult {
  const n = counts.length;
  if (n < 10) {
    return { ok: false, error: "At least 10 count observations are required." };
  }
  let sum = 0;
  for (const k of counts) {
    if (!Number.isInteger(k) || k < 0) {
      return { ok: false, error: "All counts must be non-negative integers." };
    }
    sum += k;
  }
  const meanMu = sum / n;
  if (!(meanMu > 0)) {
    return { ok: false, error: "At least one positive count is required." };
  }
  const sampleVar = counts.reduce((s, k) => s + (k - meanMu) * (k - meanMu), 0) / (n - 1);
  if (!(sampleVar > 0)) {
    return { ok: false, error: "Counts must have positive variance." };
  }

  const llPois = counts.reduce(
    (s, y) => s + y * Math.log(meanMu) - meanMu - lgamma(y + 1),
    0,
  );

  // Maximize profile log-likelihood over log(r) in [-6, 10]
  const loAll = -6;
  const hiAll = 10;
  const steps = 160;
  const step = (hiAll - loAll) / steps;
  let bestLogR = 0;
  let bestLl = -Infinity;
  for (let i = 0; i <= steps; i++) {
    const lr = loAll + i * step;
    const ll = nb2LogLik(counts, meanMu, Math.exp(lr));
    if (ll > bestLl) {
      bestLl = ll;
      bestLogR = lr;
    }
  }

  let a = Math.max(loAll, bestLogR - step);
  let b = Math.min(hiAll, bestLogR + step);
  const phi = (Math.sqrt(5) - 1) / 2;
  let c = b - phi * (b - a);
  let d = a + phi * (b - a);
  let fc = nb2LogLik(counts, meanMu, Math.exp(c));
  let fd = nb2LogLik(counts, meanMu, Math.exp(d));
  for (let iter = 0; iter < 40; iter++) {
    if (fc < fd) {
      a = c;
      c = d;
      fc = fd;
      d = a + phi * (b - a);
      fd = nb2LogLik(counts, meanMu, Math.exp(d));
    } else {
      b = d;
      d = c;
      fd = fc;
      c = b - phi * (b - a);
      fc = nb2LogLik(counts, meanMu, Math.exp(c));
    }
  }
  const dispersionR = Math.exp(0.5 * (a + b));
  const llNb = Math.max(llPois, nb2LogLik(counts, meanMu, dispersionR));
  const alphaDisp = 1 / dispersionR;
  const varToMeanRatio = 1 + meanMu / dispersionR;
  const lrtStat = Math.max(0, 2 * (llNb - llPois));
  const pValue =
    lrtStat <= 1e-12 ? 1 : Math.max(0, Math.min(1, 0.5 * (1 - centralChiSquareCdf(lrtStat, 1))));
  const fmtP = pValue < 1e-4 && pValue > 0 ? pValue.toExponential(2) : pValue.toFixed(4);

  const tableData: TableData = {
    columns: ["Metric", "Estimate", "Notes"],
    rows: [
      ["Mean (μ)", meanMu.toFixed(3), `Sample var = ${sampleVar.toFixed(2)}`],
      ["Dispersion (r)", dispersionR.toFixed(3), `α = 1/r = ${alphaDisp.toFixed(4)}`],
      ["Var / Mean Ratio", varToMeanRatio.toFixed(2), "1 + μ/r (1 = Poisson)"],
      ["LRT vs Poisson", lrtStat.toFixed(3), `p = ${fmtP} (50:50 boundary χ²₁)`],
    ],
  };

  return {
    ok: true,
    n,
    meanMu,
    sampleVar,
    dispersionR,
    alphaDisp,
    varToMeanRatio,
    llNb,
    llPois,
    lrtStat,
    pValue,
    tableData,
  };
}
