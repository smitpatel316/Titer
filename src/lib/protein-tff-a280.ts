// TFF Diafiltration, Ultrafiltration & Protein A280 (Pace) Calculator (Roadmap D4-33).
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

export interface DiafiltrationSuccess {
  ok: true;
  retentionPct: number;
  clearancePct: number;
  bufferVolMl: number;
  requiredDiavolumes: number | null;
  tableData: TableData;
}

export function computeDiafiltration(input: {
  v0Ml: number;
  diavolumes: number;
  sievingCoeff: number;
  targetClearancePct: number;
}): DiafiltrationSuccess | CalcError {
  const { v0Ml, diavolumes, sievingCoeff, targetClearancePct } = input;
  if (!Number.isFinite(v0Ml) || v0Ml <= 0) {
    return { ok: false, error: "Initial retentate volume must be positive." };
  }
  if (!Number.isFinite(diavolumes) || diavolumes < 0) {
    return { ok: false, error: "Diavolumes (N) must be non-negative." };
  }
  if (!Number.isFinite(sievingCoeff) || sievingCoeff < 0 || sievingCoeff > 1) {
    return { ok: false, error: "Sieving coefficient (S) must be between 0 and 1." };
  }
  if (!Number.isFinite(targetClearancePct) || targetClearancePct <= 0 || targetClearancePct >= 100) {
    return { ok: false, error: "Target clearance (%) must be strictly between 0 and 100." };
  }

  // Constant-volume diafiltration: C/C0 = exp(-N*S); S=1 (freely permeable) clears fastest, S=0 (fully rejected) never clears.
  const retention = Math.exp(-diavolumes * sievingCoeff);
  const retentionPct = retention * 100;
  const clearancePct = (1 - retention) * 100;
  const bufferVolMl = v0Ml * diavolumes;
  const requiredDiavolumes =
    sievingCoeff > 0 ? -Math.log(1 - targetClearancePct / 100) / sievingCoeff : null;

  const tableData: TableData = {
    columns: ["Metric", "Value", "Units / Notes"],
    rows: [
      ["Initial Retentate Volume", v0Ml.toFixed(1), "mL"],
      ["Diavolumes (N)", diavolumes.toFixed(2), `Buffer = ${bufferVolMl.toFixed(1)} mL`],
      ["Solute Sieving (S)", sievingCoeff.toFixed(3), "0 = full rejection, 1 = permeable"],
      ["Solute Retention", `${retentionPct.toFixed(2)}%`, "exp(−N·S)"],
      ["Solute Clearance", `${clearancePct.toFixed(2)}%`, "1 − retention"],
      [`N for ${targetClearancePct.toFixed(1)}% Clearance`, requiredDiavolumes !== null ? requiredDiavolumes.toFixed(2) : "∞", "Diavolumes"],
    ],
  };

  return {
    ok: true,
    retentionPct,
    clearancePct,
    bufferVolMl,
    requiredDiavolumes,
    tableData,
  };
}

export interface UltrafiltrationSuccess {
  ok: true;
  vcf: number;
  yieldPct: number;
  finalConcMgMl: number;
  permeateVolMl: number;
  tableData: TableData;
}

export function computeUltrafiltration(input: {
  v0Ml: number;
  vfMl: number;
  c0MgMl: number;
  sievingCoeff: number;
}): UltrafiltrationSuccess | CalcError {
  const { v0Ml, vfMl, c0MgMl, sievingCoeff } = input;
  if (!Number.isFinite(v0Ml) || v0Ml <= 0 || !Number.isFinite(vfMl) || vfMl <= 0 || vfMl > v0Ml) {
    return { ok: false, error: "Volumes must be positive with Vf <= V0." };
  }
  if (!Number.isFinite(c0MgMl) || c0MgMl <= 0) {
    return { ok: false, error: "Initial concentration must be positive." };
  }
  if (!Number.isFinite(sievingCoeff) || sievingCoeff < 0 || sievingCoeff > 1) {
    return { ok: false, error: "Sieving coefficient (S) must be between 0 and 1." };
  }

  const vcf = v0Ml / vfMl;
  const yieldFrac = Math.pow(vcf, -sievingCoeff);
  const yieldPct = yieldFrac * 100;
  const finalConcMgMl = c0MgMl * Math.pow(vcf, 1 - sievingCoeff);
  const permeateVolMl = v0Ml - vfMl;

  const tableData: TableData = {
    columns: ["Metric", "Value", "Units / Notes"],
    rows: [
      ["Volume Concentration Factor", `${vcf.toFixed(2)}×`, `${v0Ml.toFixed(1)} → ${vfMl.toFixed(1)} mL`],
      ["Permeate Removed", permeateVolMl.toFixed(1), "mL"],
      ["Product Yield", `${yieldPct.toFixed(2)}%`, `VCF^(−S), S = ${sievingCoeff.toFixed(3)}`],
      ["Final Concentration", finalConcMgMl.toFixed(2), `mg/mL (C₀ = ${c0MgMl.toFixed(2)})`],
    ],
  };

  return {
    ok: true,
    vcf,
    yieldPct,
    finalConcMgMl,
    permeateVolMl,
    tableData,
  };
}

export interface ProteinA280Success {
  ok: true;
  epsilonM: number;
  e01Pct: number;
  concMolar: number;
  concUm: number;
  concMgMl: number;
  tableData: TableData;
}

export function computeProteinA280(input: {
  nTrp: number;
  nTyr: number;
  nCystine: number;
  mwDa: number;
  a280: number;
  pathlengthCm: number;
}): ProteinA280Success | CalcError {
  const { nTrp, nTyr, nCystine, mwDa, a280, pathlengthCm } = input;
  if (
    !Number.isInteger(nTrp) || nTrp < 0 ||
    !Number.isInteger(nTyr) || nTyr < 0 ||
    !Number.isInteger(nCystine) || nCystine < 0
  ) {
    return { ok: false, error: "Trp, Tyr, and cystine (S–S) counts must be non-negative integers." };
  }
  if (!Number.isFinite(mwDa) || mwDa <= 0 || !Number.isFinite(pathlengthCm) || pathlengthCm <= 0) {
    return { ok: false, error: "Molecular weight and pathlength must be positive." };
  }
  if (!Number.isFinite(a280) || a280 < 0) {
    return { ok: false, error: "A280 absorbance must be non-negative." };
  }

  const epsilonM = 5500 * nTrp + 1490 * nTyr + 125 * nCystine;
  if (epsilonM <= 0) {
    return { ok: false, error: "Protein has zero molar extinction coefficient at 280 nm (no Trp/Tyr/S–S)." };
  }

  const concMolar = a280 / (epsilonM * pathlengthCm);
  const concUm = concMolar * 1e6;
  const concMgMl = concMolar * mwDa;
  const e01Pct = epsilonM / mwDa;

  const tableData: TableData = {
    columns: ["Metric", "Value", "Units / Notes"],
    rows: [
      ["Molar Extinction (ε₂₈₀)", `${epsilonM}`, "M⁻¹cm⁻¹ (Pace et al. 1995)"],
      ["A280 (0.1%, 1 mg/mL)", e01Pct.toFixed(3), "L/(g·cm)"],
      ["Molar Concentration", concUm.toFixed(2), "µM"],
      ["Mass Concentration", concMgMl.toFixed(3), `mg/mL (MW = ${mwDa.toFixed(0)} Da)`],
    ],
  };

  return {
    ok: true,
    epsilonM,
    e01Pct,
    concMolar,
    concUm,
    concMgMl,
    tableData,
  };
}
