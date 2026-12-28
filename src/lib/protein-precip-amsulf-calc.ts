// Ammonium Sulfate Protein Precipitation & Dialysis Salt Decay (Roadmap D4-134).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface AmsulfCutResult {
  gramsPerLiter: number;
  totalGrams: number;
  finalVolumeMl: number;
  tableData: TableData;
}

// Green & Hughes empirical saturation formula for solid (NH4)2SO4 (g/L)
function solidAmsulfGramsPerL(s1: number, s2: number, tempC: 0 | 25): number {
  const satGPer100Ml = tempC === 0 ? 70.6 : 76.7;
  const c1 = s1 / 100;
  const c2 = s2 / 100;
  // Standard EnCor/Green-Hughes formula: G = 533 * (S2 - S1) / (100 - 0.3 * S2) (at 20-25C), scaled by saturation ratio
  const base = tempC === 0 ? 515 : 533;
  const coeff = tempC === 0 ? 0.28 : 0.3;
  void satGPer100Ml;
  return (base * (c2 - c1) * 100) / (100 - coeff * s2);
}

export function computeAmsulfCutGrams(input: {
  initialPct: number;
  targetPct: number;
  volumeMl: number;
  tempC?: 0 | 25;
}): Result<AmsulfCutResult> {
  const { initialPct, targetPct, volumeMl } = input ?? {};
  const tempC = input?.tempC ?? 0;
  if ([initialPct, targetPct, volumeMl].some((v) => !Number.isFinite(v)) || initialPct < 0 || targetPct <= initialPct || targetPct > 100 || volumeMl <= 0) {
    return { ok: false, error: "Require 0 <= initial% < target% <= 100 and volumeMl > 0." };
  }
  const gramsPerLiter = solidAmsulfGramsPerL(initialPct, targetPct, tempC);
  const totalGrams = gramsPerLiter * (volumeMl / 1000);
  const finalVolumeMl = volumeMl + totalGrams * 0.54;
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      [`Step (${initialPct}% → ${targetPct}% at ${tempC}°C)`, `${gramsPerLiter.toFixed(1)} g/L`],
      ["Total solid (NH₄)₂SO₄", `${totalGrams.toFixed(2)} g`],
      ["Est. final volume", `${finalVolumeMl.toFixed(1)} mL`],
    ],
  };
  return { ok: true, gramsPerLiter, totalGrams, finalVolumeMl, tableData };
}

export interface TwoStepCutResult {
  step1Grams: number;
  step2Grams: number;
  supernatantVolAfterStep1Ml: number;
  tableData: TableData;
}

export function computeTwoStepCutPlan(input: {
  lowCutPct: number;
  highCutPct: number;
  volumeMl: number;
  tempC?: 0 | 25;
}): Result<TwoStepCutResult> {
  const { lowCutPct, highCutPct, volumeMl } = input ?? {};
  const tempC = input?.tempC ?? 0;
  if ([lowCutPct, highCutPct, volumeMl].some((v) => !Number.isFinite(v)) || lowCutPct <= 0 || highCutPct <= lowCutPct || highCutPct > 100 || volumeMl <= 0) {
    return { ok: false, error: "Require 0 < lowCut% < highCut% <= 100 and volumeMl > 0." };
  }
  const step1Grams = solidAmsulfGramsPerL(0, lowCutPct, tempC) * (volumeMl / 1000);
  const supernatantVolAfterStep1Ml = volumeMl + step1Grams * 0.54;
  const step2Grams = solidAmsulfGramsPerL(lowCutPct, highCutPct, tempC) * (supernatantVolAfterStep1Ml / 1000);
  const tableData: TableData = {
    columns: ["Cut Step", "Mass (NH₄)₂SO₄"],
    rows: [
      [`Step 1: 0% → ${lowCutPct}% (discard pellet)`, `${step1Grams.toFixed(2)} g`],
      [`Est. supernatant volume`, `${supernatantVolAfterStep1Ml.toFixed(1)} mL`],
      [`Step 2: ${lowCutPct}% → ${highCutPct}% (keep pellet)`, `${step2Grams.toFixed(2)} g`],
    ],
  };
  return { ok: true, step1Grams, step2Grams, supernatantVolAfterStep1Ml, tableData };
}

export interface DialysisDecayResult {
  singleChangeFactor: number;
  totalDilutionFactor: number;
  residualSaltMm: number;
  tableData: TableData;
}

export function computeDialysisSaltDecay(input: {
  sampleVolMl: number;
  bufferVolMl: number;
  changes: number;
  initialSaltMm: number;
}): Result<DialysisDecayResult> {
  const { sampleVolMl, bufferVolMl, changes, initialSaltMm } = input ?? {};
  if ([sampleVolMl, bufferVolMl, changes, initialSaltMm].some((v) => !Number.isFinite(v) || v <= 0) || changes < 1) {
    return { ok: false, error: "All dialysis inputs must be positive with changes >= 1." };
  }
  const singleChangeFactor = (sampleVolMl + bufferVolMl) / sampleVolMl;
  const totalDilutionFactor = Math.pow(singleChangeFactor, Math.floor(changes));
  const residualSaltMm = initialSaltMm / totalDilutionFactor;
  const tableData: TableData = {
    columns: ["Dialysis Metric", "Value"],
    rows: [
      ["Per-change dilution", `${singleChangeFactor.toFixed(1)}×`],
      [`Cumulative dilution (${Math.floor(changes)}×)`, `${totalDilutionFactor.toExponential(2)}×`],
      ["Residual salt (mM)", residualSaltMm.toExponential(3)],
    ],
  };
  return { ok: true, singleChangeFactor, totalDilutionFactor, residualSaltMm, tableData };
}
