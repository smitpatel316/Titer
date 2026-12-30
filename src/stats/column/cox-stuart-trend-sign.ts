// Cox-Stuart exact binomial sign test for monotonic trend (Roadmap S2-293).
import type { TableData } from "../../store/types";
import { lgamma } from "../distributions";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseCoxStuartText(raw: string): Result<{ values: number[] }> {
  const tokens = raw
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
  if (tokens.length < 6) {
    return { ok: false, error: "Enter at least 6 finite numeric observations in sequence order." };
  }
  const values: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const n = Number(tokens[i]);
    if (!Number.isFinite(n)) {
      return { ok: false, error: `Invalid numeric token at position ${i + 1}: "${tokens[i]}".` };
    }
    values.push(n);
  }
  return finiteOk({ ok: true, values });
}

function logBinomPmf(k: number, m: number): number {
  return lgamma(m + 1) - lgamma(k + 1) - lgamma(m - k + 1) - m * Math.LN2;
}

export interface CoxStuartResult {
  n: number;
  nPairs: number;
  nPlus: number;
  nMinus: number;
  nTies: number;
  mEffective: number;
  pValue: number;
  direction: string;
  tableData: TableData;
}

export function computeCoxStuartTrendSign(input: {
  values: number[];
}): Result<CoxStuartResult> {
  const values = input?.values;
  if (!Array.isArray(values) || values.length < 6) {
    return { ok: false, error: "Provide at least 6 finite observations in sequence order." };
  }
  if (values.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All observations must be finite numbers." };
  }
  const n = values.length;
  const nPairs = Math.floor(n / 2);
  const c = Math.ceil(n / 2);
  let nPlus = 0;
  let nMinus = 0;
  let nTies = 0;
  for (let i = 0; i < nPairs; i++) {
    const diff = values[i + c] - values[i];
    if (diff > 0) nPlus++;
    else if (diff < 0) nMinus++;
    else nTies++;
  }
  const mEffective = nPlus + nMinus;
  if (mEffective === 0) {
    return { ok: false, error: "All paired differences are tied (zero untied sign pairs)." };
  }
  const kMin = Math.min(nPlus, nMinus);
  let oneTail = 0;
  for (let k = 0; k <= kMin; k++) {
    oneTail += Math.exp(logBinomPmf(k, mEffective));
  }
  const pValue = Math.min(1, 2 * oneTail);
  const direction = pValue >= 0.05 ? "No significant monotonic trend" : nPlus > nMinus ? "Increasing trend" : "Decreasing trend";

  const tableData: TableData = {
    columns: ["Cox-Stuart Trend Sign Test", "Value", "Note"],
    rows: [
      ["Series Length / Pairs", `${n} / ${nPairs}`, `Lag c = ${c}`],
      ["Signs (+ / − / tied)", `${nPlus} / ${nMinus} / ${nTies}`, `Effective m = ${mEffective}`],
      ["Exact Two-Sided p-value", pValue < 0.00001 ? "<0.00001" : pValue.toFixed(5), direction],
    ],
  };

  return finiteOk({ ok: true, n, nPairs, nPlus, nMinus, nTies, mEffective, pValue, direction, tableData });
}
