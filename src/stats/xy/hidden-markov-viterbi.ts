// 2-State Gaussian Hidden Markov Model (Scaled Forward + Log-Viterbi) (Roadmap S2-137).
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseObservationSeries(
  text: string,
): { ok: true; values: number[] } | { ok: false; error: string } {
  const tokens = text
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  if (tokens.length === 0) {
    return { ok: false, error: "Enter at least 6 numeric observations." };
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

function logGaussPdf(x: number, mu: number, sd: number): number {
  // x - mu overflows for opposite-sign extremes (1e308 vs -1e308) even
  // when z itself is modest because sd is also huge.
  const diff = x - mu;
  const z = Number.isFinite(diff) ? diff / sd : x / sd - mu / sd;
  return -Math.log(sd) - 0.5 * Math.log(2 * Math.PI) - 0.5 * z * z;
}

export type HmmViterbiResult =
  | {
      ok: true;
      n: number;
      states: (0 | 1)[];
      state0Count: number;
      state1Count: number;
      switches: number;
      logLik: number;
      pi0: number;
      pi1: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function decodeGaussianHmm2(input: {
  observations: number[];
  mu0: number;
  sd0: number;
  mu1: number;
  sd1: number;
  p00: number;
  p11: number;
}): HmmViterbiResult {
  const { observations, mu0, sd0, mu1, sd1, p00, p11 } = input;
  const n = observations.length;
  if (n < 6) {
    return { ok: false, error: "At least 6 observations are required for 2-state HMM decoding." };
  }
  if (n > 20000) {
    return { ok: false, error: "At most 20000 observations are supported." };
  }
  if (![mu0, sd0, mu1, sd1, p00, p11].every((v) => Number.isFinite(v))) {
    return { ok: false, error: "All HMM parameters must be finite numbers." };
  }
  if (mu0 === mu1 && sd0 === sd1) {
    // Equal means with different sds are identifiable (variance regimes);
    // only identical emission distributions are degenerate.
    return { ok: false, error: "State emission distributions must differ (μ and σ both equal)." };
  }
  if (sd0 <= 0 || sd1 <= 0) {
    return { ok: false, error: "State standard deviations σ0 and σ1 must be > 0." };
  }
  if (p00 <= 0 || p00 >= 1 || p11 <= 0 || p11 >= 1) {
    return { ok: false, error: "Self-transition probabilities p00 and p11 must lie strictly in (0, 1)." };
  }
  if (observations.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All observations must be finite numbers." };
  }

  const p01 = 1 - p00;
  const p10 = 1 - p11;
  const pi0 = p10 / (p01 + p10);
  const pi1 = 1 - pi0;

  // Scaled forward algorithm in log-offset space for exact log-likelihood
  let logLik = 0;
  let a0 = 0;
  let a1 = 0;
  {
    const lp0 = Math.log(pi0) + logGaussPdf(observations[0], mu0, sd0);
    const lp1 = Math.log(pi1) + logGaussPdf(observations[0], mu1, sd1);
    const m = Math.max(lp0, lp1);
    const e0 = Math.exp(lp0 - m);
    const e1 = Math.exp(lp1 - m);
    const s = e0 + e1;
    a0 = e0 / s;
    a1 = e1 / s;
    logLik += m + Math.log(s);
  }
  for (let t = 1; t < n; t++) {
    const pred0 = Math.max(a0 * p00 + a1 * p10, 1e-300);
    const pred1 = Math.max(a0 * p01 + a1 * p11, 1e-300);
    const lp0 = Math.log(pred0) + logGaussPdf(observations[t], mu0, sd0);
    const lp1 = Math.log(pred1) + logGaussPdf(observations[t], mu1, sd1);
    const m = Math.max(lp0, lp1);
    const e0 = Math.exp(lp0 - m);
    const e1 = Math.exp(lp1 - m);
    const s = e0 + e1;
    a0 = e0 / s;
    a1 = e1 / s;
    logLik += m + Math.log(s);
  }

  // Log-space Viterbi dynamic programming
  const lp00 = Math.log(p00);
  const lp01 = Math.log(p01);
  const lp10 = Math.log(p10);
  const lp11 = Math.log(p11);

  const back0 = new Array<0 | 1>(n).fill(0);
  const back1 = new Array<0 | 1>(n).fill(0);
  let v0 = Math.log(pi0) + logGaussPdf(observations[0], mu0, sd0);
  let v1 = Math.log(pi1) + logGaussPdf(observations[0], mu1, sd1);

  for (let t = 1; t < n; t++) {
    const from0to0 = v0 + lp00;
    const from1to0 = v1 + lp10;
    const bestPrev0: 0 | 1 = from0to0 >= from1to0 ? 0 : 1;
    const nv0 = (bestPrev0 === 0 ? from0to0 : from1to0) + logGaussPdf(observations[t], mu0, sd0);
    back0[t] = bestPrev0;

    const from0to1 = v0 + lp01;
    const from1to1 = v1 + lp11;
    const bestPrev1: 0 | 1 = from0to1 >= from1to1 ? 0 : 1;
    const nv1 = (bestPrev1 === 0 ? from0to1 : from1to1) + logGaussPdf(observations[t], mu1, sd1);
    back1[t] = bestPrev1;

    v0 = nv0;
    v1 = nv1;
  }

  const states = new Array<0 | 1>(n);
  states[n - 1] = v0 >= v1 ? 0 : 1;
  for (let t = n - 2; t >= 0; t--) {
    states[t] = states[t + 1] === 0 ? back0[t + 1] : back1[t + 1];
  }

  if (!Number.isFinite(logLik)) {
    // Observations astronomically far from both states (z^2 overflow)
    // made every emission -Infinity: forward weights became NaN and
    // Viterbi tie-broke to an all-state-0 path with logLik = NaN.
    return {
      ok: false,
      error: "Observations are too far from both state distributions (log-likelihood underflows); check μ/σ scale.",
    };
  }

  let state0Count = 0;
  let state1Count = 0;
  let switches = 0;
  for (let t = 0; t < n; t++) {
    if (states[t] === 0) state0Count++;
    else state1Count++;
    if (t > 0 && states[t] !== states[t - 1]) switches++;
  }

  return {
    ok: true,
    n,
    states,
    state0Count,
    state1Count,
    switches,
    logLik,
    pi0,
    pi1,
    tableData: {
      columns: ["t", "Observation", "Decoded State"],
      rows: observations.map((val, i) => [String(i + 1), val.toFixed(3), `State ${states[i]}`]),
    },
  };
}
