// Extended-interval aminoglycoside Hartford PK dosing & two-point fit (Roadmap D4-231).
import type { TableData } from "../store/types";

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

  return { ok: true, doseMg, intervalHr, tableData };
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
}): Result<AgKeVdResult> {
  const c1MgL = input?.c1MgL;
  const c2MgL = input?.c2MgL;
  const deltaTHr = input?.deltaTHr;
  const doseMg = input?.doseMg;
  const tInfHr = input?.tInfHr ?? 0.5;
  if ([c1MgL, c2MgL, deltaTHr, doseMg, tInfHr].some((v) => !Number.isFinite(v) || v <= 0) || c2MgL >= c1MgL) {
    return { ok: false, error: "Require positive inputs and C₁ > C₂." };
  }
  const kePerHr = Math.log(c1MgL / c2MgL) / deltaTHr;
  const halfLifeHr = Math.LN2 / kePerHr;
  const vdL = ((doseMg / tInfHr) * (1 - Math.exp(-kePerHr * tInfHr))) / (kePerHr * c1MgL);

  const tableData: TableData = {
    columns: ["Aminoglycoside Two-Point Fit", "Value"],
    rows: [
      ["k_e / Half-Life t₁/₂", `${kePerHr.toFixed(4)} hr⁻¹ / ${halfLifeHr.toFixed(2)} hr`],
      ["Volume of Distribution V_d", `${vdL.toFixed(2)} L`],
    ],
  };

  return { ok: true, kePerHr, halfLifeHr, vdL, tableData };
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

  const tableData: TableData = {
    columns: ["Steady-State Peak / Trough", "Value"],
    rows: [
      ["Predicted C_peak,ss", `${cPeakMgL.toFixed(2)} mg/L`],
      ["Predicted C_trough,ss", `${cTroughMgL.toFixed(2)} mg/L`],
    ],
  };

  return { ok: true, cPeakMgL, cTroughMgL, tableData };
}
