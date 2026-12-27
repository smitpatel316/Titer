// Preclinical-to-Human Allometric Scaling: FDA HED/MRSD, Power-Law & MABEL (Roadmap D4-35).
import type { TableData } from "../store/types";

export const FDA_KM_MAP = {
  mouse: 3,
  hamster: 5,
  rat: 6,
  "guinea-pig": 8,
  rabbit: 12,
  monkey: 12,
  dog: 20,
  minipig: 35,
} as const;

export type PreclinicalSpecies = keyof typeof FDA_KM_MAP;
export const HUMAN_KM = 37;

export function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export interface CalcError {
  ok: false;
  error: string;
}

export interface FdaHedSuccess {
  ok: true;
  species: PreclinicalSpecies;
  speciesKm: number;
  hedMgKg: number;
  mrsdMgKg: number;
  mrsdTotalMg: number;
  tableData: TableData;
}

export function computeFdaHedMrsd(input: {
  species: PreclinicalSpecies;
  noaelMgKg: number;
  safetyFactor?: number;
  humanWeightKg?: number;
}): FdaHedSuccess | CalcError {
  const { species, noaelMgKg, safetyFactor = 10, humanWeightKg = 60 } = input;
  const speciesKm = FDA_KM_MAP[species];
  if (!speciesKm) {
    return { ok: false, error: `Unknown preclinical species: ${String(species)}.` };
  }
  if (!Number.isFinite(noaelMgKg) || noaelMgKg <= 0) {
    return { ok: false, error: "NOAEL must be a positive number (mg/kg)." };
  }
  if (!Number.isFinite(safetyFactor) || safetyFactor < 1) {
    return { ok: false, error: "Safety factor must be >= 1." };
  }
  if (!Number.isFinite(humanWeightKg) || humanWeightKg <= 0) {
    return { ok: false, error: "Human body weight must be positive (kg)." };
  }

  const hedMgKg = noaelMgKg * (speciesKm / HUMAN_KM);
  const mrsdMgKg = hedMgKg / safetyFactor;
  const mrsdTotalMg = mrsdMgKg * humanWeightKg;

  const tableData: TableData = {
    columns: ["Metric", "Value", "Units / Notes"],
    rows: [
      ["Preclinical Species", species, `Km = ${speciesKm} (Human Km = ${HUMAN_KM})`],
      ["NOAEL", noaelMgKg.toFixed(2), "mg/kg"],
      ["Human Equivalent Dose (HED)", hedMgKg.toFixed(3), "mg/kg (FDA 2005 BSA scaling)"],
      ["Max Rec. Starting Dose (MRSD)", mrsdMgKg.toFixed(3), `mg/kg (SF = ${safetyFactor})`],
      ["Total Human Starting Dose", mrsdTotalMg.toFixed(2), `mg (${humanWeightKg.toFixed(0)} kg adult)`],
    ],
  };

  return {
    ok: true,
    species,
    speciesKm,
    hedMgKg,
    mrsdMgKg,
    mrsdTotalMg,
    tableData,
  };
}

export interface AllometricPoint {
  name?: string;
  weightKg: number;
  value: number;
}

export interface AllometricSuccess {
  ok: true;
  coefficientA: number;
  exponentB: number;
  r2: number;
  predictedHuman: number;
  roeTier: string;
  tableData: TableData;
}

export function computeAllometricScaling(input: {
  speciesPoints: AllometricPoint[];
  humanWeightKg?: number;
}): AllometricSuccess | CalcError {
  const { speciesPoints, humanWeightKg = 70 } = input;
  if (!Array.isArray(speciesPoints) || speciesPoints.length < 3) {
    return { ok: false, error: "Allometric regression requires at least 3 species." };
  }
  if (!Number.isFinite(humanWeightKg) || humanWeightKg <= 0) {
    return { ok: false, error: "Human body weight must be positive (kg)." };
  }

  const lx: number[] = [];
  const ly: number[] = [];
  for (let i = 0; i < speciesPoints.length; i++) {
    const p = speciesPoints[i];
    if (!Number.isFinite(p.weightKg) || p.weightKg <= 0 || !Number.isFinite(p.value) || p.value <= 0) {
      return { ok: false, error: `Species ${i + 1} weight and parameter must be positive.` };
    }
    lx.push(Math.log(p.weightKg));
    ly.push(Math.log(p.value));
  }

  const n = lx.length;
  const mx = lx.reduce((a, b) => a + b, 0) / n;
  const my = ly.reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = lx[i] - mx;
    const dy = ly[i] - my;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  if (sxx <= 1e-12) {
    return { ok: false, error: "Species body weights must vary." };
  }

  const exponentB = sxy / sxx;
  const lnA = my - exponentB * mx;
  const coefficientA = Math.exp(lnA);
  const sse = Math.max(0, syy - exponentB * sxy);
  const r2 = syy > 1e-15 ? Math.min(1, Math.max(0, 1 - sse / syy)) : 1;
  const predictedHuman = coefficientA * Math.pow(humanWeightKg, exponentB);

  const roeTier =
    exponentB <= 0.71
      ? "Simple Allometry (b ≤ 0.71)"
      : exponentB <= 1.0
        ? "MLP Correction Advised (0.71 < b ≤ 1.0)"
        : "Brain-Weight Correction Advised (b > 1.0)";

  const tableData: TableData = {
    columns: ["Metric", "Value", "Units / Notes"],
    rows: [
      ["Coefficient (a)", coefficientA.toFixed(4), "Y = a · W^b"],
      ["Allometric Exponent (b)", exponentB.toFixed(4), roeTier],
      ["Log–Log R²", r2.toFixed(4), `${n} species`],
      [`Predicted Human (${humanWeightKg.toFixed(0)} kg)`, predictedHuman.toFixed(2), "Same units as input"],
    ],
  };

  return {
    ok: true,
    coefficientA,
    exponentB,
    r2,
    predictedHuman,
    roeTier,
    tableData,
  };
}

export interface MabelSuccess {
  ok: true;
  targetConcNm: number;
  mabelUgPerKg: number;
  totalDoseMg: number;
  tableData: TableData;
}

export function computeMabelDose(input: {
  kdNm: number;
  targetRoPct: number;
  vdLPerKg: number;
  mwKda: number;
  humanWeightKg?: number;
}): MabelSuccess | CalcError {
  const { kdNm, targetRoPct, vdLPerKg, mwKda, humanWeightKg = 70 } = input;
  if (!Number.isFinite(kdNm) || kdNm <= 0 || !Number.isFinite(vdLPerKg) || vdLPerKg <= 0 || !Number.isFinite(mwKda) || mwKda <= 0) {
    return { ok: false, error: "Kd, Vd, and MW must be positive numbers." };
  }
  if (!Number.isFinite(targetRoPct) || targetRoPct <= 0 || targetRoPct >= 100) {
    return { ok: false, error: "Target receptor occupancy (%) must be strictly between 0 and 100." };
  }
  if (!Number.isFinite(humanWeightKg) || humanWeightKg <= 0) {
    return { ok: false, error: "Human weight must be positive (kg)." };
  }

  const targetConcNm = kdNm * (targetRoPct / (100 - targetRoPct));
  // nM * (L/kg) * kDa => (nmol/L) * (L/kg) * (g/mmol) => (nmol/kg) * (ng/nmol) => µg/kg * 1e-3? Wait:
  // 1 nM = 1 nmol/L; * L/kg = 1 nmol/kg; * (kDa = kg/mol = µg/nmol) = µg/kg!
  const mabelUgPerKg = targetConcNm * vdLPerKg * mwKda;
  const totalDoseMg = (mabelUgPerKg * humanWeightKg) / 1000;

  const tableData: TableData = {
    columns: ["Metric", "Value", "Units / Notes"],
    rows: [
      ["Target Free Conc (C)", targetConcNm.toFixed(4), `nM (${targetRoPct.toFixed(1)}% RO, Kd = ${kdNm} nM)`],
      ["MABEL Dose", mabelUgPerKg.toFixed(3), `µg/kg (Vd = ${vdLPerKg} L/kg, MW = ${mwKda} kDa)`],
      ["Total Human Dose", totalDoseMg.toFixed(3), `mg (${humanWeightKg.toFixed(0)} kg adult)`],
    ],
  };

  return {
    ok: true,
    targetConcNm,
    mabelUgPerKg,
    totalDoseMg,
    tableData,
  };
}
