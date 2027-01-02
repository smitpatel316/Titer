// Eflornithine (DFMO) NECT vs monotherapy stage-2 HAT dosing, CrCl renal gate (no established label renal scaling), and heme/seizure gate (Roadmap D4-433).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export type EflornithineRegimen = "nect" | "mono-adult" | "mono-pediatric";

export interface EflHatDoseInput {
  regimen: EflornithineRegimen;
  weightKg: number;
  vialGrams: number;
}
export interface EflHatDoseResult {
  regimen: EflornithineRegimen;
  dosePerInfusionMg: number;
  infusionsPerDay: number;
  durationDays: number;
  totalInfusions: number;
  cumulativeCourseGrams: number;
  vialsPerCourse: number;
  note: string;
  tableData: TableData;
}
export function computeEflHatDose(input: EflHatDoseInput): Result<EflHatDoseResult> {
  const { regimen, weightKg, vialGrams } = input;
  if (regimen !== "nect" && regimen !== "mono-adult" && regimen !== "mono-pediatric") {
    return { ok: false, error: "regimen must be 'nect', 'mono-adult', or 'mono-pediatric'." };
  }
  if (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 250) {
    return { ok: false, error: "weightKg must be > 0 and <= 250." };
  }
  if (!Number.isFinite(vialGrams) || vialGrams <= 0) {
    return { ok: false, error: "vialGrams must be > 0." };
  }
  const mgPerKg = regimen === "nect" ? 200 : regimen === "mono-pediatric" ? 150 : 100;
  const infusionsPerDay = regimen === "nect" ? 2 : 4;
  const durationDays = regimen === "nect" ? 7 : 14;
  const dosePerInfusionMg = mgPerKg * weightKg;
  const totalInfusions = infusionsPerDay * durationDays;
  const cumulativeCourseGrams = (dosePerInfusionMg * totalInfusions) / 1000;
  const vialsPerCourse = Math.ceil(cumulativeCourseGrams / vialGrams);
  const note = regimen === "nect"
    ? "WHO NECT: 200 mg/kg IV over 2h q12h x 7d (14 infusions) + oral nifurtimox 15 mg/kg/d TID x 10d"
    : regimen === "mono-pediatric"
      ? "Pediatric (<12y) monotherapy: 150 mg/kg IV over 2h q6h x 14d (56 infusions)"
      : "Adult monotherapy: 100 mg/kg IV over 2h q6h x 14d (56 infusions)";
  return finiteOk({
    ok: true, regimen, dosePerInfusionMg, infusionsPerDay, durationDays, totalInfusions, cumulativeCourseGrams, vialsPerCourse, note,
    tableData: {
      columns: ["Eflornithine Stage-2 HAT Parameter", "Value", "Notes"],
      rows: [
        ["Regimen", regimen, note],
        ["Dose / IV infusion (mg)", dosePerInfusionMg.toFixed(1), `${String(mgPerKg)} mg/kg over 2h diluted in sterile water/saline`],
        ["Schedule & total infusions", `${String(infusionsPerDay)}/d x ${String(durationDays)}d = ${String(totalInfusions)}`, "Strict IV asepsis"],
        ["Cumulative course (g)", cumulativeCourseGrams.toFixed(2), "Total drug mass"],
        ["Whole vials needed", String(vialsPerCourse), `At ${vialGrams.toFixed(1)} g/vial`],
      ],
    },
  });
}

export interface EflRenalGateInput {
  crclMlMin: number;
  baselineInfusionMg: number;
}
export interface EflRenalGateResult {
  // Null when CrCl < 60: there is no established label renal dose
  // adjustment, so no numeric scale/adjusted dose is presented.
  doseScalePct: number | null;
  adjustedInfusionMg: number | null;
  verdict: string;
  tableData: TableData;
}
export function computeEflRenalGate(input: EflRenalGateInput): Result<EflRenalGateResult> {
  const { crclMlMin, baselineInfusionMg } = input;
  if (!Number.isFinite(crclMlMin) || crclMlMin < 0 || crclMlMin > 300) return { ok: false, error: "crclMlMin must be 0-300." };
  if (!Number.isFinite(baselineInfusionMg) || baselineInfusionMg <= 0) return { ok: false, error: "baselineInfusionMg must be > 0." };
  let doseScalePct: number | null = 100;
  let verdict = "FULL DOSE (CrCl >= 60 mL/min; ~80% renal elimination unchanged)";
  if (crclMlMin < 10) {
    doseScalePct = null;
    verdict = "HOLD / SPECIALIST CONSULT (CrCl < 10 mL/min — extreme accumulation risk; no established label renal dose adjustment)";
  } else if (crclMlMin < 30) {
    doseScalePct = null;
    verdict = "SPECIALIST CONSULT / CLOSE MONITORING (CrCl 10-29 mL/min, severe renal impairment — no established label renal dose adjustment; do NOT apply an invented percentage reduction)";
  } else if (crclMlMin < 60) {
    doseScalePct = null;
    verdict = "SPECIALIST CONSULT / CLOSE MONITORING (CrCl 30-59 mL/min, moderate renal impairment — no established label renal dose adjustment; do NOT apply an invented percentage reduction)";
  }
  const adjustedInfusionMg = doseScalePct === null ? null : (baselineInfusionMg * doseScalePct) / 100;
  return finiteOk({
    ok: true, doseScalePct, adjustedInfusionMg, verdict,
    tableData: {
      columns: ["Eflornithine Renal Gate", "Value", "Notes"],
      rows: [
        ["CrCl (mL/min)", crclMlMin.toFixed(1), verdict],
        ["Adjusted infusion dose (mg)", adjustedInfusionMg === null ? "No label adjusted dose — specialist consult" : adjustedInfusionMg.toFixed(1), doseScalePct === null ? `Baseline ${baselineInfusionMg.toFixed(1)} mg shown unadjusted for reference only; not a recommended renal dose` : `${String(doseScalePct)}% of ${baselineInfusionMg.toFixed(1)} mg`],
      ],
    },
  });
}

export interface EflHemeNeuroGateInput {
  ancCellsPerUl: number;
  plateletsKPerUl: number;
  seizuresObserved: "no" | "yes";
  hearingLossObserved: "no" | "yes";
}
export interface EflHemeNeuroGateResult {
  action: string;
  rationale: string;
  tableData: TableData;
}
export function computeEflHemeNeuroGate(input: EflHemeNeuroGateInput): Result<EflHemeNeuroGateResult> {
  const { ancCellsPerUl, plateletsKPerUl, seizuresObserved, hearingLossObserved } = input;
  if (!Number.isFinite(ancCellsPerUl) || ancCellsPerUl < 0 || ancCellsPerUl > 50000) return { ok: false, error: "ancCellsPerUl must be 0-50000." };
  if (!Number.isFinite(plateletsKPerUl) || plateletsKPerUl < 0 || plateletsKPerUl > 2000) return { ok: false, error: "plateletsKPerUl must be 0-2000." };
  if (seizuresObserved !== "no" && seizuresObserved !== "yes") return { ok: false, error: "seizuresObserved must be 'no' or 'yes'." };
  if (hearingLossObserved !== "no" && hearingLossObserved !== "yes") return { ok: false, error: "hearingLossObserved must be 'no' or 'yes'." };
  const flags: string[] = [];
  if (ancCellsPerUl < 1000) flags.push("Severe neutropenia (ANC < 1000/uL)");
  if (plateletsKPerUl < 50) flags.push("Severe thrombocytopenia (Plt < 50k/uL)");
  if (seizuresObserved === "yes") flags.push("Acute seizures (treat anticonvulsants & temporarily interrupt infusion)");
  if (hearingLossObserved === "yes") flags.push("Ototoxicity / hearing loss (assess reversible DFMO toxicity)");
  const action = flags.length > 0 ? "INTERRUPT / RE-EVALUATE" : "CONTINUE WITH TWICE-WEEKLY CBC";
  const rationale = flags.length > 0 ? flags.join("; ") : "No severe myelosuppression, seizure, or ototoxicity flags.";
  return finiteOk({
    ok: true, action, rationale,
    tableData: {
      columns: ["Eflornithine Heme/Neuro Gate", "Value", "Notes"],
      rows: [
        ["Action", action, rationale],
        ["ANC / Platelets", `${ancCellsPerUl.toFixed(0)}/uL / ${plateletsKPerUl.toFixed(0)}k/uL`, "Monitor CBC twice weekly during IV therapy"],
      ],
    },
  });
}
