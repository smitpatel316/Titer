// 1D Local-Level Kalman Filter & RTS Fixed-Interval Smoother (Roadmap S2-121).
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseSeries(
  text: string,
): { ok: true; values: number[] } | { ok: false; error: string } {
  const tokens = text
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  if (tokens.length === 0) {
    return { ok: false, error: "Enter at least 5 numeric observations." };
  }
  const values: number[] = [];
  for (const tok of tokens) {
    const v = parseStrictFinite(tok);
    if (v === null) {
      return { ok: false, error: `Invalid numeric observation: "${tok}".` };
    }
    values.push(v);
  }
  return { ok: true, values };
}

export type KalmanResult =
  | {
      ok: true;
      n: number;
      q: number;
      r: number;
      xFilt: number[];
      pFilt: number[];
      xSmooth: number[];
      pSmooth: number[];
      steadyStateGain: number;
      meanPFilt: number;
      meanPSmooth: number;
      rmseFilt: number;
      rmseSmooth: number;
      logLik: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function runKalmanFilterSmoother(
  observations: number[],
  q: number,
  r: number,
): KalmanResult {
  const n = observations.length;
  if (n < 5) {
    return { ok: false, error: "At least 5 observations are required." };
  }
  if (!Number.isFinite(q) || !Number.isFinite(r) || q <= 0 || r <= 0) {
    return { ok: false, error: "Process variance Q and observation variance R must be finite and > 0." };
  }
  if (observations.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All observations must be finite numbers." };
  }

  const xPred = new Array<number>(n);
  const pPred = new Array<number>(n);
  const xFilt = new Array<number>(n);
  const pFilt = new Array<number>(n);

  xPred[0] = observations[0];
  pPred[0] = r;
  xFilt[0] = observations[0];
  pFilt[0] = r;

  // Conditional (on the first observation) innovation log-likelihood.
  let logLik = 0;
  for (let t = 1; t < n; t++) {
    xPred[t] = xFilt[t - 1];
    pPred[t] = pFilt[t - 1] + q;
    const nu = observations[t] - xPred[t];
    const S = pPred[t] + r;
    const K = pPred[t] / S;
    xFilt[t] = xPred[t] + K * nu;
    pFilt[t] = (1 - K) * pPred[t];
    logLik += -0.5 * (Math.log(2 * Math.PI * S) + (nu * nu) / S);
  }

  const xSmooth = new Array<number>(n);
  const pSmooth = new Array<number>(n);
  xSmooth[n - 1] = xFilt[n - 1];
  pSmooth[n - 1] = pFilt[n - 1];
  for (let t = n - 2; t >= 0; t--) {
    const G = pFilt[t] / pPred[t + 1];
    xSmooth[t] = xFilt[t] + G * (xSmooth[t + 1] - xPred[t + 1]);
    pSmooth[t] = pFilt[t] + G * G * (pSmooth[t + 1] - pPred[t + 1]);
  }

  const meanPFilt = pFilt.reduce((s, v) => s + v, 0) / n;
  const meanPSmooth = pSmooth.reduce((s, v) => s + v, 0) / n;
  const rmseFilt = Math.sqrt(
    observations.reduce((s, z, i) => s + (z - xFilt[i]) * (z - xFilt[i]), 0) / n,
  );
  const rmseSmooth = Math.sqrt(
    observations.reduce((s, z, i) => s + (z - xSmooth[i]) * (z - xSmooth[i]), 0) / n,
  );

  // Analytic steady-state gain: K solves K^2/(1-K) = Q/R. The final
  // finite-sample gain can be far from this when Q << R and n is small.
  const a = Math.sqrt(q) / Math.sqrt(r);
  const steadyStateGain =
    a < 1 ? (2 * a) / (a + Math.sqrt(a * a + 4)) : 2 / (1 + Math.sqrt(1 + 4 / (a * a)));

  const outputs = [
    ...xFilt,
    ...pFilt,
    ...xSmooth,
    ...pSmooth,
    steadyStateGain,
    meanPFilt,
    meanPSmooth,
    rmseFilt,
    rmseSmooth,
    logLik,
  ];
  if (outputs.some((v) => !Number.isFinite(v))) {
    return {
      ok: false,
      error: "Inputs overflow double precision; rescale the observations, Q, and R.",
    };
  }

  return {
    ok: true,
    n,
    q,
    r,
    xFilt,
    pFilt,
    xSmooth,
    pSmooth,
    steadyStateGain,
    meanPFilt,
    meanPSmooth,
    rmseFilt,
    rmseSmooth,
    logLik,
    tableData: {
      columns: ["t", "Observed", "Filtered", "Smoothed", "SD Smooth"],
      rows: observations.map((z, i) => [
        String(i + 1),
        z.toFixed(3),
        xFilt[i].toFixed(3),
        xSmooth[i].toFixed(3),
        Math.sqrt(Math.max(pSmooth[i], 0)).toFixed(3),
      ]),
    },
  };
}
