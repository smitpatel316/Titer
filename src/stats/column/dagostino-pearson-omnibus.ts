// D'Agostino-Pearson omnibus normality test: skewness and kurtosis
// z-scores combined as K2 ~ chi-square(2) (Roadmap S2-249).
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseValuesText(raw: string): Result<{ values: number[] }> {
  const tokens = raw.split(/[,;\t\s]+/).map((t) => t.trim()).filter(Boolean);
  const values: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (i === 0 && /^values?$/i.test(tokens[i])) continue;
    if (/^[+-]?(nan|inf(inity)?)$/i.test(tokens[i]) || !Number.isFinite(Number(tokens[i])))
      return { ok: false, error: `Value ${i + 1} is invalid.` };
    values.push(Number(tokens[i]));
  }
  if (values.length < 20) return { ok: false, error: "Provide at least 20 values." };
  return { ok: true, values };
}
export interface DpResult { n: number; skewness: number; kurtosis: number; k2: number; p: number; tableData: TableData }
export function computeDagostinoPearson(input: { values: number[] }): Result<DpResult> {
  const v = input?.values;
  if (!Array.isArray(v) || v.length < 20) return { ok: false, error: "Provide at least 20 values." };
  if (v.length > 50000) return { ok: false, error: "At most 50000 values are supported." };
  if (v.some((x) => !Number.isFinite(x))) return { ok: false, error: "All values must be finite." };
  const n = v.length;
  // Skewness/kurtosis are scale-invariant; compute moments on
  // deviations scaled into [-1, 1] so large-magnitude data (raw
  // m4 overflows past ~1e77) is not spuriously rejected.
  // Centre on the first value before scaling (halving only if a
  // difference overflows): max-scaling alone quantizes large-offset
  // small-variation data onto the spacing at 1 and distorts the
  // skewness/kurtosis the scale fix was meant to preserve.
  const ref = v[0];
  let devs = v.map((x) => x - ref);
  if (devs.some((d) => !Number.isFinite(d))) devs = v.map((x) => x / 2 - ref / 2);
  const devScale = devs.reduce((a, d) => Math.max(a, Math.abs(d)), 0);
  if (!(devScale > 0)) return { ok: false, error: "Values must vary." };
  const u = devs.map((d) => d / devScale);
  const meanU = u.reduce((a, x) => a + x, 0) / n;
  const m2 = u.reduce((a, x) => a + (x - meanU) ** 2, 0) / n;
  const m3 = u.reduce((a, x) => a + (x - meanU) ** 3, 0) / n;
  const m4 = u.reduce((a, x) => a + (x - meanU) ** 4, 0) / n;
  const g1 = m3 / m2 ** 1.5;
  const b2 = m4 / (m2 * m2);
  // Skewness z (D'Agostino 1970).
  const y = g1 * Math.sqrt((n + 1) * (n + 3) / (6 * (n - 2)));
  const beta2 = 3 * (n * n + 27 * n - 70) * (n + 1) * (n + 3)
    / ((n - 2) * (n + 5) * (n + 7) * (n + 9));
  const w2 = -1 + Math.sqrt(2 * (beta2 - 1));
  const delta = 1 / Math.sqrt(0.5 * Math.log(w2));
  const alpha = Math.sqrt(2 / (w2 - 1));
  const z1 = delta * Math.asinh(y / alpha);
  // Kurtosis z (Anscombe-Glynn).
  const eB2 = 3 * (n - 1) / (n + 1);
  const varB2 = 24 * n * (n - 2) * (n - 3) / ((n + 1) ** 2 * (n + 3) * (n + 5));
  const x = (b2 - eB2) / Math.sqrt(varB2);
  const sqrtBeta1 = 6 * (n * n - 5 * n + 2) / ((n + 7) * (n + 9))
    * Math.sqrt(6 * (n + 3) * (n + 5) / (n * (n - 2) * (n - 3)));
  const a = 6 + 8 / sqrtBeta1 * (2 / sqrtBeta1 + Math.sqrt(1 + 4 / (sqrtBeta1 ** 2)));
  const z2 = ((1 - 2 / (9 * a))
    - Math.cbrt((1 - 2 / a) / (1 + x * Math.sqrt(2 / (a - 4)))))
    / Math.sqrt(2 / (9 * a));
  const k2 = z1 * z1 + z2 * z2;
  const p = Math.exp(-k2 / 2);
  if (![g1, b2, k2, p].every(Number.isFinite))
    return { ok: false, error: "Result is not finite; check magnitudes." };
  return { ok: true, n, skewness: g1, kurtosis: b2, k2, p, tableData: {
    columns: ["D'Agostino-Pearson omnibus", "Value"],
    rows: [["N", String(n)], ["Skewness / kurtosis b2 (3 = normal)", `${g1.toPrecision(4)} / ${b2.toPrecision(4)}`],
      ["K2 (df 2), p", `${k2.toPrecision(5)}, p=${p.toPrecision(3)}`],
      ["Note", "Small p rejects normality; sensitive in large samples"]],
  } };
}
