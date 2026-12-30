// CLSI EP18 laboratory risk-control plan evaluator (Roadmap S2-336).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface ClsiEp18Result {
  baselineRisk: number;
  residualRisk: number;
  reductionPct: number;
  tier: "Acceptable" | "Review / Mitigate" | "Unacceptable";
  tableData: TableData;
}

export function computeClsiEp18RiskControl(input: {
  severity: number;
  occurrenceProb: number;
  harmProb: number;
  detectionEfficacy: number;
}): Result<ClsiEp18Result> {
  const { severity, occurrenceProb, harmProb, detectionEfficacy } = input ?? {};
  if (![severity, occurrenceProb, harmProb, detectionEfficacy].every(Number.isFinite)) {
    return { ok: false, error: "All CLSI EP18 inputs must be finite numbers." };
  }
  if (!Number.isInteger(severity) || severity < 1 || severity > 5) {
    return { ok: false, error: "Severity score must be an integer between 1 and 5." };
  }
  if (occurrenceProb <= 0 || occurrenceProb > 1 || harmProb <= 0 || harmProb > 1) {
    return { ok: false, error: "Probabilities P1 and P2 must be in (0, 1]." };
  }
  if (detectionEfficacy < 0 || detectionEfficacy >= 1) {
    return { ok: false, error: "Control detection efficacy D must be in [0, 1)." };
  }
  const baselineRisk = severity * occurrenceProb * harmProb * 100;
  const residualRisk = baselineRisk * (1 - detectionEfficacy);
  const reductionPct = detectionEfficacy * 100;
  const tier: ClsiEp18Result["tier"] =
    residualRisk <= 5 ? "Acceptable" : residualRisk <= 15 ? "Review / Mitigate" : "Unacceptable";

  const tableData: TableData = {
    columns: ["CLSI EP18 Metric", "Value", "Assessment"],
    rows: [
      ["Baseline Risk Index (R0)", baselineRisk.toFixed(2), `S=${severity}, P1=${occurrenceProb}, P2=${harmProb}`],
      ["Residual Risk Index (R1)", residualRisk.toFixed(2), `Control efficacy D=${detectionEfficacy.toFixed(2)}`],
      ["Risk Reduction (%)", `${reductionPct.toFixed(1)}%`, tier],
    ],
  };
  return finiteOk({ ok: true, baselineRisk, residualRisk, reductionPct, tier, tableData });
}
