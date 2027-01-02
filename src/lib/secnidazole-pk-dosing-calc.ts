// Secnidazole single-dose 2 g granule dosing, 96h ethanol/lactation gate, and candidiasis/DDI gate (Roadmap D4-429).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export interface SecSingleDoseInput {
  indication: "bacterial-vaginosis" | "trichomoniasis";
  patientAgeYears: number;
  partnerTreatmentCount: number;
}
export interface SecSingleDoseResult {
  dosePerPersonMg: number;
  packetsPerPerson: number;
  totalPacketsNeeded: number;
  halfLifeHours: number;
  note: string;
  tableData: TableData;
}
export function computeSecSingleDose(input: SecSingleDoseInput): Result<SecSingleDoseResult> {
  const { indication, patientAgeYears, partnerTreatmentCount } = input;
  if (indication !== "bacterial-vaginosis" && indication !== "trichomoniasis") {
    return { ok: false, error: "indication must be 'bacterial-vaginosis' or 'trichomoniasis'." };
  }
  if (!Number.isFinite(patientAgeYears) || patientAgeYears < 12 || patientAgeYears > 120) {
    return { ok: false, error: "Secnidazole 2 g oral granules are approved for age >= 12 years (12-120)." };
  }
  if (!Number.isInteger(partnerTreatmentCount) || partnerTreatmentCount < 0 || partnerTreatmentCount > 20) {
    return { ok: false, error: "partnerTreatmentCount must be an integer 0-20." };
  }
  const dosePerPersonMg = 2000;
  const packetsPerPerson = 1;
  const totalPacketsNeeded = 1 + (indication === "trichomoniasis" ? partnerTreatmentCount : 0);
  const halfLifeHours = 17;
  const note = indication === "trichomoniasis"
    ? "2 g (1 packet) PO once; treat sexual partners concurrently to prevent reinfection. Sprinkle onto applesauce/yogurt/pudding; swallow within 30 min without chewing."
    : "2 g (1 packet) PO once for BV (partner treatment not routinely required). Sprinkle onto soft food; consume within 30 min without chewing.";
  return finiteOk({
    ok: true, dosePerPersonMg, packetsPerPerson, totalPacketsNeeded, halfLifeHours, note,
    tableData: {
      columns: ["Secnidazole Dosing Parameter", "Value", "Notes"],
      rows: [
        ["Indication", indication, `Patient age ${patientAgeYears.toFixed(0)}y (>=12y)`],
        ["Single oral dose (mg)", String(dosePerPersonMg), "1 x 2 g oral granule packet"],
        ["Total packets required", String(totalPacketsNeeded), indication === "trichomoniasis" ? `Patient + ${String(partnerTreatmentCount)} partner(s)` : "Patient only"],
        ["Terminal elimination half-life (h)", String(halfLifeHours), "Prolonged t_1/2 (~17 h) enables single-dose cure"],
        ["Administration", "Soft food sprinkle", note],
      ],
    },
  });
}

export interface SecWindowGateInput {
  hoursSinceDose: number;
  breastfeeding: "no" | "yes";
  ethanolPlanned: "no" | "yes";
}
export interface SecWindowGateResult {
  remainingLactationPumpHours: number;
  lactationVerdict: string;
  ethanolVerdict: string;
  tableData: TableData;
}
export function computeSecWindowGate(input: SecWindowGateInput): Result<SecWindowGateResult> {
  const { hoursSinceDose, breastfeeding, ethanolPlanned } = input;
  if (!Number.isFinite(hoursSinceDose) || hoursSinceDose < 0 || hoursSinceDose > 1000) {
    return { ok: false, error: "hoursSinceDose must be 0-1000." };
  }
  if (breastfeeding !== "no" && breastfeeding !== "yes") return { ok: false, error: "breastfeeding must be 'no' or 'yes'." };
  if (ethanolPlanned !== "no" && ethanolPlanned !== "yes") return { ok: false, error: "ethanolPlanned must be 'no' or 'yes'." };
  const remainingLactationPumpHours = Math.max(0, 96 - hoursSinceDose);
  const lactationVerdict = breastfeeding === "yes" && remainingLactationPumpHours > 0
    ? `PUMP & DISCARD MILK for ${remainingLactationPumpHours.toFixed(1)}h more (96h post-dose clearance window)`
    : "CLEAR (no active lactation pump-and-discard restriction)";
  const ethanolVerdict = ethanolPlanned === "yes" && hoursSinceDose < 48
    ? "CAUTION (although disulfiram-like aldehyde dehydrogenase inhibition was not observed in studies, avoid heavy ethanol during 48h acute GI window)"
    : "CLEAR (no labeled disulfiram contraindication)";
  return finiteOk({
    ok: true, remainingLactationPumpHours, lactationVerdict, ethanolVerdict,
    tableData: {
      columns: ["Secnidazole Clearance Window", "Value", "Notes"],
      rows: [
        ["Remaining 96h lactation window (h)", remainingLactationPumpHours.toFixed(1), lactationVerdict],
        ["Ethanol guidance", ethanolPlanned === "yes" ? "Ethanol planned" : "No ethanol", ethanolVerdict],
      ],
    },
  });
}

export interface SecSafetyDdiGateInput {
  nitroimidazoleAllergy: "no" | "yes";
  cockayneSyndrome: "no" | "yes";
  recurrentCandidiasisHistory: "no" | "yes";
  concomitantWarfarin: "no" | "yes";
}
export interface SecSafetyDdiGateResult {
  action: string;
  monitoringNote: string;
  tableData: TableData;
}
export function computeSecSafetyDdiGate(input: SecSafetyDdiGateInput): Result<SecSafetyDdiGateResult> {
  const { nitroimidazoleAllergy, cockayneSyndrome, recurrentCandidiasisHistory, concomitantWarfarin } = input;
  for (const [k, v] of Object.entries(input)) {
    if (v !== "no" && v !== "yes") return { ok: false, error: `${k} must be 'no' or 'yes'.` };
  }
  const contraindicated = nitroimidazoleAllergy === "yes" || cockayneSyndrome === "yes";
  const action = contraindicated
    ? "CONTRAINDICATED (nitroimidazole hypersensitivity or Cockayne syndrome severe hepatotoxicity risk)"
    : "PERMITTED WITH STANDARD COUNSELING";
  const notes: string[] = [];
  if (recurrentCandidiasisHistory === "yes") notes.push("Counsel on post-treatment vulvovaginal candidiasis (~9-10% incidence)");
  if (concomitantWarfarin === "yes") notes.push("Monitor INR closely (nitroimidazole class interaction precaution)");
  const monitoringNote = notes.length > 0 ? notes.join("; ") : "No additional monitoring flags";
  return finiteOk({
    ok: true, action, monitoringNote,
    tableData: {
      columns: ["Secnidazole Safety/DDI Gate", "Value", "Notes"],
      rows: [
        ["Action", action, "Contraindication screen"],
        ["Monitoring", monitoringNote, "Candidiasis & INR follow-up"],
      ],
    },
  });
}
