// Daptomycin AUC/MIC PK dosing & myopathy check (Roadmap D4-277).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface DaptoAucMicResult {
  keHr: number;
  halfLifeHr: number;
  auc24: number;
  aucMicRatio: number;
  targetMet: boolean;
  tableData: TableData;
}

export function computeDaptomycinAucMic(input: {
  c1MgL: number;
  c2MgL: number;
  deltaTHr: number;
  micMgL: number;
  doseIntervalHr?: number;
}): Result<DaptoAucMicResult> {
  const { c1MgL, c2MgL, deltaTHr, micMgL } = input ?? {};
  const tau = input?.doseIntervalHr ?? 24;
  if (
    ![c1MgL, c2MgL, deltaTHr, micMgL, tau].every(Number.isFinite) ||
    c1MgL <= 0 || c2MgL <= 0 || c2MgL >= c1MgL || deltaTHr <= 0 || micMgL <= 0 || tau <= 0
  ) {
    return { ok: false, error: "Require c1 > c2 > 0, deltaTHr > 0, micMgL > 0, tau > 0." };
  }
  const keHr = Math.log(c1MgL / c2MgL) / deltaTHr;
  const halfLifeHr = Math.LN2 / keHr;
  // Approximate single-interval steady-state AUC from log-linear extrapolation over tau.
  const c0 = c1MgL;
  const cTau = c0 * Math.exp(-keHr * tau);
  const aucInterval = (c0 - cTau) / keHr;
  const auc24 = aucInterval * (24 / tau);
  const aucMicRatio = auc24 / micMgL;
  const targetMet = aucMicRatio >= 666;

  const tableData: TableData = {
    columns: ["Daptomycin AUC/MIC Metric", "Value"],
    rows: [
      ["ke / t½", `${keHr.toFixed(3)} h⁻¹ / ${halfLifeHr.toFixed(2)} h`],
      ["Estimated AUC₂₄", `${auc24.toFixed(0)} mg·h/L`],
      ["AUC₂₄ / MIC", `${aucMicRatio.toFixed(0)} (${targetMet ? "Target >=666 met" : "Below 666"})`],
    ],
  };
  return finiteOk({ ok: true, keHr, halfLifeHr, auc24, aucMicRatio, targetMet, tableData });
}

export interface DaptoWeightDoseResult {
  doseMg: number;
  basisWeightKg: number;
  tableData: TableData;
}

export function computeDaptomycinWeightDose(input: {
  actualKg: number;
  idealKg: number;
  mgPerKg: number;
}): Result<DaptoWeightDoseResult> {
  const { actualKg, idealKg, mgPerKg } = input ?? {};
  if (![actualKg, idealKg, mgPerKg].every(Number.isFinite) || actualKg <= 0 || idealKg <= 0 || mgPerKg <= 0) {
    return { ok: false, error: "Weights and mg/kg must be finite and > 0." };
  }
  // Use AdjBW if obese (>120% IBW), otherwise actual body weight.
  const basisWeightKg = actualKg > 1.2 * idealKg ? idealKg + 0.4 * (actualKg - idealKg) : actualKg;
  const doseMg = basisWeightKg * mgPerKg;

  const tableData: TableData = {
    columns: ["Daptomycin Weight Dosing", "Value"],
    rows: [
      ["Dosing Weight Used", `${basisWeightKg.toFixed(1)} kg`],
      ["Calculated Dose", `${doseMg.toFixed(0)} mg (${mgPerKg} mg/kg)`],
    ],
  };
  return finiteOk({ ok: true, doseMg, basisWeightKg, tableData });
}

export interface DaptoCminResult {
  riskStatus: "Low CPK Risk (<24.3 mg/L)" | "Elevated CPK Risk (>=24.3 mg/L)";
  tableData: TableData;
}

export function computeDaptomycinCminCpk(input: {
  cminMgL: number;
}): Result<DaptoCminResult> {
  const cmin = input?.cminMgL;
  if (!Number.isFinite(cmin) || cmin < 0) {
    return { ok: false, error: "Cmin must be finite and >= 0 mg/L." };
  }
  const riskStatus: DaptoCminResult["riskStatus"] =
    cmin >= 24.3 ? "Elevated CPK Risk (>=24.3 mg/L)" : "Low CPK Risk (<24.3 mg/L)";
  const tableData: TableData = {
    columns: ["Daptomycin Myopathy Watch", "Value"],
    rows: [
      ["Measured Cmin", `${cmin.toFixed(1)} mg/L`],
      ["CPK Risk Status", riskStatus],
    ],
  };
  return finiteOk({ ok: true, riskStatus, tableData });
}
