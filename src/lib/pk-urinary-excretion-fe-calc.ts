// Urinary excretion PK: fe, renal clearance CL_R & sigma-minus ke (Roadmap D4-225).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface RenalFeResult {
  fe: number;
  fePct: number;
  clNonRenal: number | null;
  tableData: TableData;
}

export function computeRenalFractionFe(input: {
  aeInfMg: number;
  doseMg: number;
  clTotalLHr?: number;
}): Result<RenalFeResult> {
  const { aeInfMg, doseMg, clTotalLHr } = input ?? {};
  if (!Number.isFinite(aeInfMg) || !Number.isFinite(doseMg) || aeInfMg < 0 || doseMg <= 0 || aeInfMg > doseMg) {
    return { ok: false, error: "Require Dose > 0 mg and 0 <= Ae_∞ <= Dose." };
  }
  if (clTotalLHr !== undefined && (!Number.isFinite(clTotalLHr) || clTotalLHr <= 0)) {
    return { ok: false, error: "Total clearance CL_total must be > 0 when provided." };
  }
  const fe = aeInfMg / doseMg;
  const fePct = fe * 100;
  const clNonRenal = clTotalLHr !== undefined ? clTotalLHr * (1 - fe) : null;

  const tableData: TableData = {
    columns: ["Renal Excretion Fraction f_e", "Value"],
    rows: [
      ["f_e (Ae_∞ / Dose)", `${fe.toFixed(4)} (${fePct.toFixed(1)}%)`],
      ["Non-Renal Share (1 − f_e)", `${((1 - fe) * 100).toFixed(1)}%`],
      ...(clNonRenal !== null ? [["CL_nonrenal", `${clNonRenal.toFixed(3)} L/hr`]] : []),
    ],
  };

  return finiteOk({ ok: true, fe, fePct, clNonRenal, tableData });
}

export interface RenalClAeResult {
  clRenalLHr: number;
  ratioToGfr: number;
  mechanism: string;
  tableData: TableData;
}

export function computeRenalClearanceAe(input: {
  aeIntervalMg: number;
  aucIntervalMgHrL: number;
  gfrLHr?: number;
}): Result<RenalClAeResult> {
  const aeIntervalMg = input?.aeIntervalMg;
  const aucIntervalMgHrL = input?.aucIntervalMgHrL;
  const gfrLHr = input?.gfrLHr ?? 7.2; // ~120 mL/min
  if (!Number.isFinite(aeIntervalMg) || aeIntervalMg < 0 || !Number.isFinite(aucIntervalMgHrL) ||
      aucIntervalMgHrL <= 0 || !Number.isFinite(gfrLHr) || gfrLHr <= 0) {
    return { ok: false, error: "Require Ae >= 0, AUC > 0, and GFR > 0 L/hr." };
  }
  const clRenalLHr = aeIntervalMg / aucIntervalMgHrL;
  if (!Number.isFinite(clRenalLHr)) {
    return { ok: false, error: "Renal clearance is not finite (overflow)." };
  }
  const ratioToGfr = clRenalLHr / gfrLHr;
  const mechanism = ratioToGfr > 1.2 ? "Net tubular secretion" : ratioToGfr < 0.8 ? "Net reabsorption / binding" : "Filtration-dominated";

  const tableData: TableData = {
    columns: ["Renal Clearance CL_R", "Value"],
    rows: [
      ["CL_R (Ae / AUC)", `${clRenalLHr.toFixed(3)} L/hr (${(clRenalLHr * 1000 / 60).toFixed(1)} mL/min)`],
      ["CL_R / GFR Ratio", `${ratioToGfr.toFixed(2)}× (${mechanism})`],
    ],
  };

  return finiteOk({ ok: true, clRenalLHr, ratioToGfr, mechanism, tableData });
}

export interface SigmaMinusResult {
  remainingMg: number;
  kePerHr: number;
  halfLifeHr: number;
  tableData: TableData;
}

export function computeSigmaMinusKe(input: {
  aeInfMg: number;
  aeCumulativeTMg: number;
  timeHr: number;
}): Result<SigmaMinusResult> {
  const { aeInfMg, aeCumulativeTMg, timeHr } = input ?? {};
  if (!Number.isFinite(aeInfMg) || !Number.isFinite(aeCumulativeTMg) || !Number.isFinite(timeHr) ||
      aeInfMg <= 0 || aeCumulativeTMg <= 0 || aeCumulativeTMg >= aeInfMg || timeHr <= 0) {
    return { ok: false, error: "Require 0 < Ae(t) < Ae_∞ and time t > 0 hr (zero excretion cannot estimate k_e)." };
  }
  const remainingMg = aeInfMg - aeCumulativeTMg;
  const kePerHr = -Math.log(remainingMg / aeInfMg) / timeHr;
  const halfLifeHr = Math.LN2 / kePerHr;
  if (!Number.isFinite(kePerHr) || !Number.isFinite(halfLifeHr)) {
    return { ok: false, error: "Sigma-minus k_e is not finite (overflow/underflow)." };
  }

  const tableData: TableData = {
    columns: ["Sigma-Minus Urinary Rate", "Value"],
    rows: [
      ["Amount Remaining (Ae_∞ − Ae(t))", `${remainingMg.toFixed(3)} mg`],
      ["Elimination Rate k_e", `${kePerHr.toFixed(4)} hr⁻¹`],
      ["Elimination Half-Life t₁/₂", `${halfLifeHr.toFixed(2)} hr`],
    ],
  };

  return finiteOk({ ok: true, remainingMg, kePerHr, halfLifeHr, tableData });
}
