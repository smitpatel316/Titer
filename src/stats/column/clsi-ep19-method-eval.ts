// CLSI EP19 analytical performance & total error readiness (Roadmap S2-330).
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface ClsiEp19Result {
  biasPct: number;
  cvPct: number;
  recoveryPct: number;
  totalErrPct: number;
  pass: boolean;
  tableData: TableData;
}

export function computeClsiEp19MethodEval(input: {
  measuredMean: number;
  referenceMean: number;
  sd: number;
  teaPct: number;
}): Result<ClsiEp19Result> {
  const { measuredMean, referenceMean, sd, teaPct } = input ?? {};
  if (
    ![measuredMean, referenceMean, sd, teaPct].every(Number.isFinite) ||
    measuredMean === 0 || referenceMean === 0 || sd < 0 || teaPct <= 0
  ) {
    return { ok: false, error: "Require finite non-zero means, SD >= 0, and TEa % > 0." };
  }
  const biasPct = ((measuredMean - referenceMean) / Math.abs(referenceMean)) * 100;
  const cvPct = (sd / Math.abs(measuredMean)) * 100;
  const recoveryPct = (measuredMean / referenceMean) * 100;
  const totalErrPct = Math.abs(biasPct) + 1.65 * cvPct;
  const pass = totalErrPct <= teaPct;

  const tableData: TableData = {
    columns: ["CLSI EP19 Performance Metric", "Value", "Criterion"],
    rows: [
      ["Bias (%) / Recovery (%)", `${biasPct >= 0 ? "+" : ""}${biasPct.toFixed(2)}% / ${recoveryPct.toFixed(1)}%`, "Measured vs Reference"],
      ["Imprecision CV (%)", `${cvPct.toFixed(2)}%`, `SD = ${sd.toFixed(3)}`],
      ["Total Error (|Bias|+1.65·CV)", `${totalErrPct.toFixed(2)}%`, `TEa = ${teaPct.toFixed(2)}%`],
      ["Verdict", pass ? "PASS" : "REVIEW", pass ? "TE <= TEa" : "TE > TEa"],
    ],
  };

  return finiteOk({ ok: true, biasPct, cvPct, recoveryPct, totalErrPct, pass, tableData });
}
