// Doornik-Hansen (2008) small-sample omnibus normality test (Roadmap S2-323).
import type { TableData } from "../../store/types";
import { centralChiSquareCdf } from "../distributions";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseDoornikSeriesText(raw: string): Result<{ values: number[] }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length < 8) {
    return { ok: false, error: "Enter at least 8 finite observations." };
  }
  const values: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const n = Number(tokens[i]);
    if (!Number.isFinite(n)) {
      return { ok: false, error: `Invalid number "${tokens[i]}" at position ${i + 1}.` };
    }
    values.push(n);
  }
  return finiteOk({ ok: true, values });
}

export interface DoornikHansenResult {
  n: number;
  skewness: number;
  kurtosis: number;
  z1: number;
  z2: number;
  statisticE: number;
  pValue: number;
  tableData: TableData;
}

export function computeDoornikHansenNormality(input: {
  values: number[];
}): Result<DoornikHansenResult> {
  const values = input?.values;
  if (!Array.isArray(values) || values.length < 8) {
    return { ok: false, error: "Provide at least 8 finite observations." };
  }
  if (values.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All observations must be finite numbers." };
  }
  const n = values.length;
  // Sweep195: skewness/kurtosis are scale invariant, but the
  // absolute m2 <= 1e-15 pivot rejected dispersed tiny-scale data
  // and unscaled moments overflow to NaN at 1e200 magnitudes
  // (returned ok:true; this Batch 155 engine also lacked the
  // finiteOk guard its Batch 152-154 siblings received). Centre
  // and scale before taking moments.
  const scale = values.reduce((mx, v) => Math.max(mx, Math.abs(v)), 0);
  if (scale === 0) {
    return { ok: false, error: "Sample variance is zero; normality test is undefined." };
  }
  const scaled = values.map((v) => v / scale);
  const mean = scaled.reduce((s, v) => s + v, 0) / n;
  let m2 = 0;
  let m3 = 0;
  let m4 = 0;
  for (const v of scaled) {
    const d = v - mean;
    const d2 = d * d;
    m2 += d2;
    m3 += d2 * d;
    m4 += d2 * d2;
  }
  m2 /= n;
  m3 /= n;
  m4 /= n;
  if (!(m2 > 0)) {
    return { ok: false, error: "Sample variance is zero; normality test is undefined." };
  }
  const skewness = m3 / Math.pow(m2, 1.5);
  const b1 = skewness * skewness;
  const kurtosis = m4 / (m2 * m2);

  // D'Agostino skewness transformation (z1)
  const beta = (3 * (n * n + 27 * n - 70) * (n + 1) * (n + 3)) / ((n - 2) * (n + 5) * (n + 7) * (n + 9));
  const w2 = -1 + Math.sqrt(2 * (beta - 1));
  const delta = 1 / Math.sqrt(Math.log(Math.sqrt(w2)));
  const alpha = Math.sqrt(2 / (w2 - 1));
  const y = skewness * Math.sqrt(((n + 1) * (n + 3)) / (6 * (n - 2)));
  const ratio = y / alpha;
  const z1 = delta * Math.log(ratio + Math.sqrt(ratio * ratio + 1));

  // Doornik-Hansen kurtosis transformation (z2)
  const deltaK = (n - 3) * (n + 1) * (n * n + 15 * n - 4);
  const a = ((n - 2) * (n + 5) * (n + 7) * (n * n + 27 * n - 70)) / (6 * deltaK);
  const c = ((n - 7) * (n + 5) * (n + 7) * (n * n + 2 * n - 5)) / (6 * deltaK);
  const k = ((n + 5) * (n + 7) * (n * n * n + 37 * n * n + 11 * n - 313)) / (12 * deltaK);
  const alphaK = a + b1 * c;
  const chi = Math.max(1e-12, (kurtosis - 1 - b1) * 2 * k);
  const z2 = (Math.cbrt(chi / (2 * alphaK)) - 1 + 1 / (9 * alphaK)) * Math.sqrt(9 * alphaK);

  const statisticE = z1 * z1 + z2 * z2;
  const pValue = Math.min(1, Math.max(0, 1 - centralChiSquareCdf(statisticE, 2)));

  const tableData: TableData = {
    columns: ["Doornik-Hansen Metric", "Value", "Note"],
    rows: [
      ["Sample Size (n)", String(n), "Small-sample omnibus"],
      ["Skewness √b₁ / Kurtosis b₂", `${skewness.toFixed(4)} / ${kurtosis.toFixed(4)}`, "Normal: 0 / 3"],
      ["z₁ (skew) / z₂ (kurt)", `${z1.toFixed(4)} / ${z2.toFixed(4)}`, `E = z₁² + z₂² = ${statisticE.toFixed(4)}`],
      ["p-value (χ²₂ upper tail)", pValue < 1e-6 ? "< 0.000001" : pValue.toFixed(6), pValue < 0.05 ? "Reject normality (α=0.05)" : "Consistent with normal"],
    ],
  };

  return finiteOk({ ok: true, n, skewness, kurtosis, z1, z2, statisticE, pValue, tableData });
}
