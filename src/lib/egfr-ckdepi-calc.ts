// eGFR estimation: CKD-EPI 2021 creatinine (race-free), CKD-EPI
// 2012 cystatin C, and de-indexing eGFR to absolute GFR by body
// surface area for drug dosing (Roadmap D4-171).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const NOT_FINITE = "Result is not finite; check input magnitudes.";

function checkAgeSex(age: number, sex: string): string | null {
  if (!Number.isFinite(age) || age < 18 || age > 120) return "Age must be 18-120 years (adult equations).";
  if (sex !== "female" && sex !== "male") return "Sex must be \"female\" or \"male\".";
  return null;
}

export interface EgfrResult { egfr: number; tableData: TableData }
export function computeEgfrCreatinine(input: {
  scrMgDl: number; ageYears?: number; sex?: "female" | "male";
}): Result<EgfrResult> {
  const scr = input?.scrMgDl;
  const age = input?.ageYears ?? 50;
  const sex = input?.sex ?? "female";
  const bad = checkAgeSex(age, sex);
  if (bad) return { ok: false, error: bad };
  if (!Number.isFinite(scr) || scr <= 0) return { ok: false, error: "Serum creatinine must be positive." };
  const kappa = sex === "female" ? 0.7 : 0.9;
  const alpha = sex === "female" ? -0.241 : -0.302;
  const egfr = 142
    * Math.min(scr / kappa, 1) ** alpha
    * Math.max(scr / kappa, 1) ** -1.2
    * 0.9938 ** age
    * (sex === "female" ? 1.012 : 1);
  if (!Number.isFinite(egfr)) return { ok: false, error: NOT_FINITE };
  return { ok: true, egfr, tableData: {
    columns: ["eGFR CKD-EPI 2021 creatinine", "Value"],
    rows: [["eGFR", `${egfr.toPrecision(4)} mL/min/1.73 m2`],
           ["Assumptions", `Scr ${scr} mg/dL; age ${age}; ${sex}; race-free 2021 equation`]],
  } };
}

export function computeEgfrCystatin(input: {
  cystatinMgL: number; ageYears?: number; sex?: "female" | "male";
}): Result<EgfrResult> {
  const cys = input?.cystatinMgL;
  const age = input?.ageYears ?? 50;
  const sex = input?.sex ?? "female";
  const bad = checkAgeSex(age, sex);
  if (bad) return { ok: false, error: bad };
  if (!Number.isFinite(cys) || cys <= 0) return { ok: false, error: "Cystatin C must be positive." };
  const egfr = 133
    * Math.min(cys / 0.8, 1) ** -0.499
    * Math.max(cys / 0.8, 1) ** -1.328
    * 0.996 ** age
    * (sex === "female" ? 0.932 : 1);
  if (!Number.isFinite(egfr)) return { ok: false, error: NOT_FINITE };
  return { ok: true, egfr, tableData: {
    columns: ["eGFR CKD-EPI 2012 cystatin C", "Value"],
    rows: [["eGFRcys", `${egfr.toPrecision(4)} mL/min/1.73 m2`],
           ["Assumptions", `Cystatin C ${cys} mg/L; age ${age}; ${sex}`]],
  } };
}

export interface AbsoluteGfrResult { absoluteGfr: number; tableData: TableData }
export function computeAbsoluteGfr(input: { egfr: number; bsaM2?: number }): Result<AbsoluteGfrResult> {
  const egfr = input?.egfr;
  const bsa = input?.bsaM2 ?? 1.9;
  if (![egfr, bsa].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "eGFR and BSA must be positive." };
  }
  const absoluteGfr = (egfr * bsa) / 1.73;
  if (!Number.isFinite(absoluteGfr)) return { ok: false, error: NOT_FINITE };
  return { ok: true, absoluteGfr, tableData: {
    columns: ["Absolute (de-indexed) GFR", "Value"],
    rows: [["Absolute GFR", `${absoluteGfr.toPrecision(4)} mL/min`],
           ["Assumptions", `eGFR ${egfr} mL/min/1.73 m2 de-indexed at BSA ${bsa} m2 (drug dosing)`]],
  } };
}
