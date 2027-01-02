// Fexinidazole 10-day weight-tiered oral HAT dosing, mandatory solid-meal gate, and QTcF/CSF-WBC gate (Roadmap D4-435).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export interface FexTierDoseInput {
  weightKg: number;
  ageYears: number;
}
export interface FexTierDoseResult {
  tier: string;
  loadingDailyMg: number;
  loadingDays: number;
  maintenanceDailyMg: number;
  maintenanceDays: number;
  totalTablets600Mg: number;
  cumulativeMg: number;
  note: string;
  tableData: TableData;
}
export function computeFexTierDose(input: FexTierDoseInput): Result<FexTierDoseResult> {
  const { weightKg, ageYears } = input;
  if (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 250) return { ok: false, error: "weightKg must be > 0 and <= 250." };
  if (!Number.isFinite(ageYears) || ageYears < 0 || ageYears > 120) return { ok: false, error: "ageYears must be 0-120." };
  if (ageYears < 6 || weightKg < 20) {
    return { ok: false, error: "Fexinidazole is not indicated for age < 6 years or weight < 20 kg (use pentamidine/NECT per WHO)." };
  }
  const highTier = weightKg >= 35;
  const tier = highTier ? ">= 35 kg tier (adult/adolescent)" : "20 to < 35 kg tier (pediatric >= 6y)";
  const loadingDailyMg = highTier ? 1800 : 1200;
  const loadingDays = 4;
  const maintenanceDailyMg = highTier ? 1200 : 600;
  const maintenanceDays = 6;
  const cumulativeMg = loadingDailyMg * loadingDays + maintenanceDailyMg * maintenanceDays;
  const totalTablets600Mg = cumulativeMg / 600;
  const note = "Administer once daily for 10 days WITH a solid meal (active M1/M2 metabolites require fed absorption).";
  return finiteOk({
    ok: true, tier, loadingDailyMg, loadingDays, maintenanceDailyMg, maintenanceDays, totalTablets600Mg, cumulativeMg, note,
    tableData: {
      columns: ["Fexinidazole 10-Day Oral HAT Parameter", "Value", "Notes"],
      rows: [
        ["Weight/Age tier", tier, `Weight ${weightKg.toFixed(1)} kg, age ${ageYears.toFixed(1)} y`],
        ["Loading phase (Days 1-4)", `${String(loadingDailyMg)} mg/day (${String(loadingDailyMg / 600)} tabs)`, "Once daily with food"],
        ["Maintenance phase (Days 5-10)", `${String(maintenanceDailyMg)} mg/day (${String(maintenanceDailyMg / 600)} tab(s))`, "Once daily with food"],
        ["Total 600 mg tablets / Cumulative mg", `${String(totalTablets600Mg)} tabs / ${String(cumulativeMg)} mg`, note],
      ],
    },
  });
}

export interface FexMealVomitGateInput {
  takenWithSolidMeal: "yes" | "no";
  vomitedAfterDose: "no" | "yes";
  hoursAfterDoseVomited: number;
}
export interface FexMealVomitGateResult {
  action: string;
  bioavailabilityNote: string;
  tableData: TableData;
}
export function computeFexMealVomitGate(input: FexMealVomitGateInput): Result<FexMealVomitGateResult> {
  const { takenWithSolidMeal, vomitedAfterDose, hoursAfterDoseVomited } = input;
  if (takenWithSolidMeal !== "yes" && takenWithSolidMeal !== "no") return { ok: false, error: "takenWithSolidMeal must be 'yes' or 'no'." };
  if (vomitedAfterDose !== "no" && vomitedAfterDose !== "yes") return { ok: false, error: "vomitedAfterDose must be 'no' or 'yes'." };
  if (!Number.isFinite(hoursAfterDoseVomited) || hoursAfterDoseVomited < 0 || hoursAfterDoseVomited > 24) {
    return { ok: false, error: "hoursAfterDoseVomited must be 0-24." };
  }
  const bioavailabilityNote = takenWithSolidMeal === "yes"
    ? "Adequate fed absorption (~3x higher AUC of M1/M2 active metabolites vs fasted)."
    : "SUBTHERAPEUTIC RISK: fasted administration cuts fexinidazole/M2 exposure ~60-70% — always give with a solid meal.";
  let action = takenWithSolidMeal === "yes" ? "PROCEED" : "ENSURE SOLID MEAL CO-ADMINISTRATION";
  if (vomitedAfterDose === "yes") {
    action = hoursAfterDoseVomited <= 2
      ? "DO NOT RE-DOSE SAME DAY — resume next scheduled dose tomorrow with food; if repeated vomiting occurs, switch to IV NECT"
      : "DOSE LIKELY ABSORBED (>2h post-dose) — continue scheduled regimen with antiemetic support";
    if (takenWithSolidMeal === "no") {
      action += " — WARNING: this dose was taken FASTED, so absorbed exposure may still be SUBTHERAPEUTIC (fasted administration cuts fexinidazole/M2 exposure ~60-70%); ensure all remaining doses are taken with a solid meal and monitor closely / seek specialist review.";
    }
  }
  return finiteOk({
    ok: true, action, bioavailabilityNote,
    tableData: {
      columns: ["Fexinidazole Food/Emesis Gate", "Value", "Notes"],
      rows: [
        ["Action", action, `Vomited: ${vomitedAfterDose} (${hoursAfterDoseVomited.toFixed(1)}h)`],
        ["Food effect", takenWithSolidMeal === "yes" ? "Fed" : "Fasted", bioavailabilityNote],
      ],
    },
  });
}

export interface FexQtcCsfGateInput {
  qtcfMs: number;
  csfWbcPerUl: number;
  hepaticImpairment: "no" | "yes";
}
export interface FexQtcCsfGateResult {
  action: string;
  rationale: string;
  tableData: TableData;
}
export function computeFexQtcCsfGate(input: FexQtcCsfGateInput): Result<FexQtcCsfGateResult> {
  const { qtcfMs, csfWbcPerUl, hepaticImpairment } = input;
  if (!Number.isFinite(qtcfMs) || qtcfMs < 250 || qtcfMs > 700) return { ok: false, error: "qtcfMs must be 250-700 ms." };
  if (!Number.isFinite(csfWbcPerUl) || csfWbcPerUl < 0 || csfWbcPerUl > 50000) return { ok: false, error: "csfWbcPerUl must be 0-50000." };
  if (hepaticImpairment !== "no" && hepaticImpairment !== "yes") return { ok: false, error: "hepaticImpairment must be 'no' or 'yes'." };
  const flags: string[] = [];
  if (qtcfMs >= 470) flags.push("CONTRAINDICATED: QTcF >= 470 ms (M2 metabolite prolongs QTc)");
  if (hepaticImpairment === "yes") flags.push("CONTRAINDICATED: hepatic impairment (risk of acute liver injury)");
  if (csfWbcPerUl >= 100) flags.push("SEVERE STAGE-2 (CSF WBC >= 100/uL): WHO prefers IV NECT over oral fexinidazole unless NECT unavailable");
  const action = qtcfMs >= 470 || hepaticImpairment === "yes"
    ? "CONTRAINDICATED (switch to pentamidine/NECT)"
    : csfWbcPerUl >= 100
      ? "PREFER IV NECT (severe stage-2 CSF WBC >= 100/uL)"
      : "ELIGIBLE FOR ORAL FEXINIDAZOLE";
  const rationale = flags.length > 0 ? flags.join("; ") : "QTcF < 470 ms, CSF WBC < 100/uL, and intact hepatic function.";
  return finiteOk({
    ok: true, action, rationale,
    tableData: {
      columns: ["Fexinidazole QTcF/CSF/Hepatic Gate", "Value", "Notes"],
      rows: [
        ["Action", action, rationale],
        ["QTcF (ms) / CSF WBC (/uL)", `${qtcfMs.toFixed(0)} ms / ${csfWbcPerUl.toFixed(0)} /uL`, `Hepatic impairment: ${hepaticImpairment}`],
      ],
    },
  });
}
