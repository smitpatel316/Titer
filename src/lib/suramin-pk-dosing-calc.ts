// Suramin stage-1 HAT dosing, pre-dose urinalysis renal gate, and onchocerciasis/optic-adrenal gate (Roadmap D4-423).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export interface SurStage1DoseInput {
  weightKg: number;
  patientGroup: "adult" | "pediatric";
  vialStrengthMg: number;
}
export interface SurStage1DoseResult {
  testDoseMg: number;
  weeklyDoseUncappedMg: number;
  weeklyDoseCappedMg: number;
  capHit: boolean;
  weeklyDoseCount: number;
  cumulativeCourseMg: number;
  vialsPerCourse: number;
  note: string;
  tableData: TableData;
}
export function computeSurStage1Dose(input: SurStage1DoseInput): Result<SurStage1DoseResult> {
  const { weightKg, patientGroup, vialStrengthMg } = input;
  if (patientGroup !== "adult" && patientGroup !== "pediatric") {
    return { ok: false, error: "patientGroup must be 'adult' or 'pediatric'." };
  }
  if (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 300) {
    return { ok: false, error: "weightKg must be > 0 and <= 300." };
  }
  if (!Number.isFinite(vialStrengthMg) || vialStrengthMg <= 0) {
    return { ok: false, error: "vialStrengthMg must be > 0." };
  }
  const testDoseMg = patientGroup === "adult" ? 100 : Math.min(4 * weightKg, 100);
  const weeklyDoseUncappedMg = 20 * weightKg;
  const capHit = weeklyDoseUncappedMg > 1000;
  const weeklyDoseCappedMg = capHit ? 1000 : weeklyDoseUncappedMg;
  const weeklyDoseCount = 5;
  const cumulativeCourseMg = testDoseMg + weeklyDoseCappedMg * weeklyDoseCount;
  const vialsPerCourse = Math.ceil(cumulativeCourseMg / vialStrengthMg);
  const note = capHit
    ? "20 mg/kg capped at 1000 mg/dose x 5 IV doses on Days 1, 3, 7, 14, 21 after the Day-0 test dose"
    : "20 mg/kg IV x 5 doses on Days 1, 3, 7, 14, 21 after the Day-0 test dose (uncapped)";
  return finiteOk({
    ok: true, testDoseMg, weeklyDoseUncappedMg, weeklyDoseCappedMg, capHit, weeklyDoseCount, cumulativeCourseMg, vialsPerCourse, note,
    tableData: {
      columns: ["Suramin Stage-1 HAT Dosing", "Value", "Notes"],
      rows: [
        ["Day-0 test dose (mg)", testDoseMg.toFixed(1), "Slow IV test dose for idiosyncratic shock"],
        ["Per-dose uncapped (mg)", weeklyDoseUncappedMg.toFixed(1), "20 mg/kg IV"],
        ["Per-dose capped (mg)", weeklyDoseCappedMg.toFixed(1), capHit ? "1000 mg/dose cap hit" : "Uncapped"],
        ["Scheduled doses", String(weeklyDoseCount), "Days 1, 3, 7, 14, 21 (+ Day-0 test dose)"],
        ["Cumulative course (mg)", cumulativeCourseMg.toFixed(1), note],
        ["Whole vials needed", String(vialsPerCourse), `At ${vialStrengthMg.toFixed(0)} mg/vial`],
      ],
    },
  });
}

export interface SurRenalGateInput {
  urineProteinGrade: "none" | "trace" | "1plus" | "2plus" | "3plus";
  cellularCastsPresent: "no" | "yes";
  serumCreatinineMgDl: number;
}
export interface SurRenalGateResult {
  action: string;
  doseModifierPct: number;
  serumCreatinineMgDl: number;
  rationale: string;
  tableData: TableData;
}
export function computeSurRenalGate(input: SurRenalGateInput): Result<SurRenalGateResult> {
  const { urineProteinGrade, cellularCastsPresent, serumCreatinineMgDl } = input;
  const validGrades = ["none", "trace", "1plus", "2plus", "3plus"];
  if (!validGrades.includes(urineProteinGrade)) {
    return { ok: false, error: "urineProteinGrade must be none, trace, 1plus, 2plus, or 3plus." };
  }
  if (cellularCastsPresent !== "no" && cellularCastsPresent !== "yes") {
    return { ok: false, error: "cellularCastsPresent must be 'no' or 'yes'." };
  }
  if (!Number.isFinite(serumCreatinineMgDl) || serumCreatinineMgDl <= 0 || serumCreatinineMgDl > 30) {
    return { ok: false, error: "serumCreatinineMgDl must be > 0 and <= 30." };
  }
  let action = "PROCEED";
  let doseModifierPct = 100;
  let rationale = "No/trace proteinuria, no casts, and SCr <= 1.5 mg/dL: proceed with scheduled IV dose.";
  if (urineProteinGrade === "2plus" || urineProteinGrade === "3plus" || cellularCastsPresent === "yes" || serumCreatinineMgDl > 1.5) {
    action = "HOLD / DISCONTINUE";
    doseModifierPct = 0;
    rationale = "Heavy proteinuria (>=2+), cellular casts, or SCr > 1.5 mg/dL requires holding suramin.";
  } else if (urineProteinGrade === "1plus") {
    action = "REDUCE / DELAY";
    doseModifierPct = 50;
    rationale = "Mild (1+) proteinuria without casts: delay or reduce dose by 50% and recheck urinalysis.";
  }
  return finiteOk({
    ok: true, action, doseModifierPct, serumCreatinineMgDl, rationale,
    tableData: {
      columns: ["Suramin Renal Gate", "Value", "Notes"],
      rows: [
        ["Action", action, rationale],
        ["Dose modifier (%)", String(doseModifierPct), `Proteinuria: ${urineProteinGrade}, Casts: ${cellularCastsPresent}`],
        ["Serum creatinine (mg/dL)", serumCreatinineMgDl.toFixed(2), "Threshold <= 1.5 mg/dL"],
      ],
    },
  });
}

export interface SurOnchoGateInput {
  onchoEndemic: "no" | "yes";
  ivermectinCleared: "yes" | "no";
  visualChanges: "no" | "yes";
  morningCortisolUgDl: number;
}
export interface SurOnchoGateResult {
  action: string;
  mazzottiRisk: string;
  adrenalStatus: string;
  morningCortisolUgDl: number;
  tableData: TableData;
}
export function computeSurOnchoGate(input: SurOnchoGateInput): Result<SurOnchoGateResult> {
  const { onchoEndemic, ivermectinCleared, visualChanges, morningCortisolUgDl } = input;
  if (onchoEndemic !== "no" && onchoEndemic !== "yes") return { ok: false, error: "onchoEndemic must be 'no' or 'yes'." };
  if (ivermectinCleared !== "yes" && ivermectinCleared !== "no") return { ok: false, error: "ivermectinCleared must be 'yes' or 'no'." };
  if (visualChanges !== "no" && visualChanges !== "yes") return { ok: false, error: "visualChanges must be 'no' or 'yes'." };
  if (!Number.isFinite(morningCortisolUgDl) || morningCortisolUgDl < 0 || morningCortisolUgDl > 200) {
    return { ok: false, error: "morningCortisolUgDl must be 0-200." };
  }
  const mazzottiHigh = onchoEndemic === "yes" && ivermectinCleared === "no";
  const adrenalLow = morningCortisolUgDl < 5;
  const mazzottiRisk = mazzottiHigh ? "HIGH (clear Onchocerca volvulus before suramin)" : "LOW";
  const adrenalStatus = adrenalLow ? "LOW (<5 ug/dL — evaluate adrenal insufficiency)" : "ADEQUATE (>=5 ug/dL)";
  const action = mazzottiHigh || visualChanges === "yes" || adrenalLow
    ? "HOLD & EVALUATE (Mazzotti / optic / adrenal safety gate triggered)"
    : "PROCEED WITH MONITORING";
  return finiteOk({
    ok: true, action, mazzottiRisk, adrenalStatus, morningCortisolUgDl,
    tableData: {
      columns: ["Suramin Oncho/Adrenal Gate", "Value", "Notes"],
      rows: [
        ["Action", action, "Composite safety verdict"],
        ["Mazzotti risk", mazzottiRisk, `Endemic: ${onchoEndemic}, Cleared: ${ivermectinCleared}`],
        ["Morning cortisol (ug/dL)", String(morningCortisolUgDl), adrenalStatus],
      ],
    },
  });
}
