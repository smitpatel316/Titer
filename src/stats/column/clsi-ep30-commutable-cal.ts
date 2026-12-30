// CLSI EP30-A commutable calibrator matrix-bias evaluation (Roadmap S2-318).
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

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
    uCal < 0 ||
    allowableBias <= 0 ||
    coverageK <= 0
  ) {
    return { ok: false, error: "Require finite inputs, uCal >= 0, allowableBias > 0, and coverageK > 0." };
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
      ["Matrix Bias (Cal - Pred)", matrixBias.toFixed(3), `Allowable ±${allowableBias.toFixed(3)}`],
      ["Total Bias (Cal - Target)", totalBias.toFixed(3), `Measured ${calMeasured.toFixed(3)} vs ${calTarget.toFixed(3)}`],
      [`Expanded U (k=${coverageK})`, `±${expandedU.toFixed(3)}`, `|Bias|+U = ${(Math.abs(matrixBias) + expandedU).toFixed(3)}`],
      ["Verdict", verdict, commutable ? "Within limit" : "Exceeds allowable bias"],
    ],
  };

  return finiteOk({ ok: true, matrixBias, totalBias, expandedU, commutable, strictPass, verdict, tableData });
}
