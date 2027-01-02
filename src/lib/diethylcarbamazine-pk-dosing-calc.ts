// Diethylcarbamazine (DEC) filariasis dosing, Loa loa encephalopathy gate, and onchocerciasis/urinary-pH gate (Roadmap D4-437).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export type DecIndication = "lymphatic-filariasis-12d" | "lymphatic-filariasis-1d" | "tpe-21d" | "loiasis-21d";

export interface DecFilariaDoseInput {
  indication: DecIndication;
  weightKg: number;
  tabletStrengthMg: number;
}
export interface DecFilariaDoseResult {
  indication: DecIndication;
  mgPerKgDay: number;
  dailyDoseMg: number;
  durationDays: number;
  cumulativeCourseMg: number;
  exactTabletsPerDay: number;
  nearestHalfTabletsPerDay: number;
  note: string;
  tableData: TableData;
}
export function computeDecFilariaDose(input: DecFilariaDoseInput): Result<DecFilariaDoseResult> {
  const { indication, weightKg, tabletStrengthMg } = input;
  const spec: Record<DecIndication, { mgKg: number; days: number; note: string }> = {
    "lymphatic-filariasis-12d": { mgKg: 6, days: 12, note: "6 mg/kg/day divided TID x 12 days (individual clinical LF course)" },
    "lymphatic-filariasis-1d": { mgKg: 6, days: 1, note: "6 mg/kg single oral dose (MDA / single-day regimen)" },
    "tpe-21d": { mgKg: 6, days: 21, note: "Tropical pulmonary eosinophilia: 6 mg/kg/day divided TID x 21 days" },
    "loiasis-21d": { mgKg: 9, days: 21, note: "Loiasis (ONLY after ruling out Loa loa >8000 mf/mL): titration Day 1 50 mg, Day 2 150 mg, Day 3 300 mg, then 8-10 mg/kg/day TID Days 4-21; cumulative includes the titration days" },
  };
  const cfg = spec[indication];
  if (!cfg) return { ok: false, error: "Invalid DEC indication." };
  if (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 250) return { ok: false, error: "weightKg must be > 0 and <= 250." };
  if (!Number.isFinite(tabletStrengthMg) || tabletStrengthMg <= 0) return { ok: false, error: "tabletStrengthMg must be > 0." };
  const dailyDoseMg = cfg.mgKg * weightKg;
  // Loiasis cumulative reflects the Days 1-3 escalation (50 + 150 + 300 mg)
  // followed by the full daily dose on Days 4-21 (18 days).
  const cumulativeCourseMg = indication === "loiasis-21d" ? 50 + 150 + 300 + dailyDoseMg * 18 : dailyDoseMg * cfg.days;
  const exactTabletsPerDay = dailyDoseMg / tabletStrengthMg;
  const nearestHalfTabletsPerDay = Math.max(0.5, Math.round(exactTabletsPerDay * 2) / 2);
  const tabletWarning = exactTabletsPerDay < 0.25
    ? ` WARNING: exact dose is ${exactTabletsPerDay.toFixed(2)} tablets/day (< 0.25); the 0.5-tablet floor shown would overdose — verify weight/tablet strength or use an alternative formulation.`
    : "";
  return finiteOk({
    ok: true, indication, mgPerKgDay: cfg.mgKg, dailyDoseMg, durationDays: cfg.days, cumulativeCourseMg, exactTabletsPerDay, nearestHalfTabletsPerDay, note: cfg.note + tabletWarning,
    tableData: {
      columns: ["DEC Filariasis Dosing Parameter", "Value", "Notes"],
      rows: [
        ["Indication", indication, cfg.note],
        ["Daily dose (mg)", dailyDoseMg.toFixed(1), `${String(cfg.mgKg)} mg/kg/day`],
        ["Duration (days) / Cumulative (mg)", `${String(cfg.days)} d / ${cumulativeCourseMg.toFixed(1)} mg`, indication === "loiasis-21d" ? "Includes Days 1-3 titration (50 + 150 + 300 mg) then full dose Days 4-21; take after meals" : "Take after meals"],
        ["Tablets / day (exact / nearest 0.5, floor 0.5)", `${exactTabletsPerDay.toFixed(2)} / ${nearestHalfTabletsPerDay.toFixed(1)}`, `At ${tabletStrengthMg.toFixed(0)} mg/tablet${tabletWarning}`],
      ],
    },
  });
}

export interface DecLoaloaGateInput {
  loaLoaMfPerMl: number;
  centralAfricaExposure: "no" | "yes";
}
export interface DecLoaloaGateResult {
  action: string;
  encephalopathyRisk: string;
  loaLoaMfPerMl: number;
  tableData: TableData;
}
export function computeDecLoaloaGate(input: DecLoaloaGateInput): Result<DecLoaloaGateResult> {
  const { loaLoaMfPerMl, centralAfricaExposure } = input;
  if (!Number.isFinite(loaLoaMfPerMl) || loaLoaMfPerMl < 0 || loaLoaMfPerMl > 500000) {
    return { ok: false, error: "loaLoaMfPerMl must be 0-500000." };
  }
  if (centralAfricaExposure !== "no" && centralAfricaExposure !== "yes") {
    return { ok: false, error: "centralAfricaExposure must be 'no' or 'yes'." };
  }
  let action = "PROCEED (verify midday blood smear if endemic exposure)";
  let encephalopathyRisk = "LOW (<2000 mf/mL)";
  if (loaLoaMfPerMl > 8000) {
    action = "CONTRAINDICATED — DO NOT GIVE DEC (pre-treat with apheresis or albendazole 200 mg BID x21d to reduce microfilaremia first)";
    encephalopathyRisk = "CRITICAL / FATAL ENCEPHALOPATHY RISK (>8000 mf/mL)";
  } else if (loaLoaMfPerMl >= 2000) {
    action = "DEFER DEC — reduce Loa loa load with albendazole 200 mg BID x21d first or manage inpatient with steroids";
    encephalopathyRisk = "HIGH (2000-8000 mf/mL)";
  } else if (centralAfricaExposure === "yes" && loaLoaMfPerMl === 0) {
    action = "CONFIRM DAYTIME (10:00-14:00) LOA LOA SMEAR NEGATIVE BEFORE DEC";
    encephalopathyRisk = "UNVERIFIED ENDEMIC EXPOSURE";
  }
  return finiteOk({
    ok: true, action, encephalopathyRisk, loaLoaMfPerMl,
    tableData: {
      columns: ["DEC Loa loa Encephalopathy Gate", "Value", "Notes"],
      rows: [
        ["Loa loa microfilaremia (mf/mL)", loaLoaMfPerMl.toFixed(0), encephalopathyRisk],
        ["Clinical action", action, `Central/West Africa exposure: ${centralAfricaExposure}`],
      ],
    },
  });
}

export interface DecOnchoUrineGateInput {
  onchocerciasisCoInfection: "no" | "yes";
  urinePh: number;
  crclMlMin: number;
}
export interface DecOnchoUrineGateResult {
  action: string;
  halfLifeShiftNote: string;
  tableData: TableData;
}
export function computeDecOnchoUrineGate(input: DecOnchoUrineGateInput): Result<DecOnchoUrineGateResult> {
  const { onchocerciasisCoInfection, urinePh, crclMlMin } = input;
  if (onchocerciasisCoInfection !== "no" && onchocerciasisCoInfection !== "yes") {
    return { ok: false, error: "onchocerciasisCoInfection must be 'no' or 'yes'." };
  }
  if (!Number.isFinite(urinePh) || urinePh < 4 || urinePh > 9) return { ok: false, error: "urinePh must be 4.0-9.0." };
  if (!Number.isFinite(crclMlMin) || crclMlMin < 0 || crclMlMin > 300) return { ok: false, error: "crclMlMin must be 0-300." };
  const halfLifeShiftNote = urinePh >= 7.5
    ? "Alkaline urine (>=7.5) markedly prolongs DEC t_1/2 (~10-12h vs ~2-3h in acidic urine) via reduced renal excretion."
    : "Normal/acidic urine (<7.5): typical rapid renal clearance (t_1/2 ~2-4h).";
  const action = onchocerciasisCoInfection === "yes"
    ? "CONTRAINDICATED IN ONCHOCERCIASIS (severe Mazzotti reaction & permanent blindness risk — use ivermectin)"
    : crclMlMin < 30 || urinePh >= 7.5
      ? "REDUCE DOSE / MONITOR CLOSELY (renal impairment or alkaline urine slows DEC clearance)"
      : "PROCEED WITH STANDARD DEC REGIMEN";
  return finiteOk({
    ok: true, action, halfLifeShiftNote,
    tableData: {
      columns: ["DEC Oncho / Urinary-pH Gate", "Value", "Notes"],
      rows: [
        ["Action", action, `Onchocerciasis: ${onchocerciasisCoInfection}, CrCl: ${crclMlMin.toFixed(0)} mL/min`],
        ["Urine pH", urinePh.toFixed(1), halfLifeShiftNote],
      ],
    },
  });
}
