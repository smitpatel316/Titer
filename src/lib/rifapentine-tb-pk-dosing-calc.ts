// Rifapentine 3HP / 4-month 1200 mg TB regimen, meal check, and ALT/bilirubin gate (Roadmap D4-369).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeRpnRegimen(input: { regimen?: string; weightKg?: number }): Result<{ doseMg: number; schedule: string; tableData: TableData }> {
  const reg = input?.regimen ?? "3hp";
  const wt = input?.weightKg ?? 60;
  if (reg !== "3hp" && reg !== "daily_1200") {
    return { ok: false, error: "Unknown regimen: must be '3hp' or 'daily_1200'." };
  }
  if (!Number.isFinite(wt) || wt < 10 || wt > 200) return { ok: false, error: "Weight must be finite in [10, 200] kg (3HP bands start at 10 kg)." };
  // 3HP rifapentine is weight-banded (CDC): flat 900 mg overdoses
  // everyone under 50 kg. 4-month HPMZ 1200 mg was studied at >=40 kg.
  if (reg === "daily_1200" && wt < 40) return { ok: false, error: "4-month HPMZ rifapentine 1200 mg daily is for weight >= 40 kg." };
  const doseMg = reg === "daily_1200" ? 1200 : wt >= 50 ? 900 : wt > 32 ? 750 : wt > 25 ? 600 : wt > 14 ? 450 : 300;
  const schedule = reg === "3hp" ? `3HP: ${doseMg} mg once weekly x 12 weeks (weight band)` : "4-month HPMZ: 1200 mg once daily (>=40 kg)";
  return finiteOk({ ok: true, doseMg, schedule, tableData: { columns: ["Rifapentine Regimen", "Value"], rows: [["Regimen", reg], ["Weight (kg)", wt.toFixed(1)], ["Dose", `${doseMg} mg`], ["Schedule", schedule]] } });
}

export function computeRpnMealCheck(input: { meal?: string }): Result<{ meal: string; relBioavail: number; guidance: string; tableData: TableData }> {
  const meal = input?.meal ?? "high_fat";
  if (meal !== "high_fat" && meal !== "low_fat" && meal !== "fasted") {
    return { ok: false, error: "Unknown meal: must be 'high_fat', 'low_fat', or 'fasted'." };
  }
  // FDA label: high-fat meal raises AUC 40-50% (midpoint 1.45x);
  // low-fat/high-carb breakfast raised AUC 51% (1.51x) vs fasted.
  const relBioavail = meal === "high_fat" ? 1.45 : meal === "low_fat" ? 1.51 : 1.0;
  const guidance = meal === "fasted" ? "SUBOPTIMAL (take with food to boost AUC)" : "OPTIMAL (food-enhanced absorption)";
  return finiteOk({ ok: true, meal, relBioavail, guidance, tableData: { columns: ["Rifapentine Meal Check", "Value"], rows: [["Meal state", meal], ["Relative AUC", `${relBioavail.toFixed(2)}×`], ["Guidance", guidance]] } });
}

export function computeRpnLftGate(input: { altUln?: number; tbiliMgDl?: number }): Result<{ altUln: number; tbiliMgDl: number; status: string; tableData: TableData }> {
  const alt = input?.altUln ?? 1.2;
  const bili = input?.tbiliMgDl ?? 0.8;
  if (!Number.isFinite(alt) || alt < 0 || alt > 50) return { ok: false, error: "ALT/ULN must be finite in [0, 50]." };
  if (!Number.isFinite(bili) || bili < 0 || bili > 30) return { ok: false, error: "Total bilirubin must be finite in [0, 30] mg/dL." };
  const status = (alt >= 5 || (alt >= 3 && bili >= 2)) ? "HOLD (DILI / hepatotoxicity threshold)" : (alt >= 3 || bili >= 2) ? "MONITOR (repeat LFTs closely)" : "CONTINUE (routine LFT monitoring)";
  return finiteOk({ ok: true, altUln: alt, tbiliMgDl: bili, status, tableData: { columns: ["Rifapentine LFT Gate", "Value"], rows: [["ALT (x ULN)", alt.toFixed(2)], ["Total Bili (mg/dL)", bili.toFixed(2)], ["Status", status]] } });
}
