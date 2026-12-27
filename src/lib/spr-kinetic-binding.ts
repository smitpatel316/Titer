// SPR / BLI Label-Free Kinetic Binding & Rmax Calculator (Roadmap D4-34).
import type { TableData } from "../store/types";

const R_KCAL = 1.98720425864083e-3;

export function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export interface CalcError {
  ok: false;
  error: string;
}

export interface SprAffinitySuccess {
  ok: true;
  kdM: number;
  kdNm: number;
  tHalfMin: number;
  residenceMin: number;
  deltaGKcalMol: number;
  tableData: TableData;
}

export function computeSprAffinity(input: {
  konPerMSec: number;
  koffPerSec: number;
  tempC?: number;
}): SprAffinitySuccess | CalcError {
  const { konPerMSec, koffPerSec, tempC = 25 } = input;
  if (!Number.isFinite(konPerMSec) || konPerMSec <= 0 || !Number.isFinite(koffPerSec) || koffPerSec <= 0) {
    return { ok: false, error: "Association (kon) and dissociation (koff) rates must be positive." };
  }
  if (!Number.isFinite(tempC) || tempC <= -273.15) {
    return { ok: false, error: "Temperature must be above absolute zero (-273.15 °C)." };
  }

  const kdM = koffPerSec / konPerMSec;
  const kdNm = kdM * 1e9;
  const tHalfMin = Math.LN2 / koffPerSec / 60;
  const residenceMin = 1 / koffPerSec / 60;
  const deltaGKcalMol = R_KCAL * (tempC + 273.15) * Math.log(kdM);

  const tableData: TableData = {
    columns: ["Metric", "Value", "Units / Notes"],
    rows: [
      ["Association Rate (kon)", konPerMSec.toExponential(2), "M⁻¹s⁻¹"],
      ["Dissociation Rate (koff)", koffPerSec.toExponential(2), "s⁻¹"],
      ["Equilibrium Affinity (KD)", kdNm.toFixed(3), `nM (${kdM.toExponential(2)} M)`],
      ["Complex Half-Life (t₁/₂)", tHalfMin.toFixed(2), "min (ln 2 / koff)"],
      ["Residence Time (τ)", residenceMin.toFixed(2), "min (1 / koff)"],
      ["Gibbs Energy (ΔG°)", deltaGKcalMol.toFixed(2), `kcal/mol at ${tempC.toFixed(1)} °C`],
    ],
  };

  return {
    ok: true,
    kdM,
    kdNm,
    tHalfMin,
    residenceMin,
    deltaGKcalMol,
    tableData,
  };
}

export interface AssociationSuccess {
  ok: true;
  kdNm: number;
  kobsPerSec: number;
  feqPct: number;
  t95Sec: number;
  tableData: TableData;
}

export function computeAssociationKinetics(input: {
  konPerMSec: number;
  koffPerSec: number;
  concNm: number;
}): AssociationSuccess | CalcError {
  const { konPerMSec, koffPerSec, concNm } = input;
  if (
    !Number.isFinite(konPerMSec) || konPerMSec <= 0 ||
    !Number.isFinite(koffPerSec) || koffPerSec <= 0 ||
    !Number.isFinite(concNm) || concNm <= 0
  ) {
    return { ok: false, error: "kon, koff, and analyte concentration must be positive." };
  }

  const kdNm = (koffPerSec / konPerMSec) * 1e9;
  const kobsPerSec = konPerMSec * (concNm * 1e-9) + koffPerSec;
  const feqPct = (concNm / (concNm + kdNm)) * 100;
  const t95Sec = Math.log(20) / kobsPerSec;

  const tableData: TableData = {
    columns: ["Metric", "Value", "Units / Notes"],
    rows: [
      ["Analyte Concentration", concNm.toFixed(2), "nM"],
      ["Observed Rate (kobs)", kobsPerSec.toFixed(5), "s⁻¹ (kon·[A] + koff)"],
      ["Equilibrium Occupancy", `${feqPct.toFixed(2)}%`, "[A] / ([A] + KD)"],
      ["Time to 95% Equilibrium", t95Sec.toFixed(1), "s (ln 20 / kobs)"],
    ],
  };

  return {
    ok: true,
    kdNm,
    kobsPerSec,
    feqPct,
    t95Sec,
    tableData,
  };
}

export interface SprRmaxSuccess {
  ok: true;
  rmaxRu: number;
  recommendedRlRu: number;
  tableData: TableData;
}

export function computeSprRmax(input: {
  ligandMwDa: number;
  analyteMwDa: number;
  immobilizedRu: number;
  stoichiometry: number;
  activePct: number;
  targetRmaxRu: number;
}): SprRmaxSuccess | CalcError {
  const { ligandMwDa, analyteMwDa, immobilizedRu, stoichiometry, activePct, targetRmaxRu } = input;
  if (
    !Number.isFinite(ligandMwDa) || ligandMwDa <= 0 ||
    !Number.isFinite(analyteMwDa) || analyteMwDa <= 0 ||
    !Number.isFinite(immobilizedRu) || immobilizedRu <= 0 ||
    !Number.isFinite(stoichiometry) || stoichiometry <= 0 ||
    !Number.isFinite(targetRmaxRu) || targetRmaxRu <= 0
  ) {
    return { ok: false, error: "MWs, RU values, and stoichiometry must be positive numbers." };
  }
  if (!Number.isFinite(activePct) || activePct <= 0 || activePct > 100) {
    return { ok: false, error: "Surface activity (%) must be in (0, 100]." };
  }

  const factor = (analyteMwDa / ligandMwDa) * stoichiometry * (activePct / 100);
  const rmaxRu = immobilizedRu * factor;
  const recommendedRlRu = targetRmaxRu / factor;

  const tableData: TableData = {
    columns: ["Metric", "Value", "Units / Notes"],
    rows: [
      ["Predicted Rmax", rmaxRu.toFixed(2), `RU (from RL = ${immobilizedRu.toFixed(1)} RU)`],
      ["Target Rmax", targetRmaxRu.toFixed(2), "RU"],
      ["Recommended Immobilization RL", recommendedRlRu.toFixed(2), "RU"],
      ["MW Ratio × n × Activity", factor.toFixed(4), `${activePct.toFixed(1)}% active`],
    ],
  };

  return {
    ok: true,
    rmaxRu,
    recommendedRlRu,
    tableData,
  };
}
