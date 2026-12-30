// Vancomycin Sawchuk-Zaske two-sample ke, Vd, AUC24 & target-AUC dosing (Roadmap D4-229).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface SawchukKeVdResult {
  kePerHr: number;
  halfLifeHr: number;
  cPeakExtrapolated: number;
  cTroughExtrapolated: number;
  vdL: number;
  tableData: TableData;
}

export function computeSawchukKeVd(input: {
  doseMg: number;
  tInfHr?: number;
  tauHr?: number;
  c1MgL: number;
  c2MgL: number;
  deltaTHr: number;
  t1PostInfHr?: number;
}): Result<SawchukKeVdResult> {
  const doseMg = input?.doseMg;
  const tInfHr = input?.tInfHr ?? 1;
  const tauHr = input?.tauHr ?? 12;
  const c1MgL = input?.c1MgL;
  const c2MgL = input?.c2MgL;
  const deltaTHr = input?.deltaTHr;
  const t1PostInfHr = input?.t1PostInfHr ?? 1;
  if ([doseMg, tInfHr, tauHr, c1MgL, c2MgL, deltaTHr].some((v) => !Number.isFinite(v) || v <= 0) ||
      !Number.isFinite(t1PostInfHr) || t1PostInfHr < 0 || c2MgL >= c1MgL) {
    return { ok: false, error: "Require positive dose/times/concentrations and C₁ > C₂." };
  }
  if (tInfHr >= tauHr) {
    return { ok: false, error: "Infusion duration must be < dosing interval τ." };
  }
  if (t1PostInfHr + deltaTHr > tauHr - tInfHr) {
    return { ok: false, error: "Second sample falls after the next dose (t₁ + Δt exceeds τ − t_inf)." };
  }
  const kePerHr = Math.log(c1MgL / c2MgL) / deltaTHr;
  const halfLifeHr = Math.LN2 / kePerHr;
  const cPeakExtrapolated = c1MgL * Math.exp(kePerHr * t1PostInfHr);
  const cTroughExtrapolated = cPeakExtrapolated * Math.exp(-kePerHr * (tauHr - tInfHr));
  const denom = cPeakExtrapolated - cTroughExtrapolated * Math.exp(-kePerHr * tInfHr);
  if (denom <= 1e-12) {
    return { ok: false, error: "Degenerate Sawchuk-Zaske Vd denominator." };
  }
  const vdL = ((doseMg / tInfHr) * (1 - Math.exp(-kePerHr * tInfHr))) / (kePerHr * denom);
  if (![kePerHr, halfLifeHr, cPeakExtrapolated, cTroughExtrapolated, vdL].every(Number.isFinite)) {
    return { ok: false, error: "Sawchuk-Zaske fit is not finite (overflow/underflow)." };
  }

  const tableData: TableData = {
    columns: ["Sawchuk-Zaske PK Fit", "Value"],
    rows: [
      ["Elimination Rate k_e / t₁/₂", `${kePerHr.toFixed(4)} hr⁻¹ / ${halfLifeHr.toFixed(2)} hr`],
      ["Extrapolated C_peak / C_trough", `${cPeakExtrapolated.toFixed(2)} / ${cTroughExtrapolated.toFixed(2)} mg/L`],
      ["Estimated V_d", `${vdL.toFixed(2)} L`],
    ],
  };

  return finiteOk({ ok: true, kePerHr, halfLifeHr, cPeakExtrapolated, cTroughExtrapolated, vdL, tableData });
}

export interface TwoSampleAuc24Result {
  aucInfusion: number;
  aucElimination: number;
  aucTau: number;
  auc24: number;
  withinTarget: boolean;
  tableData: TableData;
}

export function computeTwoSampleAuc24(input: {
  cPeakMgL: number;
  cTroughMgL: number;
  kePerHr: number;
  tInfHr?: number;
  tauHr?: number;
}): Result<TwoSampleAuc24Result> {
  const cPeakMgL = input?.cPeakMgL;
  const cTroughMgL = input?.cTroughMgL;
  const kePerHr = input?.kePerHr;
  const tInfHr = input?.tInfHr ?? 1;
  const tauHr = input?.tauHr ?? 12;
  if ([cPeakMgL, cTroughMgL, kePerHr, tInfHr, tauHr].some((v) => !Number.isFinite(v) || v <= 0) || cTroughMgL >= cPeakMgL) {
    return { ok: false, error: "Require positive concentrations/rates/times and C_peak > C_trough." };
  }
  if (tInfHr >= tauHr) {
    return { ok: false, error: "Infusion duration must be < dosing interval τ." };
  }
  const aucInfusion = 0.5 * (cPeakMgL + cTroughMgL) * tInfHr;
  const aucElimination = (cPeakMgL - cTroughMgL) / kePerHr;
  const aucTau = aucInfusion + aucElimination;
  const auc24 = aucTau * (24 / tauHr);
  if (![aucInfusion, aucElimination, aucTau, auc24].every(Number.isFinite)) {
    return { ok: false, error: "AUC estimate is not finite (overflow/underflow)." };
  }
  const withinTarget = auc24 >= 400 && auc24 <= 600;

  const tableData: TableData = {
    columns: ["Vancomycin AUC₂₄ Estimate", "Value"],
    rows: [
      ["AUC per Interval (τ)", `${aucTau.toFixed(1)} mg·hr/L`],
      ["24-Hour Exposure AUC₂₄", `${auc24.toFixed(1)} mg·hr/L`],
      ["Target Range (400–600)", withinTarget ? "ON TARGET" : "OUT OF RANGE"],
    ],
  };

  return finiteOk({ ok: true, aucInfusion, aucElimination, aucTau, auc24, withinTarget, tableData });
}

export interface TargetAucDoseResult {
  newTotalDailyMg: number;
  newDosePerIntervalMg: number;
  clearanceLHr: number;
  tableData: TableData;
}

export function computeDoseForTargetAuc(input: {
  currentDailyDoseMg: number;
  currentAuc24: number;
  targetAuc24?: number;
  tauHr?: number;
}): Result<TargetAucDoseResult> {
  const currentDailyDoseMg = input?.currentDailyDoseMg;
  const currentAuc24 = input?.currentAuc24;
  const targetAuc24 = input?.targetAuc24 ?? 500;
  const tauHr = input?.tauHr ?? 12;
  if ([currentDailyDoseMg, currentAuc24, targetAuc24, tauHr].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Current dose, current/target AUC₂₄, and interval τ must be > 0." };
  }
  const clearanceLHr = currentDailyDoseMg / currentAuc24;
  const newTotalDailyMg = clearanceLHr * targetAuc24;
  const newDosePerIntervalMg = newTotalDailyMg * (tauHr / 24);
  if (![clearanceLHr, newTotalDailyMg, newDosePerIntervalMg].every(Number.isFinite)) {
    return { ok: false, error: "Target-AUC dose is not finite (overflow)." };
  }

  const tableData: TableData = {
    columns: ["Target AUC₂₄ Dose Adjustment", "Value"],
    rows: [
      ["Patient Clearance CL", `${clearanceLHr.toFixed(2)} L/hr`],
      [`Recommended Daily Dose (AUC=${targetAuc24})`, `${newTotalDailyMg.toFixed(0)} mg/day`],
      [`Dose per ${tauHr} hr Interval`, `${newDosePerIntervalMg.toFixed(0)} mg q${tauHr}h`],
    ],
  };

  return finiteOk({ ok: true, newTotalDailyMg, newDosePerIntervalMg, clearanceLHr, tableData });
}
