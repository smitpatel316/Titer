// Extreme Value Peak-Over-Threshold GPD Suite (Roadmap S2-100).
// Hosking & Wallis (1987) Probability-Weighted Moments (PWM) estimators.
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
    return { ok: false, error: "Enter at least 10 numeric observations." };
  }
  const values: number[] = [];
  for (const tok of tokens) {
    const v = parseStrictFinite(tok);
    if (v === null) {
      return { ok: false, error: `Invalid numeric token: "${tok}".` };
    }
    values.push(v);
  }
  return { ok: true, values };
}

function returnLevel(
  threshold: number,
  sigma: number,
  xi: number,
  zeta: number,
  period: number,
): number {
  const m = period * zeta;
  if (!(m > 0)) return NaN;
  if (Math.abs(xi) < 1e-6) {
    return threshold + sigma * Math.log(m);
  }
  return threshold + (sigma / xi) * (Math.pow(m, xi) - 1);
}

export type GpdResult =
  | {
      ok: true;
      n: number;
      nExceed: number;
      threshold: number;
      zeta: number;
      xi: number;
      sigma: number;
      period: number;
      returnLevelTarget: number;
      rl10: number;
      rl50: number;
      rl100: number;
      tailRegime:
        | "Heavy Tail (Fréchet/Pareto)"
        | "Exponential Tail (Gumbel)"
        | "Bounded Tail (Weibull)";
      exceedanceProb: (x: number) => number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function fitGpdPwm(
  values: number[],
  threshold: number,
  period = 100,
): GpdResult {
  if (values.length < 10) {
    return { ok: false, error: "At least 10 total observations are required." };
  }
  if (!Number.isFinite(threshold)) {
    return { ok: false, error: "Threshold must be a finite number." };
  }
  if (!Number.isFinite(period) || period <= 1) {
    return { ok: false, error: "Return period T must be greater than 1." };
  }
  for (const v of values) {
    if (!Number.isFinite(v)) {
      return { ok: false, error: "All observations must be finite numbers." };
    }
  }

  const exceedances = values
    .filter((v) => v > threshold)
    .map((v) => v - threshold)
    .sort((a, b) => a - b);

  const m = exceedances.length;
  if (m < 5) {
    return { ok: false, error: "At least 5 exceedances strictly above threshold are required." };
  }
  if (exceedances[m - 1] - exceedances[0] <= 1e-12) {
    return { ok: false, error: "Exceedances must have positive variance." };
  }

  // Hosking & Wallis (1987) probability-weighted moments a0, a1
  let sum0 = 0;
  let sum1 = 0;
  for (let j = 0; j < m; j++) {
    const p = (j + 1 - 0.35) / m;
    sum0 += exceedances[j];
    sum1 += (1 - p) * exceedances[j];
  }
  const a0 = sum0 / m;
  const a1 = sum1 / m;
  const denom = a0 - 2 * a1;
  if (!(denom > 1e-12)) {
    return { ok: false, error: "Degenerate PWM moments (a₀ − 2a₁ ≤ 0); try a different threshold." };
  }

  const xi = 2 - a0 / denom;
  const sigma = (2 * a0 * a1) / denom;
  if (!(sigma > 0) || !Number.isFinite(sigma) || !Number.isFinite(xi)) {
    return { ok: false, error: "Estimated GPD parameters are non-finite or non-positive." };
  }

  const zeta = m / values.length;
  const returnLevelTarget = returnLevel(threshold, sigma, xi, zeta, period);
  const rl10 = returnLevel(threshold, sigma, xi, zeta, 10);
  const rl50 = returnLevel(threshold, sigma, xi, zeta, 50);
  const rl100 = returnLevel(threshold, sigma, xi, zeta, 100);

  const tailRegime =
    xi > 0.05
      ? "Heavy Tail (Fréchet/Pareto)"
      : xi < -0.05
        ? "Bounded Tail (Weibull)"
        : "Exponential Tail (Gumbel)";

  const exceedanceProb = (x: number): number => {
    // Unconditional P(X > x): at the threshold this is zeta (the limit from
    // above), not 1. Below the threshold the POT model does not identify
    // the probability, so return NaN rather than a fabricated value.
    if (x < threshold) return NaN;
    if (x === threshold) return zeta;
    const y = x - threshold;
    if (Math.abs(xi) < 1e-6) {
      return zeta * Math.exp(-y / sigma);
    }
    const inner = 1 + (xi * y) / sigma;
    if (inner <= 0) return 0;
    return zeta * Math.pow(inner, -1 / xi);
  };

  const tableData: TableData = {
    columns: ["Metric", "Value", "Notes"],
    rows: [
      ["Threshold (u)", threshold.toFixed(3), `${m} / ${values.length} exceedances (ζ = ${zeta.toFixed(3)})`],
      ["Shape (ξ)", xi.toFixed(4), tailRegime],
      ["Scale (σ)", sigma.toFixed(4), "Hosking–Wallis PWM"],
      [`Return Level (T=${period})`, returnLevelTarget.toFixed(3), "Quantile exceeded every T obs"],
      ["Return Level (T=10)", rl10.toFixed(3), "10-observation level"],
      ["Return Level (T=50)", rl50.toFixed(3), "50-observation level"],
      ["Return Level (T=100)", rl100.toFixed(3), "100-observation level"],
    ],
  };

  return {
    ok: true,
    n: values.length,
    nExceed: m,
    threshold,
    zeta,
    xi,
    sigma,
    period,
    returnLevelTarget,
    rl10,
    rl50,
    rl100,
    tailRegime,
    exceedanceProb,
    tableData,
  };
}
