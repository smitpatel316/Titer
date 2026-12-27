// Enzyme Assay Prep, Specific Activity, Saturation & Stock Dilution (Roadmap D4-25).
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

export interface EnzymeActivityInput {
  deltaAbsPerMin: number;
  extinctionM: number;
  pathLengthCm: number;
  assayVolumeMl: number;
  enzymeVolumeMl: number;
  proteinMgPerMl: number;
  mwKda: number;
}

export interface EnzymeActivitySuccess {
  ok: true;
  unitsPerMl: number;
  specificActivityUPerMg: number;
  kcatPerSec: number;
  mkatPerKg: number;
  tableData: TableData;
}

export type EnzymeActivityResult = EnzymeActivitySuccess | CalcError;

export function computeEnzymeActivity(input: EnzymeActivityInput): EnzymeActivityResult {
  const {
    deltaAbsPerMin,
    extinctionM,
    pathLengthCm,
    assayVolumeMl,
    enzymeVolumeMl,
    proteinMgPerMl,
    mwKda,
  } = input;

  const fields: [string, number][] = [
    ["ΔA/min", deltaAbsPerMin],
    ["Extinction coefficient (ε)", extinctionM],
    ["Path length (cm)", pathLengthCm],
    ["Assay volume (mL)", assayVolumeMl],
    ["Enzyme volume (mL)", enzymeVolumeMl],
    ["Protein concentration (mg/mL)", proteinMgPerMl],
    ["Molecular weight (kDa)", mwKda],
  ];
  for (const [label, value] of fields) {
    if (!Number.isFinite(value) || value <= 0) {
      return { ok: false, error: `${label} must be a finite number > 0.` };
    }
  }

  // U = µmol product/min; ε is M⁻¹cm⁻¹ so factor 1000 converts mmol -> µmol per mL.
  const unitsPerMl =
    (deltaAbsPerMin * assayVolumeMl * 1000) / (extinctionM * pathLengthCm * enzymeVolumeMl);
  const specificActivityUPerMg = unitsPerMl / proteinMgPerMl;
  // Exact kcat (s⁻¹): (U/mg) * MW(kDa) / 60
  const kcatPerSec = (specificActivityUPerMg * mwKda) / 60;
  // 1 U/mg = 1000/60 mkat/kg = 16.6667 mkat/kg
  const mkatPerKg = (specificActivityUPerMg * 1000) / 60;

  const tableData: TableData = {
    columns: ["Metric", "Value", "Units"],
    rows: [
      ["Volumetric Activity", unitsPerMl.toFixed(4), "U/mL"],
      ["Specific Activity", specificActivityUPerMg.toFixed(4), "U/mg"],
      ["Turnover Number (kcat)", kcatPerSec.toFixed(4), "s⁻¹"],
      ["SI Specific Activity", mkatPerKg.toFixed(2), "mkat/kg"],
      ["Extinction Coefficient (ε)", extinctionM.toFixed(0), "M⁻¹cm⁻¹"],
      ["Molecular Weight", mwKda.toFixed(2), "kDa"],
    ],
  };

  return { ok: true, unitsPerMl, specificActivityUPerMg, kcatPerSec, mkatPerKg, tableData };
}

export interface SaturationPlanInput {
  kmMicroMolar: number;
  kcatPerSec: number;
  targetFracVmax: number;
}

export interface SaturationPlanSuccess {
  ok: true;
  foldKm: number;
  requiredSubstrateMicroMolar: number;
  catalyticEfficiencyPerMPerSec: number;
  nearDiffusionLimit: boolean;
  tableData: TableData;
}

export type SaturationPlanResult = SaturationPlanSuccess | CalcError;

export function computeSaturationPlan(input: SaturationPlanInput): SaturationPlanResult {
  const { kmMicroMolar, kcatPerSec, targetFracVmax } = input;
  if (!Number.isFinite(kmMicroMolar) || kmMicroMolar <= 0) {
    return { ok: false, error: "Km (µM) must be a finite number > 0." };
  }
  if (!Number.isFinite(kcatPerSec) || kcatPerSec <= 0) {
    return { ok: false, error: "kcat (s⁻¹) must be a finite number > 0." };
  }
  if (!Number.isFinite(targetFracVmax) || targetFracVmax <= 0 || targetFracVmax >= 1) {
    return { ok: false, error: "Target fraction of Vmax must be strictly between 0 and 1." };
  }

  const foldKm = targetFracVmax / (1 - targetFracVmax);
  const requiredSubstrateMicroMolar = kmMicroMolar * foldKm;
  const catalyticEfficiencyPerMPerSec = kcatPerSec / (kmMicroMolar * 1e-6);
  const nearDiffusionLimit = catalyticEfficiencyPerMPerSec >= 1e8;

  const tableData: TableData = {
    columns: ["Metric", "Value", "Units / Note"],
    rows: [
      ["Target Saturation", `${(targetFracVmax * 100).toFixed(1)}%`, "of Vmax"],
      ["Required [S]", requiredSubstrateMicroMolar.toFixed(2), "µM"],
      ["[S] / Km Ratio", `${foldKm.toFixed(2)}×`, "fold over Km"],
      ["Catalytic Efficiency (kcat/Km)", catalyticEfficiencyPerMPerSec.toExponential(2), "M⁻¹s⁻¹"],
      ["Diffusion Limit Check", nearDiffusionLimit ? "Near limit" : "Below limit", "Threshold: 1e8 M⁻¹s⁻¹"],
    ],
  };

  return {
    ok: true,
    foldKm,
    requiredSubstrateMicroMolar,
    catalyticEfficiencyPerMPerSec,
    nearDiffusionLimit,
    tableData,
  };
}

export interface EnzymeDilutionInput {
  stockConc: number;
  targetConc: number;
  finalVolumeUl: number;
  unit: string;
}

export interface EnzymeDilutionSuccess {
  ok: true;
  dilutionFactor: number;
  stockVolumeUl: number;
  bufferVolumeUl: number;
  lowPipetteVolumeWarning: boolean;
  unit: string;
  tableData: TableData;
}

export type EnzymeDilutionResult = EnzymeDilutionSuccess | CalcError;

export function computeEnzymeDilution(input: EnzymeDilutionInput): EnzymeDilutionResult {
  const { stockConc, targetConc, finalVolumeUl, unit } = input;
  if (!Number.isFinite(stockConc) || stockConc <= 0) {
    return { ok: false, error: "Stock concentration must be a finite number > 0." };
  }
  if (!Number.isFinite(targetConc) || targetConc <= 0) {
    return { ok: false, error: "Target concentration must be a finite number > 0." };
  }
  if (!Number.isFinite(finalVolumeUl) || finalVolumeUl <= 0) {
    return { ok: false, error: "Final volume (µL) must be a finite number > 0." };
  }
  if (targetConc > stockConc) {
    return { ok: false, error: "Target concentration cannot exceed stock concentration." };
  }

  const cleanUnit = unit.trim() || "nM";
  const dilutionFactor = stockConc / targetConc;
  const stockVolumeUl = finalVolumeUl / dilutionFactor;
  const bufferVolumeUl = finalVolumeUl - stockVolumeUl;
  const lowPipetteVolumeWarning = stockVolumeUl < 1;

  const tableData: TableData = {
    columns: ["Component", "Amount", "Notes"],
    rows: [
      ["Enzyme Stock", `${stockVolumeUl.toFixed(2)} µL`, `${stockConc} ${cleanUnit}`],
      ["Assay Buffer", `${bufferVolumeUl.toFixed(2)} µL`, "Bring to final volume"],
      ["Final Reaction", `${finalVolumeUl.toFixed(2)} µL`, `${targetConc} ${cleanUnit}`],
      ["Dilution Factor", `${dilutionFactor.toFixed(2)}×`, lowPipetteVolumeWarning ? "Low volume (<1 µL): pre-dilute" : "Direct pipetting OK"],
    ],
  };

  return {
    ok: true,
    dilutionFactor,
    stockVolumeUl,
    bufferVolumeUl,
    lowPipetteVolumeWarning,
    unit: cleanUnit,
    tableData,
  };
}
