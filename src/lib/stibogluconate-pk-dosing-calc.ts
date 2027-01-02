// Sodium stibogluconate (SSG) pentavalent antimonial PK dosing, ECG QTc gate, and pancreatitis/hepatic gate (Roadmap D4-443).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export type SsgIndication = "cutaneous-20d" | "visceral-28d" | "mucosal-28d" | "visceral-combo-17d";

export interface SsgSbvDoseInput {
  indication: SsgIndication;
  weightKg: number;
  applyWho850MgCap: "no" | "yes";
}
export interface SsgSbvDoseResult {
  indication: SsgIndication;
  uncappedDailySbvMg: number;
  finalDailySbvMg: number;
  capHit: boolean;
  dailyVolumeMl: number;
  durationDays: number;
  cumulativeSbvMg: number;
  note: string;
  tableData: TableData;
}
export function computeSsgSbvDose(input: SsgSbvDoseInput): Result<SsgSbvDoseResult> {
  const { indication, weightKg, applyWho850MgCap } = input;
  const daysMap: Record<SsgIndication, number> = {
    "cutaneous-20d": 20,
    "visceral-28d": 28,
    "mucosal-28d": 28,
    "visceral-combo-17d": 17,
  };
  const durationDays = Object.hasOwn(daysMap, indication) ? daysMap[indication] : undefined;
  if (durationDays === undefined) return { ok: false, error: "Invalid SSG indication." };
  if (applyWho850MgCap !== "no" && applyWho850MgCap !== "yes") return { ok: false, error: "applyWho850MgCap must be 'no' or 'yes'." };
  if (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 250) return { ok: false, error: "weightKg must be > 0 and <= 250." };
  const uncappedDailySbvMg = 20 * weightKg;
  const capHit = applyWho850MgCap === "yes" && uncappedDailySbvMg > 850;
  const finalDailySbvMg = capHit ? 850 : uncappedDailySbvMg;
  // Standard formulation: 100 mg SbV per mL
  const dailyVolumeMl = finalDailySbvMg / 100;
  const cumulativeSbvMg = finalDailySbvMg * durationDays;
  const note = capHit
    ? "20 mg SbV/kg/day with legacy 850 mg/day cap applied (note: CDC/IDSA uses uncapped 20 mg SbV/kg/day to avoid underdosing >42.5 kg adults)"
    : "20 mg SbV/kg/day IV (over >=10-15 min diluted) or deep IM (100 mg SbV/mL; uncapped per CDC/IDSA)";
  return finiteOk({
    ok: true, indication, uncappedDailySbvMg, finalDailySbvMg, capHit, dailyVolumeMl, durationDays, cumulativeSbvMg, note,
    tableData: {
      columns: ["Sodium Stibogluconate Dosing Parameter", "Value", "Notes"],
      rows: [
        ["Indication", indication, note],
        ["Daily SbV dose (mg)", finalDailySbvMg.toFixed(1), capHit ? `850 mg cap applied (uncapped ${uncappedDailySbvMg.toFixed(1)} mg)` : "Uncapped 20 mg SbV/kg/day"],
        ["Daily solution volume (mL at 100 mg/mL)", dailyVolumeMl.toFixed(2), "Slow IV infusion preferred for volumes >5 mL"],
        ["Duration (days) / Cumulative SbV (mg)", `${String(durationDays)} d / ${cumulativeSbvMg.toFixed(0)} mg`, "Monitor ECG, amylase/lipase, CBC, LFTs, Cr"],
      ],
    },
  });
}

export interface SsgEcgGateInput {
  qtcMs: number;
  tWaveInversionOrStChange: "no" | "yes";
  arrhythmiaPresent: "no" | "yes";
}
export interface SsgEcgGateResult {
  action: string;
  rationale: string;
  tableData: TableData;
}
export function computeSsgEcgGate(input: SsgEcgGateInput): Result<SsgEcgGateResult> {
  const { qtcMs, tWaveInversionOrStChange, arrhythmiaPresent } = input;
  if (!Number.isFinite(qtcMs) || qtcMs < 250 || qtcMs > 700) return { ok: false, error: "qtcMs must be 250-700 ms." };
  if (tWaveInversionOrStChange !== "no" && tWaveInversionOrStChange !== "yes") return { ok: false, error: "tWaveInversionOrStChange must be 'no' or 'yes'." };
  if (arrhythmiaPresent !== "no" && arrhythmiaPresent !== "yes") return { ok: false, error: "arrhythmiaPresent must be 'no' or 'yes'." };
  if (qtcMs > 500 || arrhythmiaPresent === "yes") {
    return finiteOk({
      ok: true,
      action: "HOLD IMMEDIATELY — SWITCH TO LIPOSOMAL AMPHOTERICIN B",
      rationale: "QTc > 500 ms or ventricular arrhythmia carries high risk of sudden cardiac death from pentavalent antimonials.",
      tableData: {
        columns: ["SSG Cardiac ECG Gate", "Value", "Notes"],
        rows: [
          ["Action", "HOLD IMMEDIATELY", "QTc > 500 ms or arrhythmia"],
          ["QTc (ms)", String(qtcMs), `T-wave/ST change: ${tWaveInversionOrStChange}, Arrhythmia: ${arrhythmiaPresent}`],
        ],
      },
    });
  }
  const action = qtcMs >= 470
    ? "DAILY ECG & K+/Mg2+ CHECK (borderline QTc 470-500 ms)"
    : tWaveInversionOrStChange === "yes"
      ? "CONTINUE WITH WEEKLY ECG (isolated benign T-wave flattening/inversion common on SSG)"
      : "PROCEED WITH WEEKLY ECG MONITORING";
  const rationale = `QTc ${String(qtcMs)} ms; T-wave/ST change: ${tWaveInversionOrStChange}.`;
  return finiteOk({
    ok: true, action, rationale,
    tableData: {
      columns: ["SSG Cardiac ECG Gate", "Value", "Notes"],
      rows: [
        ["Action", action, rationale],
        ["QTc (ms)", String(qtcMs), "Hold threshold > 500 ms"],
      ],
    },
  });
}

export interface SsgPancreasGateInput {
  amylaseUlnMultiple: number;
  abdominalPainOrVomiting: "no" | "yes";
  altUlnMultiple: number;
}
export interface SsgPancreasGateResult {
  action: string;
  rationale: string;
  tableData: TableData;
}
export function computeSsgPancreasGate(input: SsgPancreasGateInput): Result<SsgPancreasGateResult> {
  const { amylaseUlnMultiple, abdominalPainOrVomiting, altUlnMultiple } = input;
  if (!Number.isFinite(amylaseUlnMultiple) || amylaseUlnMultiple < 0 || amylaseUlnMultiple > 100) return { ok: false, error: "amylaseUlnMultiple must be 0-100." };
  if (abdominalPainOrVomiting !== "no" && abdominalPainOrVomiting !== "yes") return { ok: false, error: "abdominalPainOrVomiting must be 'no' or 'yes'." };
  if (!Number.isFinite(altUlnMultiple) || altUlnMultiple < 0 || altUlnMultiple > 100) return { ok: false, error: "altUlnMultiple must be 0-100." };
  const hold = amylaseUlnMultiple >= 4 || (abdominalPainOrVomiting === "yes" && amylaseUlnMultiple >= 2) || altUlnMultiple >= 5;
  const action = hold
    ? "INTERRUPT SSG (chemical/clinical pancreatitis or ALT >= 5x ULN)"
    : amylaseUlnMultiple >= 2 || altUlnMultiple >= 3
      ? "MONITOR TWICE WEEKLY (asymptomatic biochemical elevation)"
      : "CONTINUE WITH WEEKLY LABS";
  const rationale = `Amylase ${String(amylaseUlnMultiple)}x ULN, symptoms: ${abdominalPainOrVomiting}, ALT ${String(altUlnMultiple)}x ULN.`;
  return finiteOk({
    ok: true, action, rationale,
    tableData: {
      columns: ["SSG Pancreas/Hepatic Gate", "Value", "Notes"],
      rows: [
        ["Action", action, rationale],
        ["Amylase / ALT (x ULN)", `${String(amylaseUlnMultiple)}x / ${String(altUlnMultiple)}x`, "Hold if amylase >=4x ULN, symptomatic >=2x, or ALT >=5x"],
      ],
    },
  });
}
