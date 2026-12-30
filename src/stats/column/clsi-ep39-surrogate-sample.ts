// CLSI EP39 surrogate sample matrix-effect validation (Roadmap S2-324).
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Display helper: a small nonzero value must not render as zero
// (sweep195 display-zeroing bundle); fall back to 3 significant
// figures when fixed decimals would erase it.
function fmt(v: number, digits: number): string {
  if (v !== 0 && Math.abs(v) < 0.5 * 10 ** -digits) return v.toPrecision(3);
  return v.toFixed(digits);
}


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
    nativePredicted <= 0 ||
    surrogateMeasured < 0 ||
    allowablePctBias <= 0
  ) {
    // Sweep195: negative concentrations read EQUIVALENT MATRIX,
    // and this Batch 155 engine lacked finiteOk (overflow bias
    // returned ok:true with Infinity).
    return { ok: false, error: "Require nativePredicted > 0, surrogateMeasured >= 0, and allowablePctBias > 0." };
  }
  const surrogateBias = surrogateMeasured - nativePredicted;
  const pctBias = (surrogateBias / Math.abs(nativePredicted)) * 100;
  const pass = Math.abs(pctBias) <= allowablePctBias;
  const verdict = pass ? "EQUIVALENT MATRIX" : "MATRIX EFFECT DETECTED";

  const tableData: TableData = {
    columns: ["CLSI EP39 Surrogate Metric", "Value", "Criterion"],
    rows: [
      ["Native Pred / Surrogate", `${fmt(nativePredicted, 3)} / ${fmt(surrogateMeasured, 3)}`, "Comparison at conc."],
      ["Absolute Bias", fmt(surrogateBias, 3), "Surrogate - Native"],
      ["Relative Bias (%)", `${pctBias >= 0 ? "+" : ""}${fmt(pctBias, 2)}%`, `Allowable ±${fmt(allowablePctBias, 2)}%`],
      ["Verdict", verdict, pass ? "Within limit" : "Exceeds allowable bias"],
    ],
  };

  return finiteOk({ ok: true, surrogateBias, pctBias, pass, verdict, tableData });
}
