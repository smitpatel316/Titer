// Pure Henderson-Hasselbalch Buffer & Molarity Recipe Calculator (Roadmap D4-10).
import type { TableData } from "../store/types";

export interface BufferPreset {
  id: string;
  name: string;
  pKa: number;
  acidName: string;
  acidMw: number;
  acidCharge: number;
  baseName: string;
  baseMw: number;
  baseCharge: number;
  defaultPh: number;
  note: string;
}

export const BUFFER_PRESETS: readonly BufferPreset[] = [
  {
    id: "tris",
    name: "Tris-HCl (25 °C)",
    pKa: 8.06,
    acidName: "Tris-HCl",
    acidMw: 157.6,
    acidCharge: 1,
    baseName: "Tris Base",
    baseMw: 121.14,
    baseCharge: 0,
    defaultPh: 7.5,
    note: "Temperature-sensitive (~−0.028 pH/°C). Verify pH at working temperature.",
  },
  {
    id: "hepes",
    name: "HEPES",
    pKa: 7.48,
    acidName: "HEPES (free acid)",
    acidMw: 238.3,
    acidCharge: 0,
    baseName: "HEPES-Na",
    baseMw: 260.29,
    baseCharge: 1,
    defaultPh: 7.4,
    note: "Zwitterionic Good's buffer; ideal for cell culture and enzyme assays.",
  },
  {
    id: "phosphate",
    name: "Sodium Phosphate",
    pKa: 7.2,
    acidName: "NaH₂PO₄·H₂O",
    acidMw: 137.99,
    acidCharge: 1,
    baseName: "Na₂HPO₄ (anhyd.)",
    baseMw: 141.96,
    baseCharge: 2,
    defaultPh: 7.4,
    note: "Low temperature sensitivity; note higher ionic strength from dibasic species.",
  },
  {
    id: "acetate",
    name: "Sodium Acetate",
    pKa: 4.76,
    acidName: "Acetic Acid (glacial)",
    acidMw: 60.05,
    acidCharge: 0,
    baseName: "Na-Acetate·3H₂O",
    baseMw: 136.08,
    baseCharge: 1,
    defaultPh: 5.0,
    note: "Common acidic elution and nucleic acid precipitation buffer.",
  },
  {
    id: "mes",
    name: "MES",
    pKa: 6.15,
    acidName: "MES (free acid)",
    acidMw: 195.24,
    acidCharge: 0,
    baseName: "MES-Na",
    baseMw: 217.22,
    baseCharge: 1,
    defaultPh: 6.2,
    note: "Minimal metal-ion binding for mildly acidic assays.",
  },
  {
    id: "mops",
    name: "MOPS",
    pKa: 7.2,
    acidName: "MOPS (free acid)",
    acidMw: 209.26,
    acidCharge: 0,
    baseName: "MOPS-Na",
    baseMw: 231.25,
    baseCharge: 1,
    defaultPh: 7.2,
    note: "Preferred over phosphate when avoiding phosphate inhibition.",
  },
];

export interface BufferRecipeInput {
  presetId: string;
  targetPh: number;
  volumeMl: number;
  concentrationMm: number;
}

export interface BufferRecipeResult {
  preset: BufferPreset;
  targetPh: number;
  volumeMl: number;
  concentrationMm: number;
  ratioBaseToAcid: number;
  acidMm: number;
  baseMm: number;
  acidMassG: number;
  baseMassG: number;
  ionicStrengthMm: number;
  warnings: string[];
  table: TableData;
}

export function computeBufferRecipe(
  input: BufferRecipeInput,
): BufferRecipeResult | { error: string } {
  const preset = BUFFER_PRESETS.find((p) => p.id === input.presetId);
  if (!preset) {
    return { error: `Unknown buffer preset "${input.presetId}".` };
  }
  if (!Number.isFinite(input.targetPh) || input.targetPh < 0 || input.targetPh > 14) {
    return { error: "Target pH must be between 0 and 14." };
  }
  if (!Number.isFinite(input.volumeMl) || input.volumeMl <= 0) {
    return { error: "Final volume (mL) must be greater than 0." };
  }
  if (!Number.isFinite(input.concentrationMm) || input.concentrationMm <= 0) {
    return { error: "Total buffer concentration (mM) must be greater than 0." };
  }

  const deltaPh = input.targetPh - preset.pKa;
  const ratioBaseToAcid = 10 ** deltaPh;
  const acidMm = input.concentrationMm / (1 + ratioBaseToAcid);
  const baseMm = input.concentrationMm - acidMm;
  const volumeL = input.volumeMl / 1000;
  const acidMassG = (acidMm / 1000) * volumeL * preset.acidMw;
  const baseMassG = (baseMm / 1000) * volumeL * preset.baseMw;

  // Approximate ionic strength (monovalent counter-ions included for 1:1 / 1:2 salts)
  const ionFactor = (z: number) => (z === 0 ? 0 : z === 1 ? 1 : 3);
  const ionicStrengthMm =
    acidMm * ionFactor(preset.acidCharge) + baseMm * ionFactor(preset.baseCharge);

  const warnings: string[] = [];
  if (Math.abs(deltaPh) > 1.0) {
    warnings.push(
      `Target pH (${input.targetPh.toFixed(2)}) is more than 1.0 unit from pKa (${preset.pKa.toFixed(2)}); buffering capacity will be weak.`,
    );
  }
  if (preset.id === "acetate" && acidMm > 0) {
    warnings.push("Glacial acetic acid is liquid (~17.4 M); dispense by volume or adjust with HCl.");
  }

  const table: TableData = {
    columns: ["Component", "Role", "Conc (mM)", "MW (g/mol)", "Mass (g)"],
    rows: [
      [preset.acidName, "Acid (HA)", acidMm.toFixed(2), preset.acidMw.toFixed(2), acidMassG.toFixed(4)],
      [preset.baseName, "Conjugate base (A⁻)", baseMm.toFixed(2), preset.baseMw.toFixed(2), baseMassG.toFixed(4)],
    ],
  };

  return {
    preset,
    targetPh: input.targetPh,
    volumeMl: input.volumeMl,
    concentrationMm: input.concentrationMm,
    ratioBaseToAcid,
    acidMm,
    baseMm,
    acidMassG,
    baseMassG,
    ionicStrengthMm,
    warnings,
    table,
  };
}
