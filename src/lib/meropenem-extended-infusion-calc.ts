// Meropenem extended-infusion fT>MIC, renal CrCl dosing & pump rate (Roadmap D4-267).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface MeroFtMicResult {
  kePerHr: number;
  c0UnboundMgL: number;
  fTAboveMicPct: number;
  tableData: TableData;
}

export function computeMeroFtMic(input: {
  doseMg: number;
  vdL?: number;
  clLhr?: number;
  micMgL?: number;
  tauHr?: number;
  fUnbound?: number;
  infuseHours?: number;
}): Result<MeroFtMicResult> {
  const doseMg = input?.doseMg;
  const vdL = input?.vdL ?? 20;
  const clLhr = input?.clLhr ?? 10;
  const micMgL = input?.micMgL ?? 4;
  const tauHr = input?.tauHr ?? 8;
  const fUnbound = input?.fUnbound ?? 0.98;
  const infuseHours = input?.infuseHours ?? 3;
  if (
    ![doseMg, vdL, clLhr, micMgL, tauHr, fUnbound, infuseHours].every(Number.isFinite) ||
    doseMg <= 0 || vdL <= 0 || clLhr <= 0 || micMgL <= 0 || tauHr <= 0 ||
    fUnbound <= 0 || fUnbound > 1 || infuseHours <= 0 || infuseHours > tauHr
  ) {
    return { ok: false, error: "Require positive PK parameters, fUnbound in (0, 1], and 0 < infusion <= tau." };
  }
  // Extended-infusion model (single dose, one compartment): free
  // concentration rises toward fUnbound * (dose/infuseHours) / CL
  // during the infusion, then decays at ke. The previous bolus-peak
  // form (dose/Vd decaying from t = 0) is not an extended infusion
  // and understated fT>MIC for the default 3 h infusion. Assumed
  // Vd/CL/MIC/tau/fu are disclosed in the table: the dialog asks
  // only for dose, so these defaults must not stay silent.
  const kePerHr = clLhr / vdL;
  const cssFreeMgL = (fUnbound * (doseMg / infuseHours)) / clLhr;
  const cEndFreeMgL = cssFreeMgL * (1 - Math.exp(-kePerHr * infuseHours));
  const c0UnboundMgL = cEndFreeMgL;
  let tAbove = 0;
  if (cEndFreeMgL > micMgL) {
    const tCrossUp = cssFreeMgL > micMgL
      ? -Math.log(1 - micMgL / cssFreeMgL) / kePerHr
      : infuseHours;
    const tDecay = Math.log(cEndFreeMgL / micMgL) / kePerHr;
    tAbove = Math.max(0, infuseHours - Math.min(tCrossUp, infuseHours))
      + Math.min(tDecay, tauHr - infuseHours);
  }
  const fTAboveMicPct = Math.min(100, Math.max(0, (tAbove / tauHr) * 100));
  const tableData: TableData = {
    columns: ["Meropenem fT > MIC Estimate", "Value"],
    rows: [
      ["k_e / Free End-of-Infusion Peak", `${kePerHr.toPrecision(4)} h⁻¹ / ${c0UnboundMgL.toPrecision(4)} mg/L`],
      [`fT > MIC (${micMgL} mg/L)`, `${fTAboveMicPct.toFixed(1)}%`],
      ["Assumptions", `single dose, ${infuseHours} h infusion q${tauHr}h; Vd ${vdL} L, CL ${clLhr} L/h, fu ${fUnbound}`],
    ],
  };
  return finiteOk({ ok: true, kePerHr, c0UnboundMgL, fTAboveMicPct, tableData });
}

export interface MeroRenalResult {
  recommendedRegimen: string;
  doseMg: number;
  tableData: TableData;
}

export function computeMeroRenalCrcl(input: {
  standardDoseMg: number;
  crclMlMin: number;
}): Result<MeroRenalResult> {
  const { standardDoseMg, crclMlMin } = input ?? {};
  if (!Number.isFinite(standardDoseMg) || standardDoseMg <= 0 || !Number.isFinite(crclMlMin) || crclMlMin < 0) {
    return { ok: false, error: "Require standard dose > 0 mg and CrCl >= 0 mL/min." };
  }
  let doseMg = standardDoseMg;
  let recommendedRegimen = `${standardDoseMg.toFixed(0)} mg q8h`;
  if (crclMlMin < 10) {
    doseMg = standardDoseMg * 0.5;
    recommendedRegimen = `${doseMg.toFixed(0)} mg q24h`;
  } else if (crclMlMin <= 25) {
    doseMg = standardDoseMg * 0.5;
    recommendedRegimen = `${doseMg.toFixed(0)} mg q12h`;
  } else if (crclMlMin <= 50) {
    doseMg = standardDoseMg;
    recommendedRegimen = `${doseMg.toFixed(0)} mg q12h`;
  }
  const tableData: TableData = {
    columns: ["Meropenem Renal Adjustment", "Value"],
    rows: [
      ["CrCl", `${crclMlMin.toPrecision(4)} mL/min`],
      ["Suggested Regimen", recommendedRegimen],
    ],
  };
  return finiteOk({ ok: true, recommendedRegimen, doseMg, tableData });
}

export interface MeroInfusionResult {
  rateMlHr: number;
  concMgMl: number;
  tableData: TableData;
}

export function computeMeroInfusionRate(input: {
  doseMg: number;
  bagVolMl?: number;
  infuseHours?: number;
}): Result<MeroInfusionResult> {
  const doseMg = input?.doseMg;
  const bagVolMl = input?.bagVolMl ?? 100;
  const infuseHours = input?.infuseHours ?? 3;
  if (
    !Number.isFinite(doseMg) || doseMg <= 0 ||
    !Number.isFinite(bagVolMl) || bagVolMl <= 0 ||
    !Number.isFinite(infuseHours) || infuseHours <= 0
  ) {
    return { ok: false, error: "Require dose, bag volume, and infusion duration > 0." };
  }
  const rateMlHr = bagVolMl / infuseHours;
  const concMgMl = doseMg / bagVolMl;
  const tableData: TableData = {
    columns: ["Extended-Infusion Pump Setup", "Value"],
    rows: [
      ["Final Concentration", `${concMgMl.toPrecision(4)} mg/mL`],
      ["Infusion Rate", `${rateMlHr.toFixed(1)} mL/h`],
    ],
  };
  return finiteOk({ ok: true, rateMlHr, concMgMl, tableData });
}
