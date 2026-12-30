// CLSI EP39 surrogate sample matrix-effect validation (Roadmap S2-324).
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface ClsiEp39Result {
  surrogateBias: number;
  pctBias: number;
  pass: boolean;
  verdict: string;
  tableData: TableData;
}

export function computeClsiEp39SurrogateSample(input: {
  nativePredicted: number;
  surrogateMeasured: number;
  allowablePctBias: number;
}): Result<ClsiEp39Result> {
  const { nativePredicted, surrogateMeasured, allowablePctBias } = input ?? {};
  if (
    ![nativePredicted, surrogateMeasured, allowablePctBias].every(Number.isFinite) ||
    nativePredicted === 0 ||
    allowablePctBias <= 0
  ) {
    return { ok: false, error: "Require finite inputs, nativePredicted != 0, and allowablePctBias > 0." };
  }
  const surrogateBias = surrogateMeasured - nativePredicted;
  const pctBias = (surrogateBias / Math.abs(nativePredicted)) * 100;
  const pass = Math.abs(pctBias) <= allowablePctBias;
  const verdict = pass ? "EQUIVALENT MATRIX" : "MATRIX EFFECT DETECTED";

  const tableData: TableData = {
    columns: ["CLSI EP39 Surrogate Metric", "Value", "Criterion"],
    rows: [
      ["Native Pred / Surrogate", `${nativePredicted.toFixed(3)} / ${surrogateMeasured.toFixed(3)}`, "Comparison at conc."],
      ["Absolute Bias", surrogateBias.toFixed(3), "Surrogate - Native"],
      ["Relative Bias (%)", `${pctBias >= 0 ? "+" : ""}${pctBias.toFixed(2)}%`, `Allowable ±${allowablePctBias.toFixed(2)}%`],
      ["Verdict", verdict, pass ? "Within limit" : "Exceeds allowable bias"],
    ],
  };

  return finiteOk({ ok: true, surrogateBias, pctBias, pass, verdict, tableData });
}
