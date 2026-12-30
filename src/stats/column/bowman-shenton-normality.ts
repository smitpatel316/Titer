// Bowman–Shenton finite-sample omnibus normality test (Roadmap S2-337).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseBowmanShentonText(raw: string): Result<{ values: number[] }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length < 8) {
    return { ok: false, error: "Enter at least 8 finite observations for Bowman–Shenton normality." };
  }
  const values: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const n = Number(tokens[i]);
    if (!Number.isFinite(n)) {
      return { ok: false, error: `Invalid number "${tokens[i]}" at position ${i + 1}.` };
    }
    values.push(n);
  }
  return { ok: true, values };
}

export interface BowmanShentonResult {
  n: number;
  skewness: number;
  kurtosis: number;
  statistic: number;
  pValue: number;
  normal: boolean;
  tableData: TableData;
}

export function computeBowmanShentonNormality(input: {
  values: number[];
}): Result<BowmanShentonResult> {
  const values = input?.values;
  if (!Array.isArray(values) || values.length < 8 || values.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "Provide at least 8 finite observations." };
  }
  const n = values.length;
  // sweep196: scale by max |value| before summing; raw sum overflows to
  // Infinity for values near 1e308, falsely reporting zero variance.
  const rawScale = values.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  if (!Number.isFinite(rawScale) || rawScale === 0) {
    return { ok: false, error: "Sample variance is zero; normality test is undefined." };
  }
  const scaled = values.map((v) => v / rawScale);
  let mean = 0;
  for (const v of scaled) mean += v;
  mean /= n;
  // Scale by max |x - mean| for overflow safety at extreme magnitudes.
  let maxAbs = 0;
  for (const v of scaled) {
    const d = Math.abs(v - mean);
    if (d > maxAbs) maxAbs = d;
  }
  if (!Number.isFinite(maxAbs) || maxAbs === 0) {
    return { ok: false, error: "Sample variance is zero; normality test is undefined." };
  }
  let m2 = 0, m3 = 0, m4 = 0;
  for (const v of scaled) {
    const z = (v - mean) / maxAbs;
    const z2 = z * z;
    m2 += z2;
    m3 += z2 * z;
    m4 += z2 * z2;
  }
  m2 /= n; m3 /= n; m4 /= n;
  const skewness = m3 / Math.pow(m2, 1.5);
  const kurtosis = m4 / (m2 * m2);
  const b1 = skewness * skewness;
  // Exact finite-sample skewness and kurtosis moments under normality.
  const varB1 = (6 * (n - 2)) / ((n + 1) * (n + 3));
  const expB2 = (3 * (n - 1)) / (n + 1);
  const varB2 = (24 * n * (n - 2) * (n - 3)) / ((n + 1) * (n + 1) * (n + 3) * (n + 5));
  const statistic = b1 / varB1 + Math.pow(kurtosis - expB2, 2) / varB2;
  const pValue = Math.min(1, Math.max(0, Math.exp(-statistic / 2)));
  const normal = pValue >= 0.05;

  const tableData: TableData = {
    columns: ["Bowman-Shenton Metric", "Value", "Notes"],
    rows: [
      ["n / Skewness (√b1)", `${n} / ${skewness.toFixed(4)}`, `Var(√b1)=${varB1.toFixed(4)}`],
      ["Kurtosis (b2)", kurtosis.toFixed(4), `E[b2]=${expB2.toFixed(4)}`],
      ["X² (df=2) / p-value", `${statistic.toFixed(4)} / ${pValue.toExponential(3)}`, normal ? "Consistent with normality" : "Reject normality (α=0.05)"],
    ],
  };
  return finiteOk({ ok: true, n, skewness, kurtosis, statistic, pValue, normal, tableData });
}
