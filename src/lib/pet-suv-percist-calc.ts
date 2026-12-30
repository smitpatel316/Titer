// PET quantification: body-weight SUV, lean-body-mass SUL
// (Janmahasatian LBM), and the PERCIST liver-reference measurability
// threshold (1.5 x liver SULmean + 2 SD) (Roadmap D4-173).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const NOT_FINITE = "Result is not finite; check input magnitudes.";

export interface SuvResult { suv: number; tableData: TableData }
export function computeSuv(input: {
  activityKbqMl: number; injectedMbq?: number; weightKg?: number;
}): Result<SuvResult> {
  const activity = input?.activityKbqMl;
  const dose = input?.injectedMbq ?? 300;
  const weight = input?.weightKg ?? 70;
  if (!Number.isFinite(activity) || activity < 0
    || ![dose, weight].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "Activity concentration must be non-negative; injected dose and weight positive." };
  }
  // SUV = C / (dose/weight); dose MBq -> kBq, weight kg -> g cancel.
  // Divide before multiplying so huge dose/weight cannot overflow
  // the scaled intermediates (sweep190 Lane E).
  const suvPrimary = (activity / dose) * weight;
  const suv = Number.isFinite(suvPrimary) ? suvPrimary : activity * (weight / dose);
  if (!Number.isFinite(suv)) return { ok: false, error: NOT_FINITE };
  return { ok: true, suv, tableData: {
    columns: ["PET SUV (body weight)", "Value"],
    rows: [["SUV", suv.toPrecision(4)],
           ["Assumptions", `Activity ${activity} kBq/mL; injected ${dose} MBq (decay-corrected); weight ${weight} kg`]],
  } };
}

export interface SulResult { sul: number; lbmKg: number; tableData: TableData }
export function computeSul(input: {
  suv: number; weightKg?: number; bmi?: number; sex?: "female" | "male";
}): Result<SulResult> {
  const suv = input?.suv;
  const weight = input?.weightKg ?? 70;
  const bmi = input?.bmi ?? 25;
  const sex = input?.sex ?? "female";
  if (!Number.isFinite(suv) || suv < 0
    || ![weight, bmi].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "SUV must be non-negative; weight and BMI positive." };
  }
  if (sex !== "female" && sex !== "male") return { ok: false, error: "Sex must be \"female\" or \"male\"." };
  // LBM/weight factor with the BMI coefficient divided out first, so
  // 9270*weight and 244*bmi cannot overflow at extreme magnitudes.
  const lbmFactor = sex === "female"
    ? (9270 / 244) / (8780 / 244 + bmi)
    : (9270 / 216) / (6680 / 216 + bmi);
  const lbmKg = weight * lbmFactor;
  const sul = suv * lbmFactor;
  if (![sul, lbmKg].every(Number.isFinite)) return { ok: false, error: NOT_FINITE };
  return { ok: true, sul, lbmKg, tableData: {
    columns: ["PET SUL (lean body mass)", "Value"],
    rows: [["SUL", `${sul.toPrecision(4)} (LBM ${lbmKg.toPrecision(4)} kg)`],
           ["Assumptions", `Janmahasatian LBM; weight ${weight} kg; BMI ${bmi}; ${sex}`]],
  } };
}

export interface PercistResult { threshold: number; measurable: boolean; tableData: TableData }
export function computePercistThreshold(input: {
  lesionSulPeak: number; liverSulMean?: number; liverSulSd?: number;
}): Result<PercistResult> {
  const lesion = input?.lesionSulPeak;
  const liverMean = input?.liverSulMean ?? 1.5;
  const liverSd = input?.liverSulSd ?? 0.2;
  if (!Number.isFinite(lesion) || lesion < 0
    || !Number.isFinite(liverMean) || liverMean <= 0
    || !Number.isFinite(liverSd) || liverSd < 0) {
    return { ok: false, error: "Lesion SULpeak must be non-negative; liver SULmean positive; SD non-negative." };
  }
  const threshold = 1.5 * liverMean + 2 * liverSd;
  const measurable = lesion >= threshold;
  if (!Number.isFinite(threshold)) return { ok: false, error: NOT_FINITE };
  return { ok: true, threshold, measurable, tableData: {
    columns: ["PERCIST measurability threshold", "Value"],
    rows: [["Threshold SULpeak", `${threshold.toPrecision(4)} (lesion ${lesion}: ${measurable ? "measurable" : "below threshold"})`],
           ["Assumptions", `1.5 x liver SULmean ${liverMean} + 2 x SD ${liverSd}`]],
  } };
}
