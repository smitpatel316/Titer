// Cell Culture Osmolarity, 2x Cryo Freezing Media & Incubator Gas (Roadmap D4-23).
import type { TableData } from "../store/types";

export interface SoluteComponent {
  name: string;
  molarityM: number;
  dissociationI: number;
}

export interface SolutionOsmolarityResult {
  totalMosmPerL: number;
  /**
   * Total-osmolarity band only. This is NOT effective tonicity: permeant
   * solutes (urea, glucose) contribute to osmolarity but not tonicity, and
   * ideal van 't Hoff factors ignore osmotic coefficients.
   */
  tonicity:
    | "Hypo-osmolar band (< 270 mOsm/L)"
    | "Iso-osmolar band (270–320 mOsm/L)"
    | "Hyper-osmolar band (> 320 mOsm/L)";
  solutes: { name: string; molarityMm: number; dissociationI: number; mosmPerL: number }[];
  table: TableData;
}

export function computeSolutionOsmolarity(
  solutes: readonly SoluteComponent[],
): SolutionOsmolarityResult | { error: string } {
  if (!Array.isArray(solutes) || solutes.length === 0) {
    return { error: "Provide at least one solute component." };
  }

  let totalMosmPerL = 0;
  const rows: SolutionOsmolarityResult["solutes"] = [];

  for (let i = 0; i < solutes.length; i++) {
    const s = solutes[i]!;
    if (!Number.isFinite(s.molarityM) || s.molarityM < 0) {
      return { error: `Solute "${s.name || i + 1}" molarity must be non-negative.` };
    }
    if (!Number.isFinite(s.dissociationI) || s.dissociationI <= 0) {
      return { error: `Solute "${s.name || i + 1}" van 't Hoff factor (i) must be positive.` };
    }
    const mosmPerL = s.molarityM * s.dissociationI * 1000;
    totalMosmPerL += mosmPerL;
    rows.push({
      name: (typeof s.name === "string" ? s.name.trim() : "") || `Solute ${i + 1}`,
      molarityMm: s.molarityM * 1000,
      dissociationI: s.dissociationI,
      mosmPerL,
    });
  }

  let tonicity: SolutionOsmolarityResult["tonicity"];
  if (totalMosmPerL < 270) tonicity = "Hypo-osmolar band (< 270 mOsm/L)";
  else if (totalMosmPerL <= 320) tonicity = "Iso-osmolar band (270–320 mOsm/L)";
  else tonicity = "Hyper-osmolar band (> 320 mOsm/L)";

  const table: TableData = {
    columns: ["Solute", "Molarity (mM)", "i", "mOsm/L"],
    rows: [
      ...rows.map((r) => [r.name, r.molarityMm.toFixed(1), r.dissociationI.toFixed(1), r.mosmPerL.toFixed(1)]),
      ["Total", "—", "—", totalMosmPerL.toFixed(1)],
    ],
  };

  return { totalMosmPerL, tonicity, solutes: rows, table };
}

export interface CryoMediaMixInput {
  vialCount: number;
  volumePerVialMl: number;
  overagePct?: number;
  finalDmsoPct: number;
  finalSerumPct: number;
  prepareAs2x?: boolean;
}

export interface CryoMediaMixResult {
  prepareAs2x: boolean;
  totalFinalVolumeMl: number;
  totalMixMl: number;
  dmsoMl: number;
  serumMl: number;
  baseMediaMl: number;
  table: TableData;
}

export function computeCryoMediaMix(
  input: CryoMediaMixInput,
): CryoMediaMixResult | { error: string } {
  const overagePct = input.overagePct ?? 10;
  const prepareAs2x = input.prepareAs2x ?? true;

  if (!Number.isInteger(input.vialCount) || input.vialCount <= 0) {
    return { error: "Vial count must be a positive whole number." };
  }
  if (!Number.isFinite(input.volumePerVialMl) || input.volumePerVialMl <= 0) {
    return { error: "Volume per vial must be positive." };
  }
  if (!Number.isFinite(overagePct) || overagePct < 0) {
    return { error: "Overage % cannot be negative." };
  }
  if (!Number.isFinite(input.finalDmsoPct) || input.finalDmsoPct < 1 || input.finalDmsoPct > 20) {
    return { error: "Final DMSO % should be between 1% and 20%." };
  }
  if (!Number.isFinite(input.finalSerumPct) || input.finalSerumPct < 0 || input.finalSerumPct > 90) {
    return { error: "Final serum % must be between 0% and 90%." };
  }
  if (input.finalDmsoPct + input.finalSerumPct > 100) {
    return { error: "Final DMSO % + serum % cannot exceed 100%." };
  }

  const mult = prepareAs2x ? 2 : 1;
  const mixDmsoPct = input.finalDmsoPct * mult;
  const mixSerumPct = input.finalSerumPct * mult;
  if (mixDmsoPct + mixSerumPct > 100) {
    return {
      error: `2× freezing mix would require ${mixDmsoPct + mixSerumPct}% solutes (> 100%); switch to 1× mode.`,
    };
  }
  const mixBasePct = 100 - mixDmsoPct - mixSerumPct;

  const totalFinalVolumeMl = input.vialCount * input.volumePerVialMl * (1 + overagePct / 100);
  const totalMixMl = prepareAs2x ? totalFinalVolumeMl / 2 : totalFinalVolumeMl;
  const dmsoMl = totalMixMl * (mixDmsoPct / 100);
  const serumMl = totalMixMl * (mixSerumPct / 100);
  const baseMediaMl = totalMixMl * (mixBasePct / 100);

  const table: TableData = {
    columns: ["Component", "Volume (mL)", "Mix %"],
    rows: [
      ["DMSO", dmsoMl.toFixed(2), `${mixDmsoPct.toFixed(1)}%`],
      ["Serum (FBS)", serumMl.toFixed(2), `${mixSerumPct.toFixed(1)}%`],
      ["Base Media", baseMediaMl.toFixed(2), `${mixBasePct.toFixed(1)}%`],
      [`Total (${prepareAs2x ? "2×" : "1×"} mix)`, totalMixMl.toFixed(2), "100.0%"],
    ],
  };

  return { prepareAs2x, totalFinalVolumeMl, totalMixMl, dmsoMl, serumMl, baseMediaMl, table };
}

export interface IncubatorGasInput {
  atmPressureMmHg?: number;
  tempC?: number;
  co2Pct: number;
  o2Pct: number;
}

export interface IncubatorGasResult {
  pH2OMmHg: number;
  dryPressureMmHg: number;
  pCo2MmHg: number;
  pO2MmHg: number;
  pN2MmHg: number;
  dissolvedO2MicroMolar: number;
  table: TableData;
}

export function computeIncubatorGas(
  input: IncubatorGasInput,
): IncubatorGasResult | { error: string } {
  const atm = input.atmPressureMmHg ?? 760;
  const tempC = input.tempC ?? 37;

  if (!Number.isFinite(atm) || atm <= 100) {
    return { error: "Atmospheric pressure must exceed 100 mmHg." };
  }
  if (!Number.isFinite(tempC) || tempC < 15 || tempC > 45) {
    return { error: "Incubator temperature must be between 15°C and 45°C." };
  }
  if (!Number.isFinite(input.co2Pct) || input.co2Pct < 0 || !Number.isFinite(input.o2Pct) || input.o2Pct < 0) {
    return { error: "Gas percentages cannot be negative." };
  }
  if (input.co2Pct + input.o2Pct > 100) {
    return { error: "CO2 % + O2 % cannot exceed 100%." };
  }

  // Antoine equation for water vapor pressure (mmHg)
  const pH2OMmHg = Math.pow(10, 8.07131 - 1730.63 / (233.426 + tempC));
  const dryPressureMmHg = Math.max(0, atm - pH2OMmHg);
  const pCo2MmHg = dryPressureMmHg * (input.co2Pct / 100);
  const pO2MmHg = dryPressureMmHg * (input.o2Pct / 100);
  const pN2MmHg = dryPressureMmHg * ((100 - input.co2Pct - input.o2Pct) / 100);
  // Henry solubility of O2: 1.39 µM/mmHg at 37°C, ~1.5%/°C temperature
  // dependence (solubility rises as temperature falls).
  const o2Solubility = 1.39 * Math.exp(0.015 * (37 - tempC));
  const dissolvedO2MicroMolar = pO2MmHg * o2Solubility;

  const table: TableData = {
    columns: ["Parameter", "Value", "Units"],
    rows: [
      ["Water Vapor (pH2O)", pH2OMmHg.toFixed(2), "mmHg"],
      ["Dry Gas Pressure", dryPressureMmHg.toFixed(2), "mmHg"],
      ["pCO2", pCo2MmHg.toFixed(2), "mmHg"],
      ["pO2", pO2MmHg.toFixed(2), "mmHg"],
      ["pN2", pN2MmHg.toFixed(2), "mmHg"],
      [`Dissolved O2 (${tempC}°C)`, dissolvedO2MicroMolar.toFixed(1), "µM"],
    ],
  };

  return { pH2OMmHg, dryPressureMmHg, pCo2MmHg, pO2MmHg, pN2MmHg, dissolvedO2MicroMolar, table };
}
