// Electroporation Field Strength, RC Time Constant, Heating & Cuvette Scaling (Roadmap D4-90).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type ElectroporationFieldResult =
  | {
      ok: true;
      fieldVCm: number;
      fieldKvCm: number;
      tauMs: number;
      energyJ: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeElectroporationField(input: {
  voltageV: number;
  gapMm: number;
  capacitanceUf: number;
  resistanceOhm: number;
}): ElectroporationFieldResult {
  const { voltageV, gapMm, capacitanceUf, resistanceOhm } = input;
  if (![voltageV, gapMm, capacitanceUf, resistanceOhm].every(Number.isFinite)) {
    return { ok: false, error: "All electroporation parameters must be finite numbers." };
  }
  if (voltageV <= 0 || gapMm <= 0 || capacitanceUf <= 0 || resistanceOhm <= 0) {
    return { ok: false, error: "Voltage, gap, capacitance, and resistance must all be > 0." };
  }
  const gapCm = gapMm / 10;
  const fieldVCm = voltageV / gapCm;
  const fieldKvCm = fieldVCm / 1000;
  const tauMs = resistanceOhm * capacitanceUf * 1e-3;
  const energyJ = 0.5 * (capacitanceUf * 1e-6) * voltageV * voltageV;

  return {
    ok: true,
    fieldVCm,
    fieldKvCm,
    tauMs,
    energyJ,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Field Strength (E)", fieldKvCm.toFixed(2), "kV/cm"],
        ["Field Strength (E)", fieldVCm.toFixed(0), "V/cm"],
        ["RC Time Constant (τ)", tauMs.toFixed(2), "ms"],
        ["Pulse Energy", energyJ.toFixed(3), "J"],
      ],
    },
  };
}

export type ElectroporationHeatingResult =
  | {
      ok: true;
      deltaTC: number;
      energyDensityJMl: number;
      verdict: "Safe" | "Moderate" | "Thermal Risk";
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeElectroporationHeating(input: {
  energyJ: number;
  volumeUl: number;
  specificHeatJG_C?: number;
  densityGMl?: number;
}): ElectroporationHeatingResult {
  const { energyJ, volumeUl, specificHeatJG_C = 4.184, densityGMl = 1.0 } = input;
  if (![energyJ, volumeUl, specificHeatJG_C, densityGMl].every(Number.isFinite)) {
    return { ok: false, error: "All heating inputs must be finite numbers." };
  }
  if (energyJ < 0 || volumeUl <= 0 || specificHeatJG_C <= 0 || densityGMl <= 0) {
    return { ok: false, error: "Energy must be >= 0; volume, specific heat, and density must be > 0." };
  }
  const volumeMl = volumeUl / 1000;
  const massG = volumeMl * densityGMl;
  const deltaTC = energyJ / (massG * specificHeatJG_C);
  const energyDensityJMl = energyJ / volumeMl;
  const verdict = deltaTC < 5 ? "Safe" : deltaTC <= 15 ? "Moderate" : "Thermal Risk";

  return {
    ok: true,
    deltaTC,
    energyDensityJMl,
    verdict,
    tableData: {
      columns: ["Metric", "Value", "Units / QC"],
      rows: [
        ["Energy Density", energyDensityJMl.toFixed(2), "J/mL"],
        ["Adiabatic ΔT", deltaTC.toFixed(2), "°C"],
        ["Thermal QC", verdict, verdict === "Safe" ? "< 5 °C rise" : verdict === "Moderate" ? "5–15 °C rise" : "> 15 °C risk"],
      ],
    },
  };
}

export type CuvetteScalingResult =
  | {
      ok: true;
      fieldKvCm: number;
      targetVoltageV: number;
      voltageRatio: number;
      scaledVolumeUl: number | null;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeCuvetteScaling(input: {
  sourceVoltageV: number;
  sourceGapMm: number;
  targetGapMm: number;
  sourceVolumeUl?: number;
}): CuvetteScalingResult {
  const { sourceVoltageV, sourceGapMm, targetGapMm, sourceVolumeUl } = input;
  if (![sourceVoltageV, sourceGapMm, targetGapMm].every(Number.isFinite)) {
    return { ok: false, error: "Voltage and cuvette gaps must be finite numbers." };
  }
  if (sourceVoltageV <= 0 || sourceGapMm <= 0 || targetGapMm <= 0) {
    return { ok: false, error: "Voltage and cuvette gaps must be > 0." };
  }
  if (sourceVolumeUl !== undefined && (!Number.isFinite(sourceVolumeUl) || sourceVolumeUl <= 0)) {
    return { ok: false, error: "Source volume must be finite and > 0." };
  }

  const voltageRatio = targetGapMm / sourceGapMm;
  const targetVoltageV = sourceVoltageV * voltageRatio;
  const fieldKvCm = sourceVoltageV / (sourceGapMm / 10) / 1000;
  const scaledVolumeUl = sourceVolumeUl !== undefined ? sourceVolumeUl * voltageRatio : null;

  return {
    ok: true,
    fieldKvCm,
    targetVoltageV,
    voltageRatio,
    scaledVolumeUl,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Target Field (preserved)", fieldKvCm.toFixed(2), "kV/cm"],
        ["Target Voltage", targetVoltageV.toFixed(0), "V"],
        ["Gap Ratio (target / source)", voltageRatio.toFixed(2), "×"],
        ...(scaledVolumeUl !== null
          ? [["Linearly Scaled Volume", scaledVolumeUl.toFixed(1), "µL"]]
          : []),
      ],
    },
  };
}
