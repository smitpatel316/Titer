// Electrophysiology Patch-Clamp & Cable-Theory Calculator (Roadmap D4-29).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export interface CalcError {
  ok: false;
  error: string;
}

export interface VoltageClampSuccess {
  ok: true;
  rsEffMOhm: number;
  vDropMv: number;
  vMemTrueMv: number;
  drivingForceMv: number;
  chordConductanceNs: number | null;
  clampErrorWarning: boolean;
  tableData: TableData;
}

export type VoltageClampResult = VoltageClampSuccess | CalcError;

export function computeVoltageClampError(input: {
  vCmdMv: number;
  vLjpMv: number;
  vRevMv: number;
  iClampPa: number;
  rsMOhm: number;
  compPct: number;
}): VoltageClampResult {
  const { vCmdMv, vLjpMv, vRevMv, iClampPa, rsMOhm, compPct } = input;
  if ([vCmdMv, vLjpMv, vRevMv, iClampPa, rsMOhm, compPct].some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All voltage-clamp inputs must be finite numbers." };
  }
  if (rsMOhm < 0) {
    return { ok: false, error: "Series resistance (R_s, MΩ) must be >= 0." };
  }
  if (compPct < 0 || compPct > 95) {
    return { ok: false, error: "R_s compensation (%) must be between 0 and 95." };
  }

  const rsEffMOhm = rsMOhm * (1 - compPct / 100);
  const vDropMv = iClampPa * rsEffMOhm * 1e-3;
  const vMemTrueMv = vCmdMv - vLjpMv - vDropMv;
  const drivingForceMv = vMemTrueMv - vRevMv;
  const chordConductanceNs =
    Math.abs(drivingForceMv) > 1e-9 ? iClampPa / drivingForceMv : null;
  const clampErrorWarning = Math.abs(vDropMv) > 5;

  const tableData: TableData = {
    columns: ["Parameter", "Value", "Units / Notes"],
    rows: [
      ["Effective R_s", rsEffMOhm.toFixed(2), `MΩ (${compPct}% comp)`],
      ["Voltage Drop (I·R_s)", vDropMv.toFixed(2), clampErrorWarning ? "mV (>5 mV warning)" : "mV"],
      ["True V_mem", vMemTrueMv.toFixed(2), "mV (cmd − LJP − drop)"],
      ["Driving Force", drivingForceMv.toFixed(2), `mV (V_rev = ${vRevMv} mV)`],
      ["Chord Conductance", chordConductanceNs !== null ? chordConductanceNs.toFixed(3) : "—", "nS"],
    ],
  };

  return { ok: true, rsEffMOhm, vDropMv, vMemTrueMv, drivingForceMv, chordConductanceNs, clampErrorWarning, tableData };
}

export interface MembraneRCSuccess {
  ok: true;
  tauMembraneMs: number;
  tauClampMs: number;
  cutoffHz: number;
  surfaceAreaUm2: number;
  equivDiameterUm: number;
  tableData: TableData;
}

export type MembraneRCResult = MembraneRCSuccess | CalcError;

export function computeMembraneRC(input: {
  rmMOhm: number;
  cmPf: number;
  rsMOhm: number;
  specificCmUfPerCm2: number;
}): MembraneRCResult {
  const { rmMOhm, cmPf, rsMOhm, specificCmUfPerCm2 } = input;
  if ([rmMOhm, cmPf, rsMOhm, specificCmUfPerCm2].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "All membrane RC inputs must be finite numbers > 0." };
  }

  const tauMembraneMs = rmMOhm * cmPf * 1e-3;
  const tauClampMs = rsMOhm * cmPf * 1e-3;
  const cutoffHz = 1 / (2 * Math.PI * tauClampMs * 1e-3);
  const surfaceAreaUm2 = cmPf / (specificCmUfPerCm2 * 0.01);
  const equivDiameterUm = Math.sqrt(surfaceAreaUm2 / Math.PI);

  const tableData: TableData = {
    columns: ["Parameter", "Value", "Units"],
    rows: [
      ["Membrane τ_m", tauMembraneMs.toFixed(2), "ms"],
      ["Clamp τ_clamp", tauClampMs.toFixed(3), "ms"],
      ["Clamp Cutoff f_c (−3 dB)", cutoffHz.toFixed(1), "Hz"],
      ["Surface Area", surfaceAreaUm2.toFixed(0), "µm²"],
      ["Equivalent Sphere Ø", equivDiameterUm.toFixed(1), "µm"],
    ],
  };

  return { ok: true, tauMembraneMs, tauClampMs, cutoffHz, surfaceAreaUm2, equivDiameterUm, tableData };
}

export interface CableTheorySuccess {
  ok: true;
  lambdaUm: number;
  electrotonicL: number;
  attenuationPct: number;
  rInfMOhm: number;
  tableData: TableData;
}

export type CableTheoryResult = CableTheorySuccess | CalcError;

export function computeCableTheory(input: {
  diameterUm: number;
  rmSpecificOhmCm2: number;
  riSpecificOhmCm: number;
  distanceUm: number;
}): CableTheoryResult {
  const { diameterUm, rmSpecificOhmCm2, riSpecificOhmCm, distanceUm } = input;
  if ([diameterUm, rmSpecificOhmCm2, riSpecificOhmCm].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Diameter, R_m, and R_i must be finite numbers > 0." };
  }
  if (!Number.isFinite(distanceUm) || distanceUm < 0) {
    return { ok: false, error: "Distance (µm) must be >= 0." };
  }

  const dCm = diameterUm * 1e-4;
  const lambdaCm = Math.sqrt((rmSpecificOhmCm2 * dCm) / (4 * riSpecificOhmCm));
  const lambdaUm = lambdaCm * 1e4;
  const electrotonicL = distanceUm / lambdaUm;
  const attenuationPct = Math.exp(-electrotonicL) * 100;
  const rInfMOhm = ((4 * riSpecificOhmCm * lambdaCm) / (Math.PI * dCm * dCm)) / 1e6;

  const tableData: TableData = {
    columns: ["Parameter", "Value", "Units"],
    rows: [
      ["Space Constant (λ)", lambdaUm.toFixed(1), "µm"],
      ["Electrotonic Length (L)", electrotonicL.toFixed(3), "x / λ"],
      ["Voltage Remaining", `${attenuationPct.toFixed(1)}%`, `at ${distanceUm} µm`],
      ["Input Resistance (R_∞)", rInfMOhm.toFixed(1), "MΩ"],
    ],
  };

  return { ok: true, lambdaUm, electrotonicL, attenuationPct, rInfMOhm, tableData };
}
