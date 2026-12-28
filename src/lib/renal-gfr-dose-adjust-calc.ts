// 2021 Race-Free CKD-EPI eGFR, Dettli Renal Dose Adjustment & AUC24/MIC Dosing (Roadmap D4-95).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type EgfrResult =
  | {
      ok: true;
      egfrMlMin173: number;
      ckdStage: string;
      cockcroftGaultMlMin: number | null;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeEgfrCkdEpi(input: {
  scrMgDl: number;
  ageYears: number;
  sex: "female" | "male";
  weightKg?: number;
}): EgfrResult {
  const { scrMgDl, ageYears, sex, weightKg } = input;
  if (sex !== "female" && sex !== "male") {
    return { ok: false, error: 'sex must be "female" or "male".' };
  }
  if (![scrMgDl, ageYears].every(Number.isFinite) || scrMgDl <= 0 || ageYears < 18 || ageYears > 120) {
    return { ok: false, error: "SCr must be > 0 mg/dL and age must be in [18, 120] years." };
  }
  if (weightKg !== undefined && (!Number.isFinite(weightKg) || weightKg <= 0)) {
    return { ok: false, error: "weightKg must be finite and > 0." };
  }

  // 2021 CKD-EPI race-free creatinine equation
  const kappa = sex === "female" ? 0.7 : 0.9;
  const alpha = sex === "female" ? -0.241 : -0.302;
  const sexMult = sex === "female" ? 1.012 : 1.0;
  const ratio = scrMgDl / kappa;
  const egfrMlMin173 =
    142 * Math.min(ratio, 1) ** alpha * Math.max(ratio, 1) ** -1.2 * 0.9938 ** ageYears * sexMult;

  const ckdStage =
    egfrMlMin173 >= 90 ? "G1 (Normal)" :
    egfrMlMin173 >= 60 ? "G2 (Mildly decreased)" :
    egfrMlMin173 >= 45 ? "G3a" :
    egfrMlMin173 >= 30 ? "G3b" :
    egfrMlMin173 >= 15 ? "G4 (Severely decreased)" : "G5 (Kidney failure)";

  const cockcroftGaultMlMin =
    weightKg !== undefined
      ? (((140 - ageYears) * weightKg) / (72 * scrMgDl)) * (sex === "female" ? 0.85 : 1.0)
      : null;

  return {
    ok: true,
    egfrMlMin173,
    ckdStage,
    cockcroftGaultMlMin,
    tableData: {
      columns: ["Metric", "Value", "Units / Stage"],
      rows: [
        ["CKD-EPI 2021 eGFR", egfrMlMin173.toFixed(1), "mL/min/1.73m²"],
        ["KDIGO Stage", ckdStage, "Creatinine-based"],
        ...(cockcroftGaultMlMin !== null
          ? [["Cockcroft–Gault CrCl", cockcroftGaultMlMin.toFixed(1), "mL/min"]]
          : []),
      ],
    },
  };
}

export type RenalAdjustResult =
  | {
      ok: true;
      dettliQ: number;
      reducedDoseMg: number;
      extendedIntervalHr: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeRenalDoseAdjust(input: {
  normalDoseMg: number;
  normalIntervalHr: number;
  feUnchanged: number;
  patientClcrMlMin: number;
  normalClcrMlMin?: number;
}): RenalAdjustResult {
  const { normalDoseMg, normalIntervalHr, feUnchanged, patientClcrMlMin, normalClcrMlMin = 100 } = input;
  if (![normalDoseMg, normalIntervalHr, feUnchanged, patientClcrMlMin, normalClcrMlMin].every(Number.isFinite)) {
    return { ok: false, error: "All renal adjustment parameters must be finite numbers." };
  }
  if (normalDoseMg <= 0 || normalIntervalHr <= 0 || patientClcrMlMin < 0 || normalClcrMlMin <= 0) {
    return { ok: false, error: "Dose, interval, and normal CrCl must be > 0; patient CrCl >= 0." };
  }
  if (feUnchanged < 0 || feUnchanged > 1) {
    return { ok: false, error: "Renally excreted fraction (fe) must lie in [0, 1]." };
  }
  const rawQ = 1 - feUnchanged * (1 - patientClcrMlMin / normalClcrMlMin);
  if (rawQ <= 0) return { ok: false, error: "Dettli factor Q <= 0 (fully renal drug with zero clearance)." };
  // Sweep 185: patient CrCl above the reference gives Q > 1, which the
  // table then presented as a "reduced" dose larger than normal and a
  // shortened "extended" interval. Renal adjustment never exceeds the
  // normal regimen; cap Q at 1 (no adjustment).
  const dettliQ = Math.min(1, rawQ);
  const reducedDoseMg = normalDoseMg * dettliQ;
  const extendedIntervalHr = normalIntervalHr / dettliQ;

  return {
    ok: true,
    dettliQ,
    reducedDoseMg,
    extendedIntervalHr,
    tableData: {
      columns: ["Regimen", "Value", "Note"],
      rows: [
        ["Dettli Factor (Q)", dettliQ.toFixed(3), rawQ > 1 ? `fe = ${feUnchanged.toFixed(2)}; capped at 1 (patient CrCl above reference, no reduction)` : `fe = ${feUnchanged.toFixed(2)}`],
        ["Option A: Reduced Dose", `${reducedDoseMg.toFixed(0)} mg`, `q${normalIntervalHr}h`],
        ["Option B: Extended Interval", `${normalDoseMg.toFixed(0)} mg`, `q${extendedIntervalHr.toFixed(1)}h`],
      ],
    },
  };
}

export type AucDoseResult =
  | {
      ok: true;
      dailyDoseMg: number;
      aucOverMic: number | null;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeAucTargetDose(input: {
  clLHr: number;
  targetAuc24: number;
  micMgL?: number;
}): AucDoseResult {
  const { clLHr, targetAuc24, micMgL } = input;
  if (![clLHr, targetAuc24].every(Number.isFinite) || clLHr <= 0 || targetAuc24 <= 0) {
    return { ok: false, error: "Clearance (L/h) and target AUC24 must be > 0." };
  }
  if (micMgL !== undefined && (!Number.isFinite(micMgL) || micMgL <= 0)) {
    return { ok: false, error: "MIC (mg/L) must be finite and > 0." };
  }
  const dailyDoseMg = clLHr * targetAuc24;
  const aucOverMic = micMgL !== undefined ? targetAuc24 / micMgL : null;

  return {
    ok: true,
    dailyDoseMg,
    aucOverMic,
    tableData: {
      columns: ["Metric", "Value", "Units / Note"],
      rows: [
        ["Target Daily Dose", dailyDoseMg.toFixed(0), "mg / 24h"],
        ["Target AUC₂₄", targetAuc24.toFixed(0), "mg·h/L"],
        ...(aucOverMic !== null ? [["AUC₂₄ / MIC", aucOverMic.toFixed(1), "PK/PD index"]] : []),
      ],
    },
  };
}
