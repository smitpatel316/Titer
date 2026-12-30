// Mycophenolate (MPA) limited-sampling AUC, adjustment & salt conversion (Roadmap D4-263).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface MpaLssResult {
  auc012MgHrL: number;
  inTarget: boolean;
  tableData: TableData;
}

export function computeMpaLssAuc(input: {
  c0MgL: number;
  c05MgL: number;
  c2MgL: number;
}): Result<MpaLssResult> {
  const { c0MgL, c05MgL, c2MgL } = input ?? {};
  if (![c0MgL, c05MgL, c2MgL].every(Number.isFinite) || c0MgL < 0 || c05MgL < 0 || c2MgL < 0) {
    return { ok: false, error: "Concentrations C0, C0.5, and C2 must be finite and >= 0." };
  }
  const auc012MgHrL = 7.75 + 6.49 * c0MgL + 0.76 * c05MgL + 2.43 * c2MgL;
  const inTarget = auc012MgHrL >= 30 && auc012MgHrL <= 60;
  const tableData: TableData = {
    columns: ["MPA Limited-Sampling AUC0-12", "Value"],
    rows: [
      ["Estimated AUC0-12", `${auc012MgHrL.toFixed(2)} mg·h/L`],
      ["Target Range (30–60 mg·h/L)", inTarget ? "In range" : "Out of range"],
      ...(c0MgL === 0 && c05MgL === 0 && c2MgL === 0
        ? [["Warning", "All concentrations zero: estimate is the regression intercept only"] as [string, string]]
        : []),
    ],
  };
  return finiteOk({ ok: true, auc012MgHrL, inTarget, tableData });
}

export interface MpaAdjResult {
  newDoseMg: number;
  ratio: number;
  tableData: TableData;
}

export function computeMpaDoseAdjust(input: {
  currentDoseMg: number;
  measuredAuc: number;
  targetAuc?: number;
}): Result<MpaAdjResult> {
  const currentDoseMg = input?.currentDoseMg;
  const measuredAuc = input?.measuredAuc;
  const targetAuc = input?.targetAuc ?? 45;
  if (
    !Number.isFinite(currentDoseMg) || currentDoseMg <= 0 ||
    !Number.isFinite(measuredAuc) || measuredAuc <= 0 ||
    !Number.isFinite(targetAuc) || targetAuc <= 0
  ) {
    return { ok: false, error: "Require current dose, measured AUC, and target AUC > 0." };
  }
  const ratio = targetAuc / measuredAuc;
  const newDoseMg = currentDoseMg * ratio;
  const tableData: TableData = {
    columns: ["MPA Proportional Dose Adjust", "Value"],
    rows: [
      ["Measured → Target AUC", `${measuredAuc.toFixed(1)} → ${targetAuc.toFixed(1)} mg·h/L`],
      ["Suggested Dose", `${newDoseMg.toPrecision(4)} mg q12h`],
    ],
  };
  return finiteOk({ ok: true, newDoseMg, ratio, tableData });
}

export interface MpaSaltResult {
  ecMpsEquivMg: number;
  tableData: TableData;
}

export function computeMpaSaltConvert(input: {
  mmfDoseMg: number;
}): Result<MpaSaltResult> {
  const mmfDoseMg = input?.mmfDoseMg;
  if (!Number.isFinite(mmfDoseMg) || mmfDoseMg <= 0) {
    return { ok: false, error: "Require MMF dose > 0 mg." };
  }
  const ecMpsEquivMg = mmfDoseMg * 0.72;
  const tableData: TableData = {
    columns: ["MMF to EC-MPS Conversion", "Value"],
    rows: [
      ["MMF Input Dose", `${mmfDoseMg.toFixed(0)} mg`],
      ["Equimolar EC-MPS (×0.72)", `${ecMpsEquivMg.toPrecision(4)} mg`],
    ],
  };
  return finiteOk({ ok: true, ecMpsEquivMg, tableData });
}
