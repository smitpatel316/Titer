// Mebendazole indication dosing, high-fat bioavailability & metronidazole SJS/TEN gate, and high-dose hepatic/neutropenia gate (Roadmap D4-427).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export type MebendazoleIndication = "enterobiasis" | "trichuriasis" | "ascariasis" | "hookworm" | "echinococcosis";

export interface MbzIndicationDoseInput {
  indication: MebendazoleIndication;
  weightKg?: number;
  tabletStrengthMg: number;
}
export interface MbzIndicationDoseResult {
  indication: MebendazoleIndication;
  dosePerAdminMg: number;
  dosesPerDay: number;
  dailyDoseMg: number;
  durationDays: number;
  cumulativeCourseMg: number;
  exactTabletsPerAdmin: number;
  nearestHalfTabletsPerAdmin: number;
  note: string;
  tableData: TableData;
}
export function computeMbzIndicationDose(input: MebendazoleIndication extends never ? never : MbzIndicationDoseInput): Result<MbzIndicationDoseResult> {
  const { indication, weightKg, tabletStrengthMg } = input;
  const valid: MebendazoleIndication[] = ["enterobiasis", "trichuriasis", "ascariasis", "hookworm", "echinococcosis"];
  if (!valid.includes(indication)) {
    return { ok: false, error: "indication must be enterobiasis, trichuriasis, ascariasis, hookworm, or echinococcosis." };
  }
  if (!Number.isFinite(tabletStrengthMg) || tabletStrengthMg <= 0) {
    return { ok: false, error: "tabletStrengthMg must be > 0." };
  }
  let dosePerAdminMg = 100;
  let dosesPerDay = 1;
  let durationDays = 1;
  let note = "Fixed 100 mg PO single dose (repeat 100 mg in 2 weeks for enterobiasis; age >= 2y)";
  if (indication === "trichuriasis" || indication === "ascariasis" || indication === "hookworm") {
    dosePerAdminMg = 100;
    dosesPerDay = 2;
    durationDays = 3;
    note = "Fixed 100 mg PO BID x 3 days (age >= 2y; weight-independent luminal regimen)";
  } else if (indication === "echinococcosis") {
    if (weightKg === undefined || !Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 250) {
      return { ok: false, error: "weightKg (> 0 and <= 250) is required for high-dose echinococcosis dosing (40-50 mg/kg/day)." };
    }
    const daily = 45 * weightKg;
    dosesPerDay = 3;
    dosePerAdminMg = daily / 3;
    durationDays = 28;
    note = "High-dose systemic echinococcosis: 45 mg/kg/day (40-50 mg/kg/day) divided TID with high-fat meals; monitor LFTs & CBC q2w";
  }
  const dailyDoseMg = dosePerAdminMg * dosesPerDay;
  const cumulativeCourseMg = dailyDoseMg * durationDays;
  const exactTabletsPerAdmin = dosePerAdminMg / tabletStrengthMg;
  const nearestHalfTabletsPerAdmin = Math.round(exactTabletsPerAdmin * 2) / 2;
  return finiteOk({
    ok: true, indication, dosePerAdminMg, dosesPerDay, dailyDoseMg, durationDays, cumulativeCourseMg, exactTabletsPerAdmin, nearestHalfTabletsPerAdmin, note,
    tableData: {
      columns: ["Mebendazole Dosing Parameter", "Value", "Notes"],
      rows: [
        ["Indication", indication, note],
        ["Dose / administration (mg)", dosePerAdminMg.toFixed(1), `${String(dosesPerDay)}x daily`],
        ["Daily dose (mg)", dailyDoseMg.toFixed(1), `Duration: ${String(durationDays)} day(s)`],
        ["Cumulative block dose (mg)", cumulativeCourseMg.toFixed(1), "Total across specified days"],
        ["Tablets / admin (exact / nearest 0.5)", `${exactTabletsPerAdmin.toFixed(2)} / ${nearestHalfTabletsPerAdmin.toFixed(1)}`, `At ${tabletStrengthMg.toFixed(0)} mg/tablet`],
      ],
    },
  });
}

export interface MbzFoodDdiGateInput {
  mealType: "fasted" | "high-fat";
  concomitantMetronidazole: "no" | "yes";
  cypModulator: "none" | "cimetidine" | "enzyme-inducer";
}
export interface MbzFoodDdiGateResult {
  relativeBioavailabilityFactor: number;
  sjsTenVerdict: string;
  ddiNote: string;
  tableData: TableData;
}
export function computeMbzFoodDdiGate(input: MbzFoodDdiGateInput): Result<MbzFoodDdiGateResult> {
  const { mealType, concomitantMetronidazole, cypModulator } = input;
  if (mealType !== "fasted" && mealType !== "high-fat") return { ok: false, error: "mealType must be 'fasted' or 'high-fat'." };
  if (concomitantMetronidazole !== "no" && concomitantMetronidazole !== "yes") return { ok: false, error: "concomitantMetronidazole must be 'no' or 'yes'." };
  if (cypModulator !== "none" && cypModulator !== "cimetidine" && cypModulator !== "enzyme-inducer") {
    return { ok: false, error: "cypModulator must be 'none', 'cimetidine', or 'enzyme-inducer'." };
  }
  const relativeBioavailabilityFactor = mealType === "high-fat" ? 6.0 : 1.0;
  const sjsTenVerdict = concomitantMetronidazole === "yes"
    ? "AVOID / CONTRAINDICATED (Stevens-Johnson syndrome / TEN risk with concomitant metronidazole)"
    : "CLEAR (no metronidazole SJS/TEN alert)";
  const ddiNote = cypModulator === "cimetidine"
    ? "Cimetidine inhibits hepatic metabolism and increases systemic mebendazole plasma concentrations."
    : cypModulator === "enzyme-inducer"
      ? "Carbamazepine/phenytoin markedly decrease systemic mebendazole exposure (risk of systemic failure)."
      : "No flagged hepatic enzyme modulator.";
  return finiteOk({
    ok: true, relativeBioavailabilityFactor, sjsTenVerdict, ddiNote,
    tableData: {
      columns: ["Mebendazole Food/DDI Gate", "Value", "Notes"],
      rows: [
        ["Relative systemic bioavailability", `${relativeBioavailabilityFactor.toFixed(1)}x`, mealType === "high-fat" ? "High-fat meal enhances absorption ~5-8x (needed for echinococcosis)" : "Fasted low systemic absorption (~5-10%)"],
        ["Metronidazole SJS/TEN gate", sjsTenVerdict, "Avoid combined high-dose therapy"],
        ["CYP / metabolic modulator", cypModulator, ddiNote],
      ],
    },
  });
}

export interface MbzHemeHepGateInput {
  altUlnMultiple: number;
  ancCellsPerUl: number;
  therapyWeeks: number;
}
export interface MbzHemeHepGateResult {
  action: string;
  monitoringCadence: string;
  altUlnMultiple: number;
  ancCellsPerUl: number;
  tableData: TableData;
}
export function computeMbzHemeHepGate(input: MbzHemeHepGateInput): Result<MbzHemeHepGateResult> {
  const { altUlnMultiple, ancCellsPerUl, therapyWeeks } = input;
  if (!Number.isFinite(altUlnMultiple) || altUlnMultiple < 0 || altUlnMultiple > 100) {
    return { ok: false, error: "altUlnMultiple must be 0-100." };
  }
  if (!Number.isFinite(ancCellsPerUl) || ancCellsPerUl < 0 || ancCellsPerUl > 50000) {
    return { ok: false, error: "ancCellsPerUl must be 0-50000." };
  }
  if (!Number.isFinite(therapyWeeks) || therapyWeeks <= 0 || therapyWeeks > 520) {
    return { ok: false, error: "therapyWeeks must be > 0 and <= 520." };
  }
  const hold = altUlnMultiple > 3 || ancCellsPerUl < 1500;
  const action = hold
    ? "HOLD / DISCONTINUE (hepatotoxicity ALT > 3x ULN or neutropenia ANC < 1500/uL)"
    : "CONTINUE WITH MONITORING";
  const monitoringCadence = therapyWeeks > 2
    ? "Check CBC with differential and hepatic transaminases every 2 weeks (prolonged high-dose course)"
    : "Short luminal course (<= 2 weeks): routine lab monitoring not required unless symptomatic";
  return finiteOk({
    ok: true, action, monitoringCadence, altUlnMultiple, ancCellsPerUl,
    tableData: {
      columns: ["Mebendazole Hepatic/Heme Gate", "Value", "Notes"],
      rows: [
        ["Action", action, monitoringCadence],
        ["ALT (x ULN)", altUlnMultiple.toFixed(2), "Hold threshold > 3.0x ULN"],
        ["ANC (cells/uL)", String(ancCellsPerUl), "Hold threshold < 1500 cells/uL"],
      ],
    },
  });
}
