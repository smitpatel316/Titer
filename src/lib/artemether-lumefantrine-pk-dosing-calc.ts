// Artemether-lumefantrine WHO 6-dose malaria schedule, fatty-meal/emesis gate, and QTc/CYP3A4-inducer gate (Roadmap D4-441).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export interface AlWeightBandInput {
  weightKg: number;
}
export interface AlWeightBandResult {
  weightBand: string;
  tabletsPerDose: number;
  artemetherPerDoseMg: number;
  lumefantrinePerDoseMg: number;
  totalDoses: number;
  totalTabletsCourse: number;
  scheduleNote: string;
  tableData: TableData;
}
export function computeAlWeightBand(input: AlWeightBandInput): Result<AlWeightBandResult> {
  const { weightKg } = input;
  if (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 300) {
    return { ok: false, error: "weightKg must be > 0 and <= 300." };
  }
  if (weightKg < 5) {
    return { ok: false, error: "Weight < 5 kg: artemether-lumefantrine 20/120 mg tablet bands start at 5 kg (use specialist infant malaria dosing)." };
  }
  let tabletsPerDose = 4;
  let weightBand = ">= 35 kg";
  if (weightKg < 15) { tabletsPerDose = 1; weightBand = "5 to < 15 kg"; }
  else if (weightKg < 25) { tabletsPerDose = 2; weightBand = "15 to < 25 kg"; }
  else if (weightKg < 35) { tabletsPerDose = 3; weightBand = "25 to < 35 kg"; }

  const artemetherPerDoseMg = tabletsPerDose * 20;
  const lumefantrinePerDoseMg = tabletsPerDose * 120;
  const totalDoses = 6;
  const totalTabletsCourse = tabletsPerDose * totalDoses;
  const scheduleNote = "6-dose 3-day schedule at 0h, 8h, 24h, 36h, 48h, and 60h with fatty food or milk.";
  return finiteOk({
    ok: true, weightBand, tabletsPerDose, artemetherPerDoseMg, lumefantrinePerDoseMg, totalDoses, totalTabletsCourse, scheduleNote,
    tableData: {
      columns: ["Artemether-Lumefantrine 6-Dose Parameter", "Value", "Notes"],
      rows: [
        ["WHO weight band", weightBand, `Weight ${weightKg.toFixed(1)} kg`],
        ["Tablets / dose (20/120 mg)", String(tabletsPerDose), `${String(artemetherPerDoseMg)} mg artemether + ${String(lumefantrinePerDoseMg)} mg lumefantrine`],
        ["Total doses / tablets", `${String(totalDoses)} doses / ${String(totalTabletsCourse)} tablets`, scheduleNote],
      ],
    },
  });
}

export interface AlFoodVomitGateInput {
  takenWithFatOrMilk: "yes" | "no";
  vomitedMinutesAfterDose: number;
  didVomit: "no" | "yes";
}
export interface AlFoodVomitGateResult {
  action: string;
  lumefantrineAbsorptionNote: string;
  tableData: TableData;
}
export function computeAlFoodVomitGate(input: AlFoodVomitGateInput): Result<AlFoodVomitGateResult> {
  const { takenWithFatOrMilk, vomitedMinutesAfterDose, didVomit } = input;
  if (takenWithFatOrMilk !== "yes" && takenWithFatOrMilk !== "no") return { ok: false, error: "takenWithFatOrMilk must be 'yes' or 'no'." };
  if (didVomit !== "no" && didVomit !== "yes") return { ok: false, error: "didVomit must be 'no' or 'yes'." };
  if (!Number.isFinite(vomitedMinutesAfterDose) || vomitedMinutesAfterDose < 0 || vomitedMinutesAfterDose > 720) {
    return { ok: false, error: "vomitedMinutesAfterDose must be 0-720 min." };
  }
  const lumefantrineAbsorptionNote = takenWithFatOrMilk === "yes"
    ? "Optimal lumefantrine bioavailability (fat/milk increases lumefantrine AUC up to 16-fold)."
    : "SUBTHERAPEUTIC RISK: fasted dosing sharply lowers Day-7 lumefantrine levels and increases recrudescence.";
  let action = takenWithFatOrMilk === "yes" ? "PROCEED" : "ADMINISTER WITH MILK OR FAT-CONTAINING FOOD";
  if (didVomit === "yes") {
    action = vomitedMinutesAfterDose <= 60
      ? "REPEAT FULL DOSE IMMEDIATELY (vomited within 1 hour of administration); if unable to tolerate oral, switch to IV artesunate"
      : "DO NOT REPEAT DOSE (>60 min post-dose); continue next scheduled dose with food";
    if (takenWithFatOrMilk === "no") {
      action += " — WARNING: this dose was taken FASTED, so lumefantrine exposure may be SUBTHERAPEUTIC (fasted dosing sharply lowers Day-7 lumefantrine levels and increases recrudescence); give the repeat/remaining doses with milk or fat-containing food and monitor for recrudescence.";
    }
  }
  return finiteOk({
    ok: true, action, lumefantrineAbsorptionNote,
    tableData: {
      columns: ["AL Food/Emesis Gate", "Value", "Notes"],
      rows: [
        ["Action", action, `Vomited: ${didVomit} (${vomitedMinutesAfterDose.toFixed(0)} min)`],
        ["Fat/milk effect", takenWithFatOrMilk === "yes" ? "Fed" : "Fasted", lumefantrineAbsorptionNote],
      ],
    },
  });
}

export interface AlQtcDdiGateInput {
  strongCyp3a4Inducer: "no" | "yes";
  qtcMs: number;
  hypokalemiaOrHypomagnesemia: "no" | "yes";
}
export interface AlQtcDdiGateResult {
  action: string;
  rationale: string;
  tableData: TableData;
}
export function computeAlQtcDdiGate(input: AlQtcDdiGateInput): Result<AlQtcDdiGateResult> {
  const { strongCyp3a4Inducer, qtcMs, hypokalemiaOrHypomagnesemia } = input;
  if (strongCyp3a4Inducer !== "no" && strongCyp3a4Inducer !== "yes") return { ok: false, error: "strongCyp3a4Inducer must be 'no' or 'yes'." };
  if (hypokalemiaOrHypomagnesemia !== "no" && hypokalemiaOrHypomagnesemia !== "yes") {
    return { ok: false, error: "hypokalemiaOrHypomagnesemia must be 'no' or 'yes'." };
  }
  if (!Number.isFinite(qtcMs) || qtcMs < 250 || qtcMs > 700) return { ok: false, error: "qtcMs must be 250-700 ms." };
  const flags: string[] = [];
  if (strongCyp3a4Inducer === "yes") flags.push("CONTRAINDICATED: strong CYP3A4 inducer (rifampin/carbamazepine/phenytoin/St John's wort) collapses artemether & lumefantrine exposure");
  if (qtcMs >= 480) flags.push("AVOID / HIGH QTc RISK: QTc >= 480 ms (lumefantrine prolongs QTc)");
  if (hypokalemiaOrHypomagnesemia === "yes") flags.push("Correct K+/Mg2+ before administration to prevent torsades de pointes");
  const action = strongCyp3a4Inducer === "yes"
    ? "CONTRAINDICATED (select alternative antimalarial)"
    : qtcMs >= 480
      ? "AVOID / ECG MONITOR & ALTERNATIVE ACT"
      : hypokalemiaOrHypomagnesemia === "yes"
        ? "REPLETION REQUIRED BEFORE DOSE"
        : "PROCEED";
  const rationale = flags.length > 0 ? flags.join("; ") : "No strong CYP3A4 inducer, QTc < 480 ms, and normal electrolytes.";
  return finiteOk({
    ok: true, action, rationale,
    tableData: {
      columns: ["AL QTc/CYP3A4 Gate", "Value", "Notes"],
      rows: [
        ["Action", action, rationale],
        ["Baseline QTc (ms)", qtcMs.toFixed(0), `CYP3A4 inducer: ${strongCyp3a4Inducer}, low K+/Mg2+: ${hypokalemiaOrHypomagnesemia}`],
      ],
    },
  });
}
