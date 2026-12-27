// Time-Series Autocorrelation (ACF/PACF), Ljung-Box Q, Durbin-Watson & Runs Test (Roadmap S2-67).
import { centralChiSquareCdf, normalCdf, normalQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export interface LagMetric {
  lag: number;
  acf: number;
  pacf: number;
  significant: boolean;
}

export interface AutocorrelationInput {
  series: number[];
  maxLag?: number;
  alpha?: number;
}

export interface AutocorrelationSuccess {
  ok: true;
  n: number;
  maxLag: number;
  alpha: number;
  band: number;
  lags: LagMetric[];
  ljungBoxQ: number;
  pLjungBox: number;
  durbinWatson: number;
  runsZ: number | null;
  pRuns: number | null;
  verdict: "Positive autocorrelation" | "Negative autocorrelation" | "No strong autocorrelation";
  tableData: TableData;
}

export interface AutocorrelationError {
  ok: false;
  error: string;
}

export type AutocorrelationResult = AutocorrelationSuccess | AutocorrelationError;

export function parseNumericSeries(
  text: string,
): { ok: true; series: number[] } | { ok: false; error: string } {
  const trimmed = text.trim();
  if (!trimmed) {
    return { ok: false, error: "Enter at least 6 numeric observations." };
  }
  const tokens = trimmed.split(/[,\s;]+/);
  const series: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].trim() === "") {
      return { ok: false, error: `Token ${i + 1} is empty.` };
    }
    const val = Number(tokens[i]);
    if (!Number.isFinite(val)) {
      return { ok: false, error: `Value "${tokens[i]}" is not a finite number.` };
    }
    series.push(val);
  }
  if (series.length < 6) {
    return { ok: false, error: "Provide at least 6 observations for autocorrelation diagnostics." };
  }
  return { ok: true, series };
}

/** Levinson-Durbin recursion returning PACF phi_11 .. phi_KK from ACF r_1 .. r_K. */
export function computePacfFromAcf(acf: number[]): number[] {
  const m = acf.length;
  const pacf: number[] = new Array<number>(m).fill(0);
  if (m === 0) return pacf;

  let prev: number[] = [];
  for (let k = 1; k <= m; k++) {
    let num = acf[k - 1];
    let den = 1;
    for (let j = 1; j < k; j++) {
      num -= prev[j - 1] * acf[k - 1 - j];
      den -= prev[j - 1] * acf[j - 1];
    }
    const phiKK = Math.abs(den) > 1e-12 ? Math.max(-1, Math.min(1, num / den)) : 0;
    const next = new Array<number>(k).fill(0);
    next[k - 1] = phiKK;
    for (let j = 1; j < k; j++) {
      next[j - 1] = prev[j - 1] - phiKK * prev[k - 1 - j];
    }
    pacf[k - 1] = phiKK;
    prev = next;
  }
  return pacf;
}

export function computeAutocorrelation(input: AutocorrelationInput): AutocorrelationResult {
  const { series, alpha = 0.05 } = input;
  if (!Array.isArray(series) || series.length < 6) {
    return { ok: false, error: "Series must contain at least 6 finite observations." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Alpha must be strictly between 0 and 1." };
  }
  const n = series.length;
  const maxLag = input.maxLag !== undefined ? input.maxLag : Math.min(10, Math.floor(n / 3));
  if (!Number.isInteger(maxLag) || maxLag < 1 || maxLag > n - 2) {
    return { ok: false, error: `maxLag must be an integer between 1 and ${n - 2}.` };
  }

  let sum = 0;
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(series[i])) {
      return { ok: false, error: `Observation ${i + 1} is not finite.` };
    }
    sum += series[i];
  }
  const mean = sum / n;
  const e = series.map((x) => x - mean);
  let c0 = 0;
  for (let i = 0; i < n; i++) c0 += e[i] * e[i];
  if (c0 <= 0) {
    return { ok: false, error: "Constant series has zero variance; autocorrelation is undefined." };
  }

  const acf: number[] = [];
  for (let k = 1; k <= maxLag; k++) {
    let num = 0;
    for (let t = k; t < n; t++) {
      num += e[t] * e[t - k];
    }
    acf.push(num / c0);
  }
  const pacf = computePacfFromAcf(acf);
  const band = normalQuantile(1 - alpha / 2) / Math.sqrt(n);

  let qSum = 0;
  for (let k = 1; k <= maxLag; k++) {
    qSum += (acf[k - 1] * acf[k - 1]) / (n - k);
  }
  const ljungBoxQ = n * (n + 2) * qSum;
  const pLjungBox = Math.min(1, Math.max(0, 1 - centralChiSquareCdf(ljungBoxQ, maxLag)));

  let dwNum = 0;
  for (let t = 1; t < n; t++) {
    const diff = e[t] - e[t - 1];
    dwNum += diff * diff;
  }
  const durbinWatson = dwNum / c0;

  // Wald-Wolfowitz runs test around the median
  const sorted = [...series].sort((a, b) => a - b);
  const median =
    n % 2 === 1 ? sorted[(n - 1) / 2] : 0.5 * (sorted[n / 2 - 1] + sorted[n / 2]);
  const signs: number[] = [];
  let n1 = 0;
  let n2 = 0;
  for (let i = 0; i < n; i++) {
    if (series[i] > median) {
      signs.push(1);
      n1++;
    } else if (series[i] < median) {
      signs.push(-1);
      n2++;
    }
  }
  let runsZ: number | null = null;
  let pRuns: number | null = null;
  if (n1 >= 2 && n2 >= 2) {
    let runs = 1;
    for (let i = 1; i < signs.length; i++) {
      if (signs[i] !== signs[i - 1]) runs++;
    }
    const nt = n1 + n2;
    const expected = (2 * n1 * n2) / nt + 1;
    const varR = (2 * n1 * n2 * (2 * n1 * n2 - nt)) / (nt * nt * (nt - 1));
    if (varR > 0) {
      runsZ = (runs - expected) / Math.sqrt(varR);
      pRuns = Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(runsZ)))));
    }
  }

  let verdict: AutocorrelationSuccess["verdict"] = "No strong autocorrelation";
  // DW alone (no n/regressor critical values) must not drive the verdict.
  if (acf[0] > band && pLjungBox < alpha) {
    verdict = "Positive autocorrelation";
  } else if (acf[0] < -band && pLjungBox < alpha) {
    verdict = "Negative autocorrelation";
  }

  const lags: LagMetric[] = acf.map((r, i) => ({
    lag: i + 1,
    acf: r,
    pacf: pacf[i],
    significant: Math.abs(r) > band,
  }));

  const rows: (string | null)[][] = lags.map((l) => [
    String(l.lag),
    l.acf.toFixed(4),
    l.pacf.toFixed(4),
    `±${band.toFixed(3)}`,
    l.significant ? "Sig" : "NS",
  ]);
  const tableData: TableData = {
    columns: ["Lag", "ACF", "PACF", `${Math.round((1 - alpha) * 100)}% Band`, "Flag"],
    rows,
  };

  return {
    ok: true,
    n,
    maxLag,
    alpha,
    band,
    lags,
    ljungBoxQ,
    pLjungBox,
    durbinWatson,
    runsZ,
    pRuns,
    verdict,
    tableData,
  };
}
