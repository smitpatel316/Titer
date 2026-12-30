// CLSI EP22 / FMEA analytical risk priority evaluator (Roadmap S2-334).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface ClsiEp22Result {
  initialRpn: number;
  residualRpn: number;
  reductionPct: number;
  tier: string;
  tableData: TableData;
}

export function computeClsiEp22RiskMitigation(input: {
  severity: number;
  occurrence: number;
  detection: number;
  occMitigated: number;
  detMitigated: number;
}): Result<ClsiEp22Result> {
  const { severity, occurrence, detection, occMitigated, detMitigated } = input ?? {};
  const vals = [severity, occurrence, detection, occMitigated, detMitigated];
  if (!vals.every(Number.isFinite) || vals.some((v) => !Number.isInteger(v) || v < 1 || v > 5)) {
    return { ok: false, error: "All FMEA scores (S, O, D) must be integers from 1 to 5." };
  }
  const initialRpn = severity * occurrence * detection;
  const residualRpn = severity * occMitigated * detMitigated;
  const reductionPct = ((initialRpn - residualRpn) / initialRpn) * 100;
  const tier =
    residualRpn <= 12
      ? "Acceptable (≤12)"
      : residualRpn <= 36
        ? "ALARP / Review (13–36)"
        : "Unacceptable (>36)";

  const tableData: TableData = {
    columns: ["CLSI EP22 / FMEA Metric", "Value", "Detail"],
    rows: [
      ["Initial RPN (S×O×D)", String(initialRpn), `${severity}×${occurrence}×${detection}`],
      ["Residual RPN (S×Om×Dm)", String(residualRpn), `${severity}×${occMitigated}×${detMitigated}`],
      ["Risk Reduction (%)", `${reductionPct.toFixed(1)}%`, tier],
    ],
  };
  return finiteOk({ ok: true, initialRpn, residualRpn, reductionPct, tier, tableData });
}
