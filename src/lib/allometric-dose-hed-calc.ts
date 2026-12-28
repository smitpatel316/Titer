// FDA 2005 HED/MRSD Allometric Scaling, BSA Dosing & MABEL Starting Dose (Roadmap D4-100).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

const FDA_KM: Record<string, number> = {
  mouse: 3,
  rat: 6,
  hamster: 5,
  "guinea-pig": 8,
  rabbit: 12,
  dog: 20,
  monkey: 12,
  minipig: 35,
};
const HUMAN_KM = 37;

export type FdaSpecies = "mouse" | "rat" | "hamster" | "guinea-pig" | "rabbit" | "dog" | "monkey" | "minipig";

export function computeFdaHedMrsd(input: {
  species: FdaSpecies;
  noaelMgKg: number;
  safetyFactor?: number;
  humanWeightKg?: number;
}): { ok: true; hedMgKg: number; mrsdMgKg: number; mrsdTotalMg: number; kmAnimal: number; tableData: TableData } | { ok: false; error: string } {
  const { species, noaelMgKg, safetyFactor = 10, humanWeightKg = 60 } = input;
  // Sweep 185: `in` matches prototype keys ("toString" gave NaN HED).
  if (!Object.prototype.hasOwnProperty.call(FDA_KM, species)) {
    return { ok: false, error: `species must be one of ${Object.keys(FDA_KM).join(", ")}.` };
  }
  if (![noaelMgKg, safetyFactor, humanWeightKg].every(Number.isFinite) || noaelMgKg <= 0 || safetyFactor < 1 || humanWeightKg <= 0) {
    return { ok: false, error: "NOAEL > 0, safetyFactor >= 1, and humanWeightKg > 0 required." };
  }
  const kmAnimal = FDA_KM[species];
  const hedMgKg = noaelMgKg * (kmAnimal / HUMAN_KM);
  const mrsdMgKg = hedMgKg / safetyFactor;
  const mrsdTotalMg = mrsdMgKg * humanWeightKg;

  return {
    ok: true,
    hedMgKg,
    mrsdMgKg,
    mrsdTotalMg,
    kmAnimal,
    tableData: {
      columns: ["Metric", "Value", "Units / Note"],
      rows: [
        ["Species Km / Human Km", `${kmAnimal} / ${HUMAN_KM}`, species],
        ["HED", hedMgKg.toFixed(4), "mg/kg"],
        ["MRSD (per kg)", mrsdMgKg.toFixed(4), `mg/kg (SF = ${safetyFactor})`],
        ["MRSD (total)", mrsdTotalMg.toFixed(2), `mg (${humanWeightKg} kg human)`],
      ],
    },
  };
}

export function computeHumanBsaDose(input: {
  heightCm: number;
  weightKg: number;
  doseMgPerM2: number;
}): { ok: true; bsaMosteller: number; bsaDuBois: number; totalDoseMg: number; tableData: TableData } | { ok: false; error: string } {
  const { heightCm, weightKg, doseMgPerM2 } = input;
  if (![heightCm, weightKg, doseMgPerM2].every(Number.isFinite) || heightCm <= 0 || weightKg <= 0 || doseMgPerM2 <= 0) {
    return { ok: false, error: "Height, weight, and dose (mg/m²) must be > 0." };
  }
  const bsaMosteller = Math.sqrt((heightCm * weightKg) / 3600);
  const bsaDuBois = 0.007184 * heightCm ** 0.725 * weightKg ** 0.425;
  const totalDoseMg = bsaMosteller * doseMgPerM2;

  return {
    ok: true,
    bsaMosteller,
    bsaDuBois,
    totalDoseMg,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["BSA (Mosteller)", bsaMosteller.toFixed(3), "m²"],
        ["BSA (Du Bois)", bsaDuBois.toFixed(3), "m²"],
        ["Total Dose (Mosteller)", totalDoseMg.toFixed(1), "mg"],
      ],
    },
  };
}

export function computeMabelStartingDose(input: {
  kdNm: number;
  targetOccupancyPct: number;
  vdL: number;
  mwKda: number;
}): { ok: true; targetConcNm: number; mabelMg: number; tableData: TableData } | { ok: false; error: string } {
  const { kdNm, targetOccupancyPct, vdL, mwKda } = input;
  if (![kdNm, targetOccupancyPct, vdL, mwKda].every(Number.isFinite) || kdNm <= 0 || vdL <= 0 || mwKda <= 0) {
    return { ok: false, error: "Kd, Vd, and MW must be > 0." };
  }
  if (targetOccupancyPct <= 0 || targetOccupancyPct >= 100) {
    return { ok: false, error: "targetOccupancyPct must lie strictly in (0, 100)." };
  }
  const ro = targetOccupancyPct / 100;
  const targetConcNm = kdNm * (ro / (1 - ro));
  // nM * L = nmol; nmol * kDa = ug; /1000 = mg
  const mabelMg = (targetConcNm * vdL * mwKda) / 1000;

  return {
    ok: true,
    targetConcNm,
    mabelMg,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Target Concentration", targetConcNm.toFixed(3), "nM"],
        ["MABEL Starting Dose", mabelMg.toFixed(4), "mg"],
      ],
    },
  };
}
