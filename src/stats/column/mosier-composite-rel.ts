// Mosier (1943) reliability of a weighted composite score r_c = 1 - sum(w_i^2 * v_i * (1 - r_i)) / Var_composite (Roadmap S2-481).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseMosierListText(raw: string): Result<{ values: number[] }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length < 2) return { ok: false, error: "Enter at least 2 numeric values." };
  const values = tokens.map(strictNum);
  if (!values.every(Number.isFinite)) return { ok: false, error: "All values must be finite numbers." };
  return { ok: true, values };
}

export function computeMosierComposite(input: {
  weights: number[]; variances: number[]; reliabilities: number[]; compositeVariance: number;
}): Result<{ mosierRel: number; kParts: number; tableData: TableData }> {
  const { weights, variances, reliabilities, compositeVariance } = input ?? {};
  if (
    !Array.isArray(weights) || !Array.isArray(variances) || !Array.isArray(reliabilities) ||
    weights.length < 2 || weights.length !== variances.length || weights.length !== reliabilities.length
  ) {
    return { ok: false, error: "Require matching arrays of >= 2 weights, variances, and reliabilities." };
  }
  if (!weights.every(Number.isFinite)) return { ok: false, error: "All weights must be finite numbers." };
  if (!variances.every((v) => Number.isFinite(v) && v >= 0)) return { ok: false, error: "All component variances must be finite and >= 0." };
  if (!reliabilities.every((r) => Number.isFinite(r) && r >= 0 && r <= 1)) return { ok: false, error: "All component reliabilities must be finite in [0, 1]." };
  if (!Number.isFinite(compositeVariance) || compositeVariance <= 0) return { ok: false, error: "Composite variance must be finite and > 0." };
  // Sweep210: log-domain error ratio (w^2*v can overflow), plus
  // consistency guards. errRatio > 1 (1e-9 tolerance) means the stated
  // composite variance is smaller than the measurement-error variance
  // alone (weights [10,10], var [100,100], rel [0,0], compVar 1 gave
  // -9999); all-zero signal (every w_i^2*v_i = 0) fabricated rel=1
  // against a positive composite variance. Both error loudly.
  let signal = 0;
  const logTerms: number[] = [];
  for (let i = 0; i < weights.length; i++) {
    if (weights[i] !== 0 && variances[i] > 0) signal++;
    if (weights[i] !== 0 && variances[i] > 0 && reliabilities[i] < 1) {
      logTerms.push(2 * Math.log(Math.abs(weights[i])) + Math.log(variances[i]) + Math.log(1 - reliabilities[i]) - Math.log(compositeVariance));
    }
  }
  if (signal === 0) {
    return { ok: false, error: "Inconsistent inputs: every w_i^2 * Var_i is 0, so a positive composite variance cannot arise from these components." };
  }
  let errRatio = 0;
  if (logTerms.length > 0) {
    const logMax = Math.max(...logTerms);
    const logErr = logMax + Math.log(logTerms.reduce((acc, t) => acc + Math.exp(t - logMax), 0));
    if (logErr > Math.log1p(1e-9)) {
      return { ok: false, error: "Inconsistent inputs: measurement-error variance exceeds compositeVariance (Mosier reliability would be negative beyond tolerance)." };
    }
    errRatio = Math.exp(logErr);
  }
  const mosierRel = 1 - errRatio;
  const kParts = weights.length;
  return finiteOk({
    ok: true, mosierRel, kParts,
    tableData: {
      columns: ["Mosier Composite Reliability", "Value", "Notes"],
      rows: [
        ["Composite reliability (r_c)", mosierRel.toFixed(4), "1 - sum(w_i^2 * Var_i * (1 - r_i)) / Var_composite"],
        ["Components (K)", String(kParts), "Weighted linear composite Y = sum(w_i * X_i)"],
        ["Error variance ratio", errRatio.toFixed(4), "Fraction of composite variance due to measurement error"],
        ["Composite variance", compositeVariance.toFixed(4), "Observed Var(Y)"],
      ],
    },
  });
}
