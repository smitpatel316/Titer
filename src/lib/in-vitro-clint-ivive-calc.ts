// Microsomal CLint IVIVE, Well-Stirred Hepatic Clearance & Hallifax-Houston fu,mic (Roadmap D4-87).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type ClintResult =
  | {
      ok: true;
      kelPerMin: number;
      clintAppUlMinMg: number;
      clintUUlMinMg: number;
      clintLiverMlMinKg: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeMicrosomalClint(input: {
  halfLifeMin: number;
  proteinMgMl: number;
  fuInc?: number;
  mppgl?: number;
  liverWeightGKg?: number;
}): ClintResult {
  const { halfLifeMin, proteinMgMl, fuInc = 1, mppgl = 45, liverWeightGKg = 21.4 } = input;
  if (![halfLifeMin, proteinMgMl, fuInc, mppgl, liverWeightGKg].every(Number.isFinite)) {
    return { ok: false, error: "All CLint inputs must be finite numbers." };
  }
  if (halfLifeMin <= 0 || proteinMgMl <= 0 || mppgl <= 0 || liverWeightGKg <= 0) {
    return { ok: false, error: "Half-life, protein conc., MPPGL, and liver weight must be > 0." };
  }
  if (fuInc <= 0 || fuInc > 1) {
    return { ok: false, error: "fu,inc must lie in (0, 1]." };
  }
  const kelPerMin = Math.LN2 / halfLifeMin;
  const clintAppUlMinMg = (1000 * kelPerMin) / proteinMgMl;
  const clintUUlMinMg = clintAppUlMinMg / fuInc;
  const clintLiverMlMinKg = (clintUUlMinMg / 1000) * mppgl * liverWeightGKg;

    if (![kelPerMin, clintAppUlMinMg, clintUUlMinMg, clintLiverMlMinKg].every(Number.isFinite)) {
    return { ok: false, error: "Result is out of range (overflow); check input magnitudes." };
  }
  return {
    ok: true,
    kelPerMin,
    clintAppUlMinMg,
    clintUUlMinMg,
    clintLiverMlMinKg,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Elimination k_el", kelPerMin < 0.0001 ? kelPerMin.toExponential(2) : kelPerMin.toFixed(4), "min⁻¹"],
        ["CLint,app", clintAppUlMinMg.toFixed(2), "µL/min/mg"],
        ["CLint,u (corrected)", clintUUlMinMg.toFixed(2), "µL/min/mg"],
        ["Scaled Liver CLint", clintLiverMlMinKg.toFixed(2), "mL/min/kg"],
      ],
    },
  };
}

export type WellStirredResult =
  | {
      ok: true;
      fuBlood: number;
      clHepMlMinKg: number;
      extractionRatio: number;
      fhOral: number;
      extractionClass: "Low" | "Moderate" | "High";
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeWellStirredCl(input: {
  clintLiverMlMinKg: number;
  fuPlasma: number;
  rbRatio?: number;
  qhMlMinKg?: number;
}): WellStirredResult {
  const { clintLiverMlMinKg, fuPlasma, rbRatio = 1, qhMlMinKg = 20.7 } = input;
  if (![clintLiverMlMinKg, fuPlasma, rbRatio, qhMlMinKg].every(Number.isFinite)) {
    return { ok: false, error: "All well-stirred model inputs must be finite numbers." };
  }
  if (clintLiverMlMinKg <= 0 || rbRatio <= 0 || qhMlMinKg <= 0) {
    return { ok: false, error: "CLint, R_B, and QH must be > 0." };
  }
  if (fuPlasma <= 0 || fuPlasma > 1) {
    return { ok: false, error: "Plasma unbound fraction fu,p must lie in (0, 1]." };
  }
  const fuBlood = fuPlasma / rbRatio;
  const prod = fuBlood * clintLiverMlMinKg;
  const clHepMlMinKg = (qhMlMinKg * prod) / (qhMlMinKg + prod);
  const extractionRatio = clHepMlMinKg / qhMlMinKg;
  const fhOral = 1 - extractionRatio;
  const extractionClass: "Low" | "Moderate" | "High" =
    extractionRatio < 0.3 ? "Low" : extractionRatio <= 0.7 ? "Moderate" : "High";

    if (![fuBlood, clHepMlMinKg, extractionRatio, fhOral].every(Number.isFinite)) {
    return { ok: false, error: "Result is out of range (overflow); check input magnitudes." };
  }
  return {
    ok: true,
    fuBlood,
    clHepMlMinKg,
    extractionRatio,
    fhOral,
    extractionClass,
    tableData: {
      columns: ["Metric", "Value", "Units / Class"],
      rows: [
        ["Hepatic Blood CLH", clHepMlMinKg.toFixed(2), "mL/min/kg"],
        ["Extraction Ratio (EH)", extractionRatio.toFixed(3), extractionClass],
        ["Hepatic Availability (FH)", `${(100 * fhOral).toFixed(1)}%`, "1 − EH"],
        ["Blood fu,b", fuBlood < 0.0001 ? fuBlood.toExponential(2) : fuBlood.toFixed(4), "fu,p / RB"],
      ],
    },
  };
}

export type FuMicResult =
  | {
      ok: true;
      fuMic: number;
      nsbPct: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeAustinFuMic(input: {
  logP: number;
  proteinMgMl: number;
}): FuMicResult {
  const { logP, proteinMgMl } = input;
  if (!Number.isFinite(logP) || !Number.isFinite(proteinMgMl) || proteinMgMl <= 0) {
    return { ok: false, error: "logP must be finite and microsomal protein concentration must be > 0." };
  }
  const exp = Math.max(-20, Math.min(20, 0.072 * logP * logP + 0.067 * logP - 1.126));
  const fuMic = 1 / (1 + proteinMgMl * Math.pow(10, exp));
  const nsbPct = (1 - fuMic) * 100;

    if (![fuMic, nsbPct].every(Number.isFinite)) {
    return { ok: false, error: "Result is out of range (overflow); check input magnitudes." };
  }
  return {
    ok: true,
    fuMic,
    nsbPct,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Predicted fu,mic", fuMic < 0.0001 ? fuMic.toExponential(2) : fuMic.toFixed(4), "Hallifax–Houston"],
        ["Nonspecific Binding", `${nsbPct.toFixed(1)}%`, `logP = ${logP}, [P] = ${proteinMgMl} mg/mL`],
      ],
    },
  };
}
