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
  if (![activity, dose, weight].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "Activity concentration, injected dose and weight must be positive." };
  }
  // SUV = C / (dose/weight); dose MBq -> kBq, weight kg -> g.
  const suv = activity / ((dose * 1000) / (weight * 1000));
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
  if (![suv, weight, bmi].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "SUV, weight and BMI must be positive." };
  }
  if (sex !== "female" && sex !== "male") return { ok: false, error: "Sex must be \"female\" or \"male\"." };
  const lbmKg = sex === "female"
    ? (9270 * weight) / (8780 + 244 * bmi)
    : (9270 * weight) / (6680 + 216 * bmi);
  const sul = (suv * lbmKg) / weight;
  if (![sul, lbmKg].every(Number.isFinite)) return { ok: false, error: NOT_FINITE };
  return { ok: true, sul, lbmKg, tableData: {
    columns: ["PET SUL (lean body mass)", "Value"],
    rows: [["SUL", `${sul.toPrecision(4)} (LBM ${lbmKg.toFixed(1)} kg)`],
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
  if (![lesion, liverMean].every((v) => Number.isFinite(v) && v > 0)
    || !Number.isFinite(liverSd) || liverSd < 0) {
    return { ok: false, error: "Lesion SULpeak and liver SULmean must be positive; SD non-negative." };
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
