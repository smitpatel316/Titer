// Extended-interval aminoglycoside Hartford PK dosing & two-point fit (Roadmap D4-231).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface HartfordResult {
  doseMg: number;
  intervalHr: number;
  tableData: TableData;
}

export function computeHartfordDoseInterval(input: {
  weightKg: number;
  crclMlMin: number;
  mgPerKg?: number;
}): Result<HartfordResult> {
  const weightKg = input?.weightKg;
  const crclMlMin = input?.crclMlMin;
  const mgPerKg = input?.mgPerKg ?? 7;
  if ([weightKg, crclMlMin, mgPerKg].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Weight, CrCl, and mg/kg dose must be > 0." };
  }
  const doseMg = weightKg * mgPerKg;
  if (!Number.isFinite(doseMg)) {
    return { ok: false, error: "Hartford dose is not finite (overflow)." };
  }
  const intervalHr = crclMlMin >= 60 ? 24 : crclMlMin >= 40 ? 36 : crclMlMin >= 20 ? 48 : 0;
  if (intervalHr === 0) {
    return { ok: false, error: "CrCl < 20 mL/min is excluded from Hartford extended-interval nomogram; use conventional dosing." };
  }

  const tableData: TableData = {
    columns: ["Hartford Nomogram Dosing", "Value"],
    rows: [
      [`Dose (${mgPerKg} mg/kg × ${weightKg} kg)`, `${doseMg.toFixed(0)} mg`],
      ["Initial Interval (CrCl-based)", `q${intervalHr}h (CrCl = ${crclMlMin} mL/min)`],
    ],
  };

  return finiteOk({ ok: true, doseMg, intervalHr, tableData });
}

export interface AgKeVdResult {
  kePerHr: number;
  halfLifeHr: number;
  vdL: number;
  tableData: TableData;
}

export function computeAminoglycosideKeVd(input: {
  c1MgL: number;
  c2MgL: number;
  deltaTHr: number;
  doseMg: number;
  tInfHr?: number;
  t1PostInfHr?: number;
}): Result<AgKeVdResult> {
  const c1MgL = input?.c1MgL;
  const c2MgL = input?.c2MgL;
  const deltaTHr = input?.deltaTHr;
  const doseMg = input?.doseMg;
  const tInfHr = input?.tInfHr ?? 0.5;
  const t1PostInfHr = input?.t1PostInfHr ?? 0;
  if ([c1MgL, c2MgL, deltaTHr, doseMg, tInfHr].some((v) => !Number.isFinite(v) || v <= 0) ||
      !Number.isFinite(t1PostInfHr) || t1PostInfHr < 0 || c2MgL >= c1MgL) {
    return { ok: false, error: "Require positive inputs and C₁ > C₂." };
  }
  const kePerHr = Math.log(c1MgL / c2MgL) / deltaTHr;
  const halfLifeHr = Math.LN2 / kePerHr;
  // C1 is the end-of-infusion peak only when t1PostInfHr = 0; a later
  // sample must be extrapolated back or Vd is overestimated by e^(ke*t1).
  const cPeakExtrapolated = c1MgL * Math.exp(kePerHr * t1PostInfHr);
  const vdL = ((doseMg / tInfHr) * (1 - Math.exp(-kePerHr * tInfHr))) / (kePerHr * cPeakExtrapolated);
  if (![kePerHr, halfLifeHr, vdL].every(Number.isFinite)) {
    return { ok: false, error: "Two-point fit is not finite (overflow/underflow)." };
  }

  const tableData: TableData = {
    columns: ["Aminoglycoside Two-Point Fit", "Value"],
    rows: [
      ["k_e / Half-Life t₁/₂", `${kePerHr.toFixed(4)} hr⁻¹ / ${halfLifeHr.toFixed(2)} hr`],
      ["Volume of Distribution V_d", `${vdL.toFixed(2)} L`],
    ],
  };

  return finiteOk({ ok: true, kePerHr, halfLifeHr, vdL, tableData });
}

export interface PeakTroughResult {
  cPeakMgL: number;
  cTroughMgL: number;
  tableData: TableData;
}

export function computePeakTroughPredict(input: {
  doseMg: number;
  vdL: number;
  kePerHr: number;
  tauHr?: number;
  tInfHr?: number;
}): Result<PeakTroughResult> {
  const doseMg = input?.doseMg;
  const vdL = input?.vdL;
  const kePerHr = input?.kePerHr;
  const tauHr = input?.tauHr ?? 24;
  const tInfHr = input?.tInfHr ?? 0.5;
  if ([doseMg, vdL, kePerHr, tauHr, tInfHr].some((v) => !Number.isFinite(v) || v <= 0) || tInfHr >= tauHr) {
    return { ok: false, error: "Require positive inputs and infusion duration < interval τ." };
  }
  const cPeakMgL = ((doseMg / tInfHr) * (1 - Math.exp(-kePerHr * tInfHr))) / (kePerHr * vdL * (1 - Math.exp(-kePerHr * tauHr)));
  const cTroughMgL = cPeakMgL * Math.exp(-kePerHr * (tauHr - tInfHr));
  if (!Number.isFinite(cPeakMgL) || !Number.isFinite(cTroughMgL)) {
    return { ok: false, error: "Peak/trough prediction is not finite (overflow/underflow)." };
  }

  const tableData: TableData = {
    columns: ["Steady-State Peak / Trough", "Value"],
    rows: [
      ["Predicted C_peak,ss", `${cPeakMgL.toFixed(2)} mg/L`],
      ["Predicted C_trough,ss", `${cTroughMgL.toFixed(2)} mg/L`],
    ],
  };

  return finiteOk({ ok: true, cPeakMgL, cTroughMgL, tableData });
}
