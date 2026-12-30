// CLSI EP30-A commutable calibrator matrix-bias evaluation (Roadmap S2-318).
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

export interface ClsiEp30Result {
  matrixBias: number;
  totalBias: number;
  expandedU: number;
  commutable: boolean;
  strictPass: boolean;
  verdict: string;
  tableData: TableData;
}

export function computeClsiEp30CommutableCal(input: {
  calTarget: number;
  calMeasured: number;
  predFromPatients: number;
  uCal: number;
  allowableBias: number;
  coverageK?: number;
}): Result<ClsiEp30Result> {
  const { calTarget, calMeasured, predFromPatients, uCal, allowableBias } = input ?? {};
  const coverageK = input?.coverageK ?? 2;
  if (
    ![calTarget, calMeasured, predFromPatients, uCal, allowableBias, coverageK].every(Number.isFinite) ||
    calTarget <= 0 ||
    calMeasured < 0 ||
    predFromPatients < 0 ||
    uCal < 0 ||
    allowableBias <= 0 ||
    coverageK <= 0
  ) {
    // Sweep195: negative concentrations could read COMMUTABLE.
    return { ok: false, error: "Require calTarget > 0, calMeasured/predFromPatients >= 0, uCal >= 0, allowableBias > 0, and coverageK > 0." };
  }
  const matrixBias = calMeasured - predFromPatients;
  const totalBias = calMeasured - calTarget;
  const expandedU = coverageK * uCal;
  const commutable = Math.abs(matrixBias) <= allowableBias;
  const strictPass = Math.abs(matrixBias) + expandedU <= allowableBias;
  const verdict = strictPass
    ? "COMMUTABLE (strict)"
    : commutable
      ? "COMMUTABLE (point est.)"
      : "NON-COMMUTABLE";

  const tableData: TableData = {
    columns: ["CLSI EP30 Calibrator Metric", "Value", "Criterion"],
    rows: [
      ["Matrix Bias (Cal - Pred)", fmt(matrixBias, 3), `Allowable ±${fmt(allowableBias, 3)}`],
      ["Total Bias (Cal - Target)", fmt(totalBias, 3), `Measured ${fmt(calMeasured, 3)} vs ${fmt(calTarget, 3)}`],
      [`Expanded U (k=${coverageK})`, `±${fmt(expandedU, 3)}`, `|Bias|+U = ${fmt(Math.abs(matrixBias) + expandedU, 3)}`],
      ["Verdict", verdict, commutable ? "Within limit" : "Exceeds allowable bias"],
    ],
  };

  return finiteOk({ ok: true, matrixBias, totalBias, expandedU, commutable, strictPass, verdict, tableData });
}
