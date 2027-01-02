// Tafenoquine (Krintafel/Kozenis/Arakoda) P. vivax Radical Cure, Prophylaxis & G6PD >=70% Gate (Roadmap D4-451).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export interface TqRadicalCureInput {
  weightKg: number;
  ageYears: number;
}
export interface TqRadicalCureResult {
  singleDoseMg: number;
  formulation: string;
  tabletCount: number;
  note: string;
  tableData: TableData;
}
export function computeTqRadicalCure(input: TqRadicalCureInput): Result<TqRadicalCureResult> {
  const { weightKg, ageYears } = input;
  if (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 250) return { ok: false, error: "weightKg must be > 0 and <= 250." };
  if (!Number.isFinite(ageYears) || ageYears < 0 || ageYears > 120) return { ok: false, error: "ageYears must be 0-120." };
  if (ageYears < 2 || weightKg <= 10) {
    return { ok: false, error: "Tafenoquine radical cure is not approved for age < 2 years or weight <= 10 kg." };
  }
  let singleDoseMg: number;
  let formulation: string;
  let tabletCount: number;
  if (weightKg > 35 || ageYears >= 16) {
    singleDoseMg = 300;
    formulation = "150 mg film-coated tablets";
    tabletCount = 2;
  } else if (weightKg > 20) {
    singleDoseMg = 200;
    formulation = "50 mg dispersible pediatric tablets";
    tabletCount = 4;
  } else {
    singleDoseMg = 100;
    formulation = "50 mg dispersible pediatric tablets";
    tabletCount = 2;
  }
  const note = "Single-dose P. vivax hypnozoite radical cure co-administered ONLY with chloroquine (day 1 or 2) and taken with food. MANDATORY quantitative G6PD >= 70% normal prior to dosing.";
  return finiteOk({
    ok: true, singleDoseMg, formulation, tabletCount, note,
    tableData: {
      columns: ["Tafenoquine Radical Cure", "Value", "Notes"],
      rows: [
        ["Single oral dose (mg)", singleDoseMg.toFixed(0), `Weight ${weightKg.toFixed(1)} kg, Age ${ageYears.toFixed(1)} yr`],
        ["Tablets & formulation", `${String(tabletCount)} x ${formulation}`, "Administer with food alongside chloroquine"],
        ["G6PD requirement", "Quantitative >= 70% normal", note],
      ],
    },
  });
}

export interface TqProphylaxisInput {
  travelWeeks: number;
}
export interface TqProphylaxisResult {
  loadingMgTotal: number;
  maintenanceWeeklyDoses: number;
  terminalDoseMg: number;
  totalDoses200Mg: number;
  totalTablets100Mg: number;
  note: string;
  tableData: TableData;
}
export function computeTqProphylaxis(input: TqProphylaxisInput): Result<TqProphylaxisResult> {
  const { travelWeeks } = input;
  if (!Number.isFinite(travelWeeks) || !Number.isInteger(travelWeeks) || travelWeeks < 1 || travelWeeks > 26) {
    return { ok: false, error: "travelWeeks must be an integer 1-26 (Arakoda labeled up to 6 months)." };
  }
  const loadingMgTotal = 600; // 200 mg daily x 3 days before departure
  const maintenanceWeeklyDoses = travelWeeks;
  const terminalDoseMg = 200; // 1 dose 7 days after last maintenance dose
  const totalDoses200Mg = 3 + maintenanceWeeklyDoses + 1;
  const totalTablets100Mg = totalDoses200Mg * 2;
  const note = "Arakoda adult (>= 18 yr) malaria prophylaxis: 200 mg daily x 3 d loading, 200 mg once weekly during travel, then one 200 mg terminal dose 7 d post-departure. Quantitative G6PD >= 70% required.";
  return finiteOk({
    ok: true, loadingMgTotal, maintenanceWeeklyDoses, terminalDoseMg, totalDoses200Mg, totalTablets100Mg, note,
    tableData: {
      columns: ["Tafenoquine Prophylaxis (Arakoda)", "Value", "Notes"],
      rows: [
        ["Loading regimen (3 days pre-travel)", `${loadingMgTotal.toFixed(0)} mg (200 mg/d x 3)`, "Take with food"],
        ["Weekly maintenance + terminal doses", `${String(maintenanceWeeklyDoses)} wk + 1 terminal (200 mg)`, `Total 200 mg doses = ${String(totalDoses200Mg)}`],
        ["Total 100 mg tablets needed", String(totalTablets100Mg), note],
      ],
    },
  });
}

export interface TqG6pdGateInput {
  g6pdActivityPct: number;
  pregnantOrBreastfeedingUnknownG6pd: "no" | "yes";
  psychosisHistory: "no" | "yes";
}
export interface TqG6pdGateResult {
  action: string;
  rationale: string;
  tableData: TableData;
}
export function computeTqG6pdGate(input: TqG6pdGateInput): Result<TqG6pdGateResult> {
  const { g6pdActivityPct, pregnantOrBreastfeedingUnknownG6pd, psychosisHistory } = input;
  if (!Number.isFinite(g6pdActivityPct) || g6pdActivityPct < 0 || g6pdActivityPct > 200) {
    return { ok: false, error: "g6pdActivityPct must be 0-200%." };
  }
  if ((pregnantOrBreastfeedingUnknownG6pd !== "no" && pregnantOrBreastfeedingUnknownG6pd !== "yes") || (psychosisHistory !== "no" && psychosisHistory !== "yes")) {
    return { ok: false, error: "Flag fields must be 'no' or 'yes'." };
  }
  const flags: string[] = [];
  if (g6pdActivityPct < 70) {
    flags.push(`CONTRAINDICATED: quantitative G6PD ${g6pdActivityPct.toFixed(1)}% < 70% normal (high risk of prolonged severe hemolysis due to ~15-day half-life; qualitative RDT is insufficient)`);
  }
  if (pregnantOrBreastfeedingUnknownG6pd === "yes") {
    flags.push("CONTRAINDICATED in pregnancy or breastfeeding an infant with unknown/deficient G6PD status");
  }
  if (psychosisHistory === "yes") {
    flags.push("CONTRAINDICATED (Arakoda) / AVOID (Krintafel): history of psychotic disorders or current psychotic symptoms");
  }
  const action = flags.length > 0 ? "CONTRAINDICATED — DO NOT GIVE TAFENOQUINE" : "CLEARED FOR TAFENOQUINE";
  const rationale = flags.length > 0 ? flags.join("; ") : `Quantitative G6PD ${g6pdActivityPct.toFixed(1)}% >= 70% with no pregnancy/breastfeeding or psychiatric contraindications.`;
  return finiteOk({
    ok: true, action, rationale,
    tableData: {
      columns: ["Tafenoquine Mandatory G6PD Gate", "Value", "Notes"],
      rows: [
        ["Quantitative G6PD activity (%)", g6pdActivityPct.toFixed(1), "Strict threshold >= 70% normal (stricter than primaquine 30%)"],
        ["Action", action, rationale],
      ],
    },
  });
}
