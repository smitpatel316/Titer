// Raju (1977) beta reliability coefficient for unequal-length subtests (Roadmap S2-479).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseRajuNumbersText(raw: string): Result<{ values: number[] }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length < 2) return { ok: false, error: "Enter at least 2 numeric values." };
  const values = tokens.map(strictNum);
  if (!values.every(Number.isFinite)) return { ok: false, error: "All values must be finite numbers." };
  return { ok: true, values };
}

export function computeRajuBeta(input: { subtestLengths: number[]; subtestVariances: number[]; varTotal: number }): Result<{
  rajuBeta: number; totalItems: number | null; sumSubtestVar: number | null; tableData: TableData;
}> {
  const lengths = input?.subtestLengths;
  const variances = input?.subtestVariances;
  const varTotal = input?.varTotal;
  if (!Array.isArray(lengths) || !Array.isArray(variances) || lengths.length < 2 || lengths.length !== variances.length) {
    return { ok: false, error: "Require matching arrays of >= 2 subtest lengths and subtest variances." };
  }
  if (!lengths.every((n) => Number.isFinite(n) && Number.isInteger(n) && n >= 1)) {
    return { ok: false, error: "Every subtest item count must be a positive integer >= 1." };
  }
  if (!variances.every((v) => Number.isFinite(v) && v >= 0)) {
    return { ok: false, error: "Every subtest variance must be finite and >= 0." };
  }
  if (!Number.isFinite(varTotal) || varTotal <= 0) {
    return { ok: false, error: "Total-score variance varTotal must be finite and > 0." };
  }
  // Sweep210: scale lengths by max length and variances by varTotal so
  // sums cannot overflow; raw totals that exceed the finite range are
  // reported as null. Beta outside [0, 1] (1e-9 tolerance) means the
  // subtest variances and varTotal are inconsistent (subVar [0,0] with
  // varTotal 10 gave beta=2.0); error loudly.
  const maxLen = Math.max(...lengths);
  let scaledLenSum = 0;
  for (const n of lengths) scaledLenSum += n / maxLen;
  let sumLambdaSq = 0;
  for (const n of lengths) {
    const p = (n / maxLen) / scaledLenSum;
    sumLambdaSq += p * p;
  }
  const denomFactor = 1 - sumLambdaSq;
  if (denomFactor <= 0) return { ok: false, error: "Degenerate subtest lengths: 1 - sum((n_i/N)^2) <= 0." };
  let sumRatio = 0;
  for (const v of variances) sumRatio += Math.min(v / varTotal, 4);
  const rajuBeta = (1 - sumRatio) / denomFactor;
  if (rajuBeta < -1e-9 || rajuBeta > 1 + 1e-9) {
    return { ok: false, error: "Inconsistent inputs: Raju beta falls outside [0, 1]; subtest variances are incompatible with varTotal." };
  }
  const totalItemsRaw = scaledLenSum * maxLen;
  const totalItems = Number.isFinite(totalItemsRaw) ? totalItemsRaw : null;
  const sumSubtestVarRaw = sumRatio * varTotal;
  const sumSubtestVar = Number.isFinite(sumSubtestVarRaw) ? sumSubtestVarRaw : null;
  return finiteOk({
    ok: true, rajuBeta, totalItems, sumSubtestVar,
    tableData: {
      columns: ["Raju Beta Reliability", "Value", "Notes"],
      rows: [
        ["Raju beta", rajuBeta.toFixed(4), "(Var_T - sum(Var_i)) / ((1 - sum((n_i/N)^2)) * Var_T)"],
        ["Subtests / Total items (N)", `${String(lengths.length)} subtests (${totalItems === null ? "undefined (overflow)" : String(totalItems)} items)`, "Reduces to Cronbach alpha when lengths equal"],
        ["Sum of subtest variances", sumSubtestVar === null ? "undefined (overflow)" : sumSubtestVar.toFixed(4), "sum(Var_i)"],
        ["Total-score variance", varTotal.toFixed(4), "Observed Var(T)"],
      ],
    },
  });
}
