// Jarque-Bera normality test from sample skewness and excess
// kurtosis: JB = n/6 (S^2 + K^2/4), chi-square df 2 reference
// (Roadmap S2-234).
import type { TableData } from "../../store/types";
import { centralChiSquareCdf } from "../distributions";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseValueListText(raw: string): Result<{ values: number[] }> {
  const tokens = raw.split(/[,;\t\s]+/).map((t) => t.trim()).filter(Boolean);
  const values: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (/^[+-]?(nan|inf(inity)?)$/i.test(t) || !Number.isFinite(Number(t))) {
      if (i === 0 && /^[a-z]/i.test(t) && !/^[+-]?(nan|inf(inity)?)$/i.test(t)) continue;
      return { ok: false, error: `Value ${i + 1} is invalid.` };
    }
    values.push(Number(t));
  }
  if (values.length < 8) return { ok: false, error: "Provide at least 8 values." };
  return { ok: true, values };
}

export interface JarqueBeraResult {
  n: number;
  mean: number;
  sd: number;
  skewness: number;
  excessKurtosis: number;
  jb: number;
  p: number;
  tableData: TableData;
}

export function computeJarqueBera(input: { values: number[] }): Result<JarqueBeraResult> {
  const values = input?.values;
  if (!Array.isArray(values) || values.length < 8) return { ok: false, error: "Provide at least 8 values." };
  if (values.length > 50000) return { ok: false, error: "At most 50000 values are supported." };
  if (values.some((v) => !Number.isFinite(v))) return { ok: false, error: "All values must be finite." };
  const n = values.length;
  // JB is scale-invariant; compute moments on max-scaled values so
  // 1e200 / 1e-200 inputs neither overflow m2 nor underflow it to 0
  // (sweep189 E2). Mean/SD rescale back.
  // Centre on the first value before scaling: max-scaling alone
  // quantizes large-offset small-variation data (values ~1e15 with
  // unit variation) onto the spacing at 1, distorting the moments
  // the scale fix was meant to preserve. Halve only if a difference
  // itself overflows (opposite-sign extremes).
  const ref = values[0];
  let devFactor = 1;
  let devs = values.map((v) => v - ref);
  if (devs.some((d) => !Number.isFinite(d))) {
    devFactor = 2;
    devs = values.map((v) => v / 2 - ref / 2);
  }
  const scale = devs.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
  if (!(scale > 0)) return { ok: false, error: "Values must vary." };
  const w = devs.map((v) => v / scale);
  const meanW = w.reduce((a, b) => a + b, 0) / n;
  const m2 = w.reduce((a, v) => a + (v - meanW) ** 2, 0) / n;
  if (!(m2 > 0)) return { ok: false, error: "Values must vary." };
  const m3 = w.reduce((a, v) => a + (v - meanW) ** 3, 0) / n;
  const m4 = w.reduce((a, v) => a + (v - meanW) ** 4, 0) / n;
  const skewness = m3 / m2 ** 1.5;
  const excessKurtosis = m4 / (m2 * m2) - 3;
  const jb = (n / 6) * (skewness ** 2 + excessKurtosis ** 2 / 4);
  const p = 1 - centralChiSquareCdf(jb, 2);
  const mean = ref + devFactor * scale * meanW;
  const sd = Math.sqrt((m2 * n) / (n - 1)) * scale * devFactor;
  if (![mean, sd, skewness, excessKurtosis, jb].every(Number.isFinite)) {
    return { ok: false, error: "Result is not finite; check input magnitudes." };
  }
  const tableData: TableData = {
    columns: ["Jarque-Bera normality", "Value"],
    rows: [
      ["n", String(n)],
      ["Mean (SD)", `${mean.toPrecision(5)} (${sd.toPrecision(4)})`],
      ["Skewness / excess kurtosis", `${skewness.toFixed(3)} / ${excessKurtosis.toFixed(3)}`],
      ["Jarque-Bera (df 2)", `${jb.toPrecision(5)}, p=${p.toPrecision(3)}`],
    ],
  };
  return { ok: true, n, mean, sd, skewness, excessKurtosis, jb, p, tableData };
}
