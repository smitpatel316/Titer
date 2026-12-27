// Classical Seasonal–Trend Decomposition (CMA + Wang–Smith–Hyndman Strengths) (Roadmap S2-103).
import type { TableData } from "../../store/types";

export type DecompMode = "additive" | "multiplicative";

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
    return { ok: false, error: "Enter numeric time-series observations." };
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

function variance(arr: number[]): number {
  const n = arr.length;
  if (n < 2) return 0;
  const mean = arr.reduce((s, v) => s + v, 0) / n;
  return arr.reduce((s, v) => s + (v - mean) * (v - mean), 0) / (n - 1);
}

function lag1Acf(arr: number[]): number {
  const n = arr.length;
  if (n < 3) return 0;
  const mean = arr.reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    const d = arr[i] - mean;
    den += d * d;
    if (i > 0) num += d * (arr[i - 1] - mean);
  }
  return den > 0 ? num / den : 0;
}

export type SeasonalDecompResult =
  | {
      ok: true;
      mode: DecompMode;
      period: number;
      n: number;
      trend: (number | null)[];
      seasonalIndices: number[];
      seasonal: number[];
      residual: (number | null)[];
      seasonalStrength: number;
      trendStrength: number;
      residualLag1Acf: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function decomposeSeasonalTrend(input: {
  values: number[];
  period: number;
  mode?: DecompMode;
}): SeasonalDecompResult {
  const { values, period, mode = "additive" } = input;
  if (!Number.isInteger(period) || period < 2) {
    return { ok: false, error: "Seasonal period must be an integer ≥ 2." };
  }
  if (values.length < 2 * period) {
    return { ok: false, error: `At least ${2 * period} observations are required (2 full cycles).` };
  }
  for (const v of values) {
    if (!Number.isFinite(v)) {
      return { ok: false, error: "All observations must be finite numbers." };
    }
    if (mode === "multiplicative" && v <= 0) {
      return { ok: false, error: "Multiplicative decomposition requires strictly positive values." };
    }
  }

  const n = values.length;
  const k = Math.floor(period / 2);
  const trend: (number | null)[] = new Array(n).fill(null);
  for (let t = k; t <= n - 1 - k; t++) {
    if (period % 2 === 1) {
      let s = 0;
      for (let j = -k; j <= k; j++) s += values[t + j];
      trend[t] = s / period;
    } else {
      // 2 × period centered moving average
      let s = 0.5 * values[t - k] + 0.5 * values[t + k];
      for (let j = -k + 1; j <= k - 1; j++) s += values[t + j];
      trend[t] = s / period;
    }
  }

  const rawBuckets: number[][] = Array.from({ length: period }, () => []);
  for (let t = 0; t < n; t++) {
    const tr = trend[t];
    if (tr === null) continue;
    const detrend = mode === "additive" ? values[t] - tr : values[t] / tr;
    rawBuckets[t % period].push(detrend);
  }

  const rawS = rawBuckets.map((b) =>
    b.length > 0 ? b.reduce((s, v) => s + v, 0) / b.length : mode === "additive" ? 0 : 1,
  );
  const meanRawS = rawS.reduce((s, v) => s + v, 0) / period;
  const seasonalIndices =
    mode === "additive" ? rawS.map((v) => v - meanRawS) : rawS.map((v) => v / meanRawS);

  const seasonal = values.map((_, t) => seasonalIndices[t % period]);
  const residual: (number | null)[] = new Array(n).fill(null);

  const intR: number[] = [];
  const intSR: number[] = [];
  const intTR: number[] = [];
  for (let t = 0; t < n; t++) {
    const tr = trend[t];
    if (tr === null) continue;
    const seas = seasonal[t];
    if (mode === "additive") {
      const r = values[t] - tr - seas;
      residual[t] = r;
      intR.push(r);
      intSR.push(seas + r);
      intTR.push(tr + r);
    } else {
      const r = values[t] / (tr * seas);
      residual[t] = r;
      const lr = Math.log(r);
      intR.push(lr);
      intSR.push(Math.log(seas) + lr);
      intTR.push(Math.log(tr) + lr);
    }
  }

  const vR = variance(intR);
  const vSR = variance(intSR);
  const vTR = variance(intTR);
  const seasonalStrength = vSR > 1e-15 ? Math.max(0, Math.min(1, 1 - vR / vSR)) : 0;
  const trendStrength = vTR > 1e-15 ? Math.max(0, Math.min(1, 1 - vR / vTR)) : 0;
  const residualLag1Acf = lag1Acf(intR);

  const tableData: TableData = {
    columns: ["Index", "Observed", "Trend", "Seasonal", "Residual"],
    rows: values.map((v, t) => [
      String(t + 1),
      v.toFixed(3),
      trend[t] !== null ? trend[t]!.toFixed(3) : "",
      seasonal[t].toFixed(3),
      residual[t] !== null ? residual[t]!.toFixed(3) : "",
    ]),
  };

  return {
    ok: true,
    mode,
    period,
    n,
    trend,
    seasonalIndices,
    seasonal,
    residual,
    seasonalStrength,
    trendStrength,
    residualLag1Acf,
    tableData,
  };
}
