// Melarsoprol 10-day stage-2 T. b. rhodesiense dosing, prednisolone prophylaxis, and encephalopathy gate (Roadmap D4-445).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export interface Mel10dDoseInput {
  weightKg: number;
}
export interface Mel10dDoseResult {
  uncappedDailyMg: number;
  dailyDoseMg: number;
  capHit: boolean;
  dailyVolumeMl: number;
  durationDays: number;
  cumulativeMg: number;
  ampoules5MlNeeded: number;
  note: string;
  tableData: TableData;
}
export function computeMel10dDose(input: Mel10dDoseInput): Result<Mel10dDoseResult> {
  const { weightKg } = input;
  if (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 250) {
    return { ok: false, error: "weightKg must be > 0 and <= 250." };
  }
  const uncappedDailyMg = 2.2 * weightKg;
  const capHit = uncappedDailyMg > 180;
  const dailyDoseMg = capHit ? 180 : uncappedDailyMg;
  // Standard formulation: 3.6% w/v (36 mg/mL) in propylene glycol; 5 mL = 180 mg ampoule
  const dailyVolumeMl = dailyDoseMg / 36;
  const durationDays = 10;
  const cumulativeMg = dailyDoseMg * durationDays;
  const ampoules5MlNeeded = Math.ceil(dailyVolumeMl / 5) * durationDays;
  const note = "WHO 10-day continuous regimen (2.2 mg/kg/day IV slow push, max 180 mg = 5 mL/day) with mandatory prednisolone prophylaxis; strictly IV (propylene glycol causes severe tissue necrosis if extravasated).";
  return finiteOk({
    ok: true, uncappedDailyMg, dailyDoseMg, capHit, dailyVolumeMl, durationDays, cumulativeMg, ampoules5MlNeeded, note,
    tableData: {
      columns: ["Melarsoprol Stage-2 HAT Parameter", "Value", "Notes"],
      rows: [
        ["Daily IV dose (mg)", dailyDoseMg.toFixed(1), capHit ? `180 mg (5 mL) cap hit (uncapped ${uncappedDailyMg.toFixed(1)} mg)` : "2.2 mg/kg/day (uncapped)"],
        ["Daily 3.6% solution volume (mL)", dailyVolumeMl.toFixed(2), "36 mg/mL in propylene glycol (glass syringe / slow IV)"],
        ["Duration (days) / Cumulative (mg)", `${String(durationDays)} d / ${cumulativeMg.toFixed(1)} mg`, "10 consecutive daily doses"],
        ["5 mL (180 mg) ampoules needed", String(ampoules5MlNeeded), note],
      ],
    },
  });
}

export interface MelSteroidPlanInput {
  weightKg: number;
}
export interface MelSteroidPlanResult {
  days1To9DailyMg: number;
  day10Mg: number;
  day11Mg: number;
  day12Mg: number;
  capHit: boolean;
  note: string;
  tableData: TableData;
}
export function computeMelSteroidPlan(input: MelSteroidPlanInput): Result<MelSteroidPlanResult> {
  const { weightKg } = input;
  if (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 250) {
    return { ok: false, error: "weightKg must be > 0 and <= 250." };
  }
  const uncapped = 1 * weightKg;
  const capHit = uncapped > 40;
  const days1To9DailyMg = capHit ? 40 : uncapped;
  const day10Mg = days1To9DailyMg * 0.75;
  const day11Mg = days1To9DailyMg * 0.50;
  const day12Mg = days1To9DailyMg * 0.25;
  const note = "Mandatory oral prednisolone prophylaxis (~1 mg/kg/day, max 40 mg/day, Days 1-9 then 3-day taper) halves reactive encephalopathic syndrome mortality.";
  return finiteOk({
    ok: true, days1To9DailyMg, day10Mg, day11Mg, day12Mg, capHit, note,
    tableData: {
      columns: ["Prednisolone Prophylaxis Schedule", "Value", "Notes"],
      rows: [
        ["Days 1-9 daily oral prednisolone (mg)", days1To9DailyMg.toFixed(1), capHit ? "Capped at 40 mg/day" : "1 mg/kg/day"],
        ["Taper Days 10 / 11 / 12 (mg)", `${day10Mg.toFixed(1)} / ${day11Mg.toFixed(1)} / ${day12Mg.toFixed(1)}`, note],
      ],
    },
  });
}

export interface MelEncephGateInput {
  encephalopathySigns: "no" | "yes";
  ivExtravasationOrPhlebitis: "no" | "yes";
  g6pdDeficiencyOrHemolysis: "no" | "yes";
}
export interface MelEncephGateResult {
  action: string;
  rationale: string;
  tableData: TableData;
}
export function computeMelEncephGate(input: MelEncephGateInput): Result<MelEncephGateResult> {
  const { encephalopathySigns, ivExtravasationOrPhlebitis, g6pdDeficiencyOrHemolysis } = input;
  for (const [k, v] of Object.entries(input)) {
    if (v !== "no" && v !== "yes") return { ok: false, error: `${k} must be 'no' or 'yes'.` };
  }
  const flags: string[] = [];
  if (encephalopathySigns === "yes") flags.push("EMERGENCY STOP: reactive encephalopathic syndrome (convulsions/coma/rapid neuro deterioration) — stop melarsoprol immediately, give IV dexamethasone + anticonvulsants + ICU support");
  if (ivExtravasationOrPhlebitis === "yes") flags.push("STOP INFUSION AT SITE: severe propylene glycol tissue necrosis risk — relocate secure IV access");
  if (g6pdDeficiencyOrHemolysis === "yes") flags.push("Monitor closely for acute hemolytic anemia (G6PD deficiency / arsenical hemolysis)");
  const action = encephalopathySigns === "yes"
    ? "EMERGENCY HOLD — TREAT ENCEPHALOPATHY"
    : ivExtravasationOrPhlebitis === "yes"
      ? "RELOCATE IV ACCESS IMMEDIATELY"
      : g6pdDeficiencyOrHemolysis === "yes"
        ? "PROCEED WITH DAILY HEMOGLOBIN MONITORING"
        : "PROCEED WITH INPATIENT NEURO OBSERVATION";
  const rationale = flags.length > 0 ? flags.join("; ") : "No acute encephalopathy, extravasation, or hemolysis flags.";
  return finiteOk({
    ok: true, action, rationale,
    tableData: {
      columns: ["Melarsoprol Emergency Safety Gate", "Value", "Notes"],
      rows: [
        ["Action", action, rationale],
      ],
    },
  });
}
