// Pyrantel pamoate base-equivalent weight dosing, piperazine antagonism gate, and household repeat/age gate (Roadmap D4-431).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export type PyrantelIndication = "enterobiasis" | "ascariasis" | "hookworm";

export interface PyrBaseDoseInput {
  indication: PyrantelIndication;
  weightKg: number;
  suspensionMgBasePerMl: number;
}
export interface PyrBaseDoseResult {
  indication: PyrantelIndication;
  uncappedBaseMg: number;
  cappedBaseMg: number;
  capHit: boolean;
  pamoateSaltEquivMg: number;
  suspensionMlPerDose: number;
  durationDays: number;
  cumulativeBaseMg: number;
  tableData: TableData;
}
export function computePyrBaseDose(input: PyrBaseDoseInput): Result<PyrBaseDoseResult> {
  const { indication, weightKg, suspensionMgBasePerMl } = input;
  if (indication !== "enterobiasis" && indication !== "ascariasis" && indication !== "hookworm") {
    return { ok: false, error: "indication must be enterobiasis, ascariasis, or hookworm." };
  }
  if (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 250) {
    return { ok: false, error: "weightKg must be > 0 and <= 250." };
  }
  if (!Number.isFinite(suspensionMgBasePerMl) || suspensionMgBasePerMl <= 0) {
    return { ok: false, error: "suspensionMgBasePerMl must be > 0." };
  }
  const uncappedBaseMg = 11 * weightKg;
  const capHit = uncappedBaseMg > 1000;
  const cappedBaseMg = capHit ? 1000 : uncappedBaseMg;
  // Pyrantel pamoate salt MW (594.68) / pyrantel base MW (206.31) ~= 2.8825
  const pamoateSaltEquivMg = cappedBaseMg * 2.8825;
  const suspensionMlPerDose = cappedBaseMg / suspensionMgBasePerMl;
  const durationDays = indication === "hookworm" ? 3 : 1;
  const cumulativeBaseMg = cappedBaseMg * durationDays;
  return finiteOk({
    ok: true, indication, uncappedBaseMg, cappedBaseMg, capHit, pamoateSaltEquivMg, suspensionMlPerDose, durationDays, cumulativeBaseMg,
    tableData: {
      columns: ["Pyrantel Pamoate Dosing Parameter", "Value", "Notes"],
      rows: [
        ["Indication", indication, durationDays === 3 ? "Once daily x 3 days (hookworm)" : "Single oral dose (repeat in 2w for enterobiasis)"],
        ["Pyrantel base dose (mg)", cappedBaseMg.toFixed(1), capHit ? `1000 mg cap hit (uncapped ${uncappedBaseMg.toFixed(1)} mg)` : "11 mg/kg base (uncapped)"],
        ["Pamoate salt equivalent (mg)", pamoateSaltEquivMg.toFixed(1), "Base x 2.8825 (verify bottle labels: base vs salt)"],
        ["Oral suspension volume (mL)", suspensionMlPerDose.toFixed(2), `At ${suspensionMgBasePerMl.toFixed(1)} mg base/mL`],
        ["Duration (days) / Cumulative base (mg)", `${String(durationDays)} d / ${cumulativeBaseMg.toFixed(1)} mg`, "Take with or without food"],
      ],
    },
  });
}

export interface PyrAntagGateInput {
  concomitantPiperazine: "no" | "yes";
  hepaticImpairment: "none" | "mild-mod" | "severe";
  severeAnemiaOrMalnutrition: "no" | "yes";
}
export interface PyrAntagGateResult {
  action: string;
  rationale: string;
  tableData: TableData;
}
export function computePyrAntagGate(input: PyrAntagGateInput): Result<PyrAntagGateResult> {
  const { concomitantPiperazine, hepaticImpairment, severeAnemiaOrMalnutrition } = input;
  if (concomitantPiperazine !== "no" && concomitantPiperazine !== "yes") return { ok: false, error: "concomitantPiperazine must be 'no' or 'yes'." };
  if (hepaticImpairment !== "none" && hepaticImpairment !== "mild-mod" && hepaticImpairment !== "severe") {
    return { ok: false, error: "hepaticImpairment must be 'none', 'mild-mod', or 'severe'." };
  }
  if (severeAnemiaOrMalnutrition !== "no" && severeAnemiaOrMalnutrition !== "yes") {
    return { ok: false, error: "severeAnemiaOrMalnutrition must be 'no' or 'yes'." };
  }
  const issues: string[] = [];
  if (concomitantPiperazine === "yes") issues.push("AVOID piperazine co-administration (mutual pharmacodynamic antagonism: depolarizing vs hyperpolarizing blockade)");
  if (hepaticImpairment !== "none") issues.push(`Caution in ${hepaticImpairment} hepatic impairment (transient AST elevations reported)`);
  if (severeAnemiaOrMalnutrition === "yes") issues.push("Provide supportive iron/nutritional care in severe anemia or malnutrition");
  const action = concomitantPiperazine === "yes"
    ? "AVOID COMBINATION (piperazine antagonism)"
    : issues.length > 0
      ? "PROCEED WITH CAUTION"
      : "PROCEED";
  const rationale = issues.length > 0 ? issues.join("; ") : "No piperazine antagonism or hepatic flags.";
  return finiteOk({
    ok: true, action, rationale,
    tableData: {
      columns: ["Pyrantel Safety/DDI Gate", "Value", "Notes"],
      rows: [
        ["Action", action, rationale],
      ],
    },
  });
}

export interface PyrHouseholdGateInput {
  patientAgeYears: number;
  pregnant: "no" | "yes";
  indication: PyrantelIndication;
  householdMembersCount: number;
}
export interface PyrHouseholdGateResult {
  repeatDay: number;
  // Enterobiasis: household total (members x 2). Other indications:
  // index-patient doses only — household members are NOT included.
  totalHouseholdDoses: number;
  note: string;
  agePregnancyVerdict: string;
  tableData: TableData;
}
export function computePyrHouseholdGate(input: PyrHouseholdGateInput): Result<PyrHouseholdGateResult> {
  const { patientAgeYears, pregnant, indication, householdMembersCount } = input;
  if (!Number.isFinite(patientAgeYears) || patientAgeYears < 0 || patientAgeYears > 120) {
    return { ok: false, error: "patientAgeYears must be 0-120." };
  }
  if (pregnant !== "no" && pregnant !== "yes") return { ok: false, error: "pregnant must be 'no' or 'yes'." };
  if (indication !== "enterobiasis" && indication !== "ascariasis" && indication !== "hookworm") {
    return { ok: false, error: "indication must be enterobiasis, ascariasis, or hookworm." };
  }
  if (!Number.isInteger(householdMembersCount) || householdMembersCount < 1 || householdMembersCount > 30) {
    return { ok: false, error: "householdMembersCount must be an integer 1-30." };
  }
  const repeatDay = indication === "enterobiasis" ? 14 : 0;
  const totalHouseholdDoses = indication === "enterobiasis"
    ? householdMembersCount * 2
    : indication === "hookworm"
      ? 3
      : 1;
  const flags: string[] = [];
  if (patientAgeYears < 2) flags.push("Age < 2 years: consult clinician (limited pediatric safety data)");
  if (pregnant === "yes") flags.push("Pregnancy: preferred over benzimidazoles if treatment required, but confirm risk/benefit");
  const agePregnancyVerdict = flags.length > 0 ? flags.join("; ") : "Standard OTC/clinical eligibility (>=2y, non-pregnant)";
  const note = indication === "enterobiasis"
    ? `Total includes all ${String(householdMembersCount)} household members treated at Day 0 and Day 14.`
    : `Total is INDEX-PATIENT doses only for ${indication}; the ${String(householdMembersCount)} household member(s) are NOT included (household treatment is not routinely indicated outside enterobiasis).`;
  return finiteOk({
    ok: true, repeatDay, totalHouseholdDoses, note, agePregnancyVerdict,
    tableData: {
      columns: ["Pyrantel Household/Age Gate", "Value", "Notes"],
      rows: [
        ["Pinworm 2-week repeat day", repeatDay === 14 ? "Day 14" : "Not routinely required", indication === "enterobiasis" ? "Treat household contacts concurrently at Day 0 & Day 14" : "Index patient regimen"],
        [indication === "enterobiasis" ? "Total household doses to plan" : "Index-patient doses to plan (household NOT included)", String(totalHouseholdDoses), note],
        ["Age / pregnancy screen", agePregnancyVerdict, `Age ${patientAgeYears.toFixed(1)}y`],
      ],
    },
  });
}
