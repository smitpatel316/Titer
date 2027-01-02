// Rosenthal & Rubin (1982) Binomial Effect Size Display (BESD) (Roadmap S2-500).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseBesdNum(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export interface RosenthalBesdInput {
  inputType: "pearson-r" | "cohen-d";
  value: number;
}

export interface RosenthalBesdResult {
  inputType: "pearson-r" | "cohen-d";
  r: number;
  rSquared: number;
  cohenD: number;
  treatmentSuccessPct: number;
  controlSuccessPct: number;
  riskDiffPct: number;
  relativeRisk: number;
  oddsRatio: number;
  impliedNnt: number | null;
  tableData: TableData;
}

export function computeRosenthalBesd(input: RosenthalBesdInput): Result<RosenthalBesdResult> {
  const { inputType, value } = input;
  if (inputType !== "pearson-r" && inputType !== "cohen-d") {
    return { ok: false, error: "inputType must be 'pearson-r' or 'cohen-d'." };
  }
  if (!Number.isFinite(value)) return { ok: false, error: "Effect-size value must be a finite number." };

  let r = value;
  let cohenD = 0;
  if (inputType === "pearson-r") {
    if (value <= -1 || value >= 1) return { ok: false, error: "Pearson r must be strictly in (-1, 1)." };
    r = value;
    cohenD = (2 * r) / Math.sqrt(1 - r * r);
  } else {
    if (Math.abs(value) > 20) return { ok: false, error: "Cohen d must be in [-20, 20]." };
    cohenD = value;
    r = value / Math.sqrt(value * value + 4);
  }

  const rSquared = r * r;
  const pT = 0.5 + r / 2;
  const pC = 0.5 - r / 2;
  const treatmentSuccessPct = pT * 100;
  const controlSuccessPct = pC * 100;
  const riskDiffPct = r * 100;
  const relativeRisk = pT / pC;
  const oddsRatio = relativeRisk * relativeRisk;
  const impliedNnt = r !== 0 ? 1 / Math.abs(r) : null;

  return finiteOk({
    ok: true,
    inputType, r, rSquared, cohenD, treatmentSuccessPct, controlSuccessPct, riskDiffPct, relativeRisk, oddsRatio, impliedNnt,
    tableData: {
      columns: ["Rosenthal-Rubin BESD Metric", "Value", "Notes"],
      rows: [
        ["Pearson r / Variance explained (r^2)", `${r.toFixed(4)} / ${(rSquared * 100).toFixed(2)}%`, `Equivalent Cohen d = ${cohenD.toFixed(4)}`],
        ["Treatment success rate (0.5 + r/2)", `${treatmentSuccessPct.toFixed(2)}%`, "50/50 baseline BESD display"],
        ["Control success rate (0.5 - r/2)", `${controlSuccessPct.toFixed(2)}%`, "50/50 baseline BESD display"],
        ["Absolute risk difference (p_T - p_C)", `${riskDiffPct.toFixed(2)} pp`, "Equals r * 100%"],
        ["BESD Relative Risk (RR)", relativeRisk.toFixed(4), "(1 + r) / (1 - r)"],
        ["BESD Odds Ratio (OR)", oddsRatio.toFixed(4), "((1 + r) / (1 - r))^2"],
        [r < 0 ? "Implied NNH (1 / |r|)" : "Implied NNT (1 / |r|)", impliedNnt === null ? "Undefined (r = 0)" : impliedNnt >= 1000000 ? impliedNnt.toExponential(4) : impliedNnt.toFixed(2), r < 0 ? "Negative r: number needed to harm, 50% base rate" : "Under 50% base rate"],
      ],
    },
  });
}
