// Oral PK Bateman t_max/C_max, flip-flop detection, AUC/CL/F, and lag profile (Roadmap D4-217).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface BatemanResult {
  tMax: number;
  cMax: number;
  flipFlop: boolean;
  halfLifeAbs: number;
  halfLifeElim: number;
  tableData: TableData;
}

export function computeBatemanTmaxCmax(input: {
  doseMg: number;
  vdL: number;
  kaPerHr: number;
  kePerHr: number;
  fBio?: number;
}): Result<BatemanResult> {
  const doseMg = input?.doseMg;
  const vdL = input?.vdL;
  const kaPerHr = input?.kaPerHr;
  const kePerHr = input?.kePerHr;
  const fBio = input?.fBio ?? 1;
  if ([doseMg, vdL, kaPerHr, kePerHr, fBio].some((v) => !Number.isFinite(v)) ||
      doseMg <= 0 || vdL <= 0 || kaPerHr <= 0 || kePerHr <= 0 || fBio <= 0 || fBio > 1) {
    return { ok: false, error: "Require Dose, Vd, ka, ke > 0 and bioavailability F in (0, 1]." };
  }
  const same = Math.abs(kaPerHr - kePerHr) < 1e-9 * Math.max(kaPerHr, kePerHr);
  // log(ka) - log(ke), not log(ka/ke): the ratio over/underflows to
  // Inf/0 for extreme-but-finite rate pairs, fabricating t_max.
  const tMax = same ? 1 / kePerHr : (Math.log(kaPerHr) - Math.log(kePerHr)) / (kaPerHr - kePerHr);
  const cMax = same
    ? ((fBio * doseMg) / vdL) * Math.exp(-1)
    : ((fBio * doseMg) / vdL) * (kaPerHr / (kaPerHr - kePerHr)) * (Math.exp(-kePerHr * tMax) - Math.exp(-kaPerHr * tMax));
  const flipFlop = kaPerHr < kePerHr;
  const halfLifeAbs = Math.LN2 / kaPerHr;
  const halfLifeElim = Math.LN2 / kePerHr;
  if (![tMax, cMax, halfLifeAbs, halfLifeElim].every(Number.isFinite)) {
    return { ok: false, error: "Bateman t_max/C_max overflowed (inputs too disparate to represent)." };
  }

  const tableData: TableData = {
    columns: ["Bateman Oral PK", "Value"],
    rows: [
      ["t_max", `${tMax.toFixed(3)} hr`],
      ["C_max", `${cMax.toFixed(4)} mg/L`],
      ["Absorption / Elim t₁/₂", `${halfLifeAbs.toFixed(2)} / ${halfLifeElim.toFixed(2)} hr`],
      ["Flip-Flop Check (ka < ke)", flipFlop ? "FLIP-FLOP KINETICS" : "Standard (ka ≥ ke)"],
    ],
  };

  return finiteOk({ ok: true, tMax, cMax, flipFlop, halfLifeAbs, halfLifeElim, tableData });
}

export interface OralAucResult {
  aucMgHrL: number;
  clOverFLHr: number;
  mrtOralHr: number;
  tableData: TableData;
}

export function computeOralAucClearance(input: {
  doseMg: number;
  clOverFLHr: number;
  kaPerHr: number;
  kePerHr: number;
}): Result<OralAucResult> {
  const { doseMg, clOverFLHr, kaPerHr, kePerHr } = input ?? {};
  if ([doseMg, clOverFLHr, kaPerHr, kePerHr].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Require Dose, CL/F, ka, and ke all > 0." };
  }
  const aucMgHrL = doseMg / clOverFLHr;
  const mrtOralHr = 1 / kaPerHr + 1 / kePerHr;
  if (!Number.isFinite(aucMgHrL) || !Number.isFinite(mrtOralHr)) {
    return { ok: false, error: "AUC/MRT overflowed (inputs too disparate to represent)." };
  }

  const tableData: TableData = {
    columns: ["Oral AUC & Apparent CL/F", "Value"],
    rows: [
      ["AUC₀₋∞", `${aucMgHrL.toFixed(3)} mg·hr/L`],
      ["Apparent Clearance CL/F", `${clOverFLHr.toFixed(3)} L/hr`],
      ["Oral MRT (1/ka + 1/ke)", `${mrtOralHr.toFixed(3)} hr`],
    ],
  };

  return finiteOk({ ok: true, aucMgHrL, clOverFLHr, mrtOralHr, tableData });
}

export interface AbsorptionLagResult {
  tEvalHr: number;
  tLagHr: number;
  concMgL: number;
  postLagHr: number;
  tableData: TableData;
}

export function computeAbsorptionLagProfile(input: {
  doseMg: number;
  vdL: number;
  kaPerHr: number;
  kePerHr: number;
  tLagHr?: number;
  tEvalHr: number;
  fBio?: number;
}): Result<AbsorptionLagResult> {
  const doseMg = input?.doseMg;
  const vdL = input?.vdL;
  const kaPerHr = input?.kaPerHr;
  const kePerHr = input?.kePerHr;
  const tLagHr = input?.tLagHr ?? 0.5;
  const tEvalHr = input?.tEvalHr;
  const fBio = input?.fBio ?? 1;
  if ([doseMg, vdL, kaPerHr, kePerHr, tLagHr, tEvalHr, fBio].some((v) => !Number.isFinite(v)) ||
      doseMg <= 0 || vdL <= 0 || kaPerHr <= 0 || kePerHr <= 0 || tLagHr < 0 || tEvalHr < 0 || fBio <= 0 || fBio > 1) {
    return { ok: false, error: "Require Dose, Vd, ka, ke > 0, t_lag/t >= 0, and F in (0, 1]." };
  }
  const postLagHr = Math.max(0, tEvalHr - tLagHr);
  let concMgL = 0;
  if (postLagHr > 0) {
    const same = Math.abs(kaPerHr - kePerHr) < 1e-9 * Math.max(kaPerHr, kePerHr);
    concMgL = same
      ? ((fBio * doseMg * kaPerHr) / vdL) * postLagHr * Math.exp(-kePerHr * postLagHr)
      : ((fBio * doseMg) / vdL) * (kaPerHr / (kaPerHr - kePerHr)) *
        (Math.exp(-kePerHr * postLagHr) - Math.exp(-kaPerHr * postLagHr));
  }
  if (!Number.isFinite(concMgL)) {
    return { ok: false, error: "Predicted concentration overflowed (inputs too disparate to represent)." };
  }

  const tableData: TableData = {
    columns: ["Absorption-Lag Profile", "Value"],
    rows: [
      ["Evaluation Time t", `${tEvalHr.toFixed(2)} hr (t_lag = ${tLagHr.toFixed(2)} hr)`],
      ["Effective Post-Lag Time", `${postLagHr.toFixed(2)} hr`],
      ["Predicted C(t)", `${concMgL.toFixed(4)} mg/L`],
    ],
  };

  return finiteOk({ ok: true, tEvalHr, tLagHr, concMgL, postLagHr, tableData });
}
