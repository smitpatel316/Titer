// Tinidazole indication-specific dosing, ethanol disulfiram-window gate, and hemodialysis/hepatic gate (Roadmap D4-425).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export type TinidazoleIndication = "giardiasis" | "trichomoniasis" | "intestinal-amebiasis" | "amebic-liver-abscess";

export interface TnzIndicationDoseInput {
  indication: TinidazoleIndication;
  patientGroup: "adult" | "pediatric";
  weightKg?: number;
  tabletStrengthMg: number;
}
export interface TnzIndicationDoseResult {
  indication: TinidazoleIndication;
  patientGroup: "adult" | "pediatric";
  dailyDoseUncappedMg: number;
  dailyDoseMg: number;
  capHit: boolean;
  durationDays: number;
  cumulativeCourseMg: number;
  exactTabletsPerDay: number;
  nearestHalfTabletsPerDay: number;
  note: string;
  tableData: TableData;
}
export function computeTnzIndicationDose(input: TnzIndicationDoseInput): Result<TnzIndicationDoseResult> {
  const { indication, patientGroup, weightKg, tabletStrengthMg } = input;
  const daysByInd: Record<TinidazoleIndication, number> = {
    "giardiasis": 1,
    "trichomoniasis": 1,
    "intestinal-amebiasis": 3,
    "amebic-liver-abscess": 5,
  };
  const durationDays = Object.hasOwn(daysByInd, indication) ? daysByInd[indication] : undefined;
  if (durationDays === undefined) {
    return { ok: false, error: "indication must be giardiasis, trichomoniasis, intestinal-amebiasis, or amebic-liver-abscess." };
  }
  if (patientGroup !== "adult" && patientGroup !== "pediatric") {
    return { ok: false, error: "patientGroup must be 'adult' or 'pediatric'." };
  }
  if (patientGroup === "pediatric" && indication === "trichomoniasis") {
    return { ok: false, error: "Pediatric trichomoniasis is NOT ESTABLISHED for tinidazole — pediatric labeling covers giardiasis/amebiasis in children > 3 years only; do not extrapolate the adult trichomoniasis dose." };
  }
  if (!Number.isFinite(tabletStrengthMg) || tabletStrengthMg <= 0) {
    return { ok: false, error: "tabletStrengthMg must be > 0." };
  }
  let dailyDoseUncappedMg = 2000;
  let dailyDoseMg = 2000;
  let capHit = false;
  let note = `Adult fixed 2000 mg PO once daily with food x ${String(durationDays)} day(s)`;
  if (patientGroup === "pediatric") {
    if (weightKg === undefined || !Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 150) {
      return { ok: false, error: "Pediatric weightKg is required (> 0 and <= 150 kg; approved for age >= 3 years)." };
    }
    dailyDoseUncappedMg = 50 * weightKg;
    capHit = dailyDoseUncappedMg > 2000;
    dailyDoseMg = capHit ? 2000 : dailyDoseUncappedMg;
    note = capHit
      ? `Pediatric (>=3y) 50 mg/kg/day capped at 2000 mg/day x ${String(durationDays)} day(s)`
      : `Pediatric (>=3y) 50 mg/kg/day uncapped x ${String(durationDays)} day(s)`;
  }
  const cumulativeCourseMg = dailyDoseMg * durationDays;
  const exactTabletsPerDay = dailyDoseMg / tabletStrengthMg;
  const nearestHalfTabletsPerDay = Math.round(exactTabletsPerDay * 2) / 2;
  return finiteOk({
    ok: true, indication, patientGroup, dailyDoseUncappedMg, dailyDoseMg, capHit, durationDays, cumulativeCourseMg, exactTabletsPerDay, nearestHalfTabletsPerDay, note,
    tableData: {
      columns: ["Tinidazole Dosing Parameter", "Value", "Notes"],
      rows: [
        ["Indication & group", `${indication} (${patientGroup})`, note],
        ["Daily dose (mg)", dailyDoseMg.toFixed(1), capHit ? `2000 mg cap hit (uncapped ${dailyDoseUncappedMg.toFixed(1)} mg)` : "Uncapped / adult fixed"],
        ["Duration (days)", String(durationDays), "Administer with food"],
        ["Cumulative course (mg)", cumulativeCourseMg.toFixed(1), "Total course dose"],
        ["Tablets / day (exact / nearest 0.5)", `${exactTabletsPerDay.toFixed(2)} / ${nearestHalfTabletsPerDay.toFixed(1)}`, `At ${tabletStrengthMg.toFixed(0)} mg/tablet`],
      ],
    },
  });
}

export interface TnzAlcoholGateInput {
  hoursSinceLastDose: number;
  ethanolPlanned: "no" | "yes";
  warfarinOrLithium: "no" | "yes";
  strongCyp3a4Inducer: "no" | "yes";
}
export interface TnzAlcoholGateResult {
  remainingAbstinenceHours: number;
  disulfiramAction: string;
  interactionNote: string;
  tableData: TableData;
}
export function computeTnzAlcoholGate(input: TnzAlcoholGateInput): Result<TnzAlcoholGateResult> {
  const { hoursSinceLastDose, ethanolPlanned, warfarinOrLithium, strongCyp3a4Inducer } = input;
  if (!Number.isFinite(hoursSinceLastDose) || hoursSinceLastDose < 0 || hoursSinceLastDose > 1000) {
    return { ok: false, error: "hoursSinceLastDose must be 0-1000." };
  }
  if (ethanolPlanned !== "no" && ethanolPlanned !== "yes") return { ok: false, error: "ethanolPlanned must be 'no' or 'yes'." };
  if (warfarinOrLithium !== "no" && warfarinOrLithium !== "yes") return { ok: false, error: "warfarinOrLithium must be 'no' or 'yes'." };
  if (strongCyp3a4Inducer !== "no" && strongCyp3a4Inducer !== "yes") return { ok: false, error: "strongCyp3a4Inducer must be 'no' or 'yes'." };
  const remainingAbstinenceHours = Math.max(0, 72 - hoursSinceLastDose);
  const disulfiramAction = remainingAbstinenceHours > 0
    ? ethanolPlanned === "yes"
      ? `AVOID ETHANOL (wait ${remainingAbstinenceHours.toFixed(1)}h more to clear 72h disulfiram window)`
      : `STILL INSIDE 72h ETHANOL WINDOW (${remainingAbstinenceHours.toFixed(1)}h remaining — abstain; no ethanol planned)`
    : "CLEAR OF 72h ETHANOL WINDOW";
  const notes: string[] = [];
  if (warfarinOrLithium === "yes") notes.push("Monitor INR / serum lithium (potentiated toxicity)");
  if (strongCyp3a4Inducer === "yes") notes.push("Strong CYP3A4 inducer accelerates tinidazole clearance");
  const interactionNote = notes.length > 0 ? notes.join("; ") : "No flagged warfarin/lithium/CYP3A4-inducer alerts";
  return finiteOk({
    ok: true, remainingAbstinenceHours, disulfiramAction, interactionNote,
    tableData: {
      columns: ["Tinidazole Disulfiram/DDI Gate", "Value", "Notes"],
      rows: [
        ["Remaining abstinence window (h)", remainingAbstinenceHours.toFixed(1), disulfiramAction],
        ["Drug interactions", interactionNote, "Label precaution check"],
      ],
    },
  });
}

export interface TnzOrganGateInput {
  onHemodialysis: "no" | "yes";
  childPugh: "A" | "B" | "C";
  scheduledDailyDoseMg: number;
}
export interface TnzOrganGateResult {
  supplementalPostHdMg: number;
  hepaticVerdict: string;
  hdVerdict: string;
  tableData: TableData;
}
export function computeTnzOrganGate(input: TnzOrganGateInput): Result<TnzOrganGateResult> {
  const { onHemodialysis, childPugh, scheduledDailyDoseMg } = input;
  if (onHemodialysis !== "no" && onHemodialysis !== "yes") return { ok: false, error: "onHemodialysis must be 'no' or 'yes'." };
  if (childPugh !== "A" && childPugh !== "B" && childPugh !== "C") return { ok: false, error: "childPugh must be 'A', 'B', or 'C'." };
  if (!Number.isFinite(scheduledDailyDoseMg) || scheduledDailyDoseMg <= 0 || scheduledDailyDoseMg > 4000) {
    return { ok: false, error: "scheduledDailyDoseMg must be > 0 and <= 4000." };
  }
  const supplementalPostHdMg = onHemodialysis === "yes" ? scheduledDailyDoseMg * 0.5 : 0;
  const hdVerdict = onHemodialysis === "yes"
    ? `Give supplemental half-dose (${supplementalPostHdMg.toFixed(0)} mg) after hemodialysis (~43% dialyzed in 6h)`
    : "No renal adjustment required (CrCl-independent)";
  const hepaticVerdict = childPugh === "C"
    ? "CAUTION (severe Child-Pugh C hepatic impairment — monitor CNS/neurotoxicity)"
    : `Standard regimen permitted (Child-Pugh ${childPugh})`;
  return finiteOk({
    ok: true, supplementalPostHdMg, hepaticVerdict, hdVerdict,
    tableData: {
      columns: ["Tinidazole Renal/Hepatic Gate", "Value", "Notes"],
      rows: [
        ["Post-HD supplemental dose (mg)", supplementalPostHdMg.toFixed(1), hdVerdict],
        ["Hepatic status", `Child-Pugh ${childPugh}`, hepaticVerdict],
      ],
    },
  });
}
