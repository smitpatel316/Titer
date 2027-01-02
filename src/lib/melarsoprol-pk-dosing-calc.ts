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
        ["Daily IV dose (mg)", String(Number(dailyDoseMg.toFixed(3))), capHit ? `180 mg (5 mL) cap hit (uncapped ${uncappedDailyMg.toFixed(1)} mg)` : "2.2 mg/kg/day (uncapped; exact dose shown, one ampoule opened per day)"],
        ["Daily 3.6% solution volume (mL)", String(Number(dailyVolumeMl.toFixed(4))), "36 mg/mL in propylene glycol (glass syringe / slow IV)"],
        ["Duration (days) / Cumulative (mg)", `${String(durationDays)} d / ${String(Number(cumulativeMg.toFixed(3)))} mg`, "10 consecutive daily doses"],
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
  day13Mg: number;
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
  // Start 1-2 days BEFORE the first melarsoprol dose, continue at full dose
  // through the last (Day 10) melarsoprol dose, then taper AFTER it.
  const day10Mg = days1To9DailyMg;
  const day11Mg = days1To9DailyMg * 0.75;
  const day12Mg = days1To9DailyMg * 0.50;
  const day13Mg = days1To9DailyMg * 0.25;
  const note = "Mandatory oral prednisolone prophylaxis (~1 mg/kg/day, max 40 mg/day) starting 1-2 days before the first melarsoprol dose, continued at full dose through the last (Day 10) melarsoprol dose, then tapered over Days 11-13; halves reactive encephalopathic syndrome mortality.";
  return finiteOk({
    ok: true, days1To9DailyMg, day10Mg, day11Mg, day12Mg, day13Mg, capHit, note,
    tableData: {
      columns: ["Prednisolone Prophylaxis Schedule", "Value", "Notes"],
      rows: [
        ["Full daily oral prednisolone (mg), from 1-2 days pre-melarsoprol through Day 10", String(Number(days1To9DailyMg.toFixed(3))), capHit ? "Capped at 40 mg/day; start 1-2 days before first melarsoprol dose" : "1 mg/kg/day; start 1-2 days before first melarsoprol dose"],
        ["Taper after last dose, Days 11 / 12 / 13 (mg)", `${String(Number(day11Mg.toFixed(3)))} / ${String(Number(day12Mg.toFixed(3)))} / ${String(Number(day13Mg.toFixed(3)))}`, note],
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
  // Validate the three named fields explicitly; extra keys (e.g. an MCP
  // `mode` field) must not make this gate unreachable.
  if (encephalopathySigns !== "no" && encephalopathySigns !== "yes") return { ok: false, error: "encephalopathySigns must be 'no' or 'yes'." };
  if (ivExtravasationOrPhlebitis !== "no" && ivExtravasationOrPhlebitis !== "yes") return { ok: false, error: "ivExtravasationOrPhlebitis must be 'no' or 'yes'." };
  if (g6pdDeficiencyOrHemolysis !== "no" && g6pdDeficiencyOrHemolysis !== "yes") return { ok: false, error: "g6pdDeficiencyOrHemolysis must be 'no' or 'yes'." };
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
