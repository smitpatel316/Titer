// First-in-Human (FIH) MABEL Receptor Occupancy, MRSD Safety & Dose Escalation (Roadmap D4-133).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface MabelRoResult {
  targetConcNm: number;
  targetConcMgL: number;
  mabelDoseMg: number;
  mabelDoseUgKg: number;
  tableData: TableData;
}

export function computeMabelRoDose(input: {
  targetRoPct: number;
  kdNm: number;
  mwKda: number;
  vdMlKg: number;
  bodyWeightKg?: number;
}): Result<MabelRoResult> {
  const { targetRoPct, kdNm, mwKda, vdMlKg } = input ?? {};
  const bw = input?.bodyWeightKg ?? 70;
  if ([targetRoPct, kdNm, mwKda, vdMlKg, bw].some((v) => !Number.isFinite(v) || v <= 0) || targetRoPct >= 50) {
    return { ok: false, error: "Require positive finite inputs with target RO% in (0, 50)." };
  }
  const ro = targetRoPct / 100;
  const targetConcNm = kdNm * (ro / (1 - ro));
  // nM (1e-9 mol/L) * kDa (1e3 g/mol) = 1e-6 g/L = 1e-3 mg/L per unit
  const targetConcMgL = targetConcNm * mwKda * 1e-3;
  const vdL = (vdMlKg * bw) / 1000;
  const mabelDoseMg = targetConcMgL * vdL;
  const mabelDoseUgKg = (mabelDoseMg * 1000) / bw;
  const tableData: TableData = {
    columns: ["MABEL Parameter", "Value"],
    rows: [
      ["Target plasma conc (nM)", targetConcNm.toFixed(3)],
      ["Target conc (mg/L)", targetConcMgL.toExponential(3)],
      ["MABEL starting dose (mg)", mabelDoseMg.toPrecision(4)],
      ["MABEL dose (µg/kg)", mabelDoseUgKg.toPrecision(4)],
    ],
  };
  return { ok: true, targetConcNm, targetConcMgL, mabelDoseMg, mabelDoseUgKg, tableData };
}

export interface MrsdSafetyResult {
  hedMgKg: number;
  noaelMrsdMgKg: number;
  recommendedMgKg: number;
  driver: "MABEL" | "NOAEL-MRSD";
  safetyMarginFold: number;
  tableData: TableData;
}

export function computeMrsdSafetyMargin(input: {
  noaelMgKg: number;
  animalKm: number;
  safetyFactor?: number;
  mabelMgKg: number;
}): Result<MrsdSafetyResult> {
  const { noaelMgKg, animalKm, mabelMgKg } = input ?? {};
  const sf = input?.safetyFactor ?? 10;
  if ([noaelMgKg, animalKm, sf, mabelMgKg].some((v) => !Number.isFinite(v) || v <= 0) || sf < 1) {
    return { ok: false, error: "Require positive NOAEL, Km, MABEL, and safetyFactor >= 1." };
  }
  const hedMgKg = noaelMgKg * (animalKm / 37);
  const noaelMrsdMgKg = hedMgKg / sf;
  const driver = mabelMgKg <= noaelMrsdMgKg ? "MABEL" : "NOAEL-MRSD";
  const recommendedMgKg = Math.min(mabelMgKg, noaelMrsdMgKg);
  const safetyMarginFold = hedMgKg / recommendedMgKg;
  const tableData: TableData = {
    columns: ["FIH Safety Metric", "Value"],
    rows: [
      ["HED (mg/kg, Km_h=37)", hedMgKg.toPrecision(4)],
      ["NOAEL MRSD (mg/kg)", noaelMrsdMgKg.toPrecision(4)],
      ["Recommended start (mg/kg)", `${recommendedMgKg.toPrecision(4)} (${driver})`],
      ["HED safety margin", `${safetyMarginFold.toFixed(1)}×`],
    ],
  };
  return { ok: true, hedMgKg, noaelMrsdMgKg, recommendedMgKg, driver, safetyMarginFold, tableData };
}

export interface EscalationCohortsResult {
  dosesMg: number[];
  tableData: TableData;
}

export function computeEscalationCohorts(input: {
  startDoseMg: number;
  cohorts: number;
  scheme?: "modified-fibonacci" | "half-log";
}): Result<EscalationCohortsResult> {
  const { startDoseMg, cohorts } = input ?? {};
  const scheme = input?.scheme ?? "modified-fibonacci";
  if (scheme !== "modified-fibonacci" && scheme !== "half-log") {
    return { ok: false, error: 'scheme must be "modified-fibonacci" or "half-log".' };
  }
  if (!Number.isFinite(startDoseMg) || startDoseMg <= 0 || !Number.isFinite(cohorts) || cohorts < 3 || cohorts > 10) {
    return { ok: false, error: "Require startDoseMg > 0 and cohorts in [3, 10]." };
  }
  const fibMults = [1, 2, 3.3, 5, 6.7, 9, 12, 16, 21, 28];
  const count = Math.floor(cohorts);
  const dosesMg = Array.from({ length: count }, (_, i) =>
    scheme === "half-log" ? startDoseMg * Math.pow(Math.sqrt(10), i) : startDoseMg * fibMults[i],
  );
  const tableData: TableData = {
    columns: ["Cohort", "Dose (mg)", "Fold vs Start"],
    rows: dosesMg.map((d, i) => [`Cohort ${i + 1}`, d.toFixed(3), `${(d / startDoseMg).toFixed(2)}×`]),
  };
  return { ok: true, dosesMg, tableData };
}
