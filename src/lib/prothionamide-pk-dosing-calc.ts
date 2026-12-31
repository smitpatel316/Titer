// Prothionamide 15-20 mg/kg MDR-TB dosing, 250 mg tablet course, and GI/LFT/TSH gate (Roadmap D4-351).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeProWeightDose(input: { weightKg?: number; mgPerKg?: number }): Result<{ dailyMg: number; tabs250: number; roundedMg: number; roundedWarning: string | null; tableData: TableData }> {
  const w = input?.weightKg ?? 60;
  const dose = input?.mgPerKg ?? 15;
  if (!Number.isFinite(w) || w < 20 || w > 200) return { ok: false, error: "Weight must be finite in [20, 200] kg." };
  if (!Number.isFinite(dose) || dose < 15 || dose > 20) return { ok: false, error: "Target dose must be in [15, 20] mg/kg/day." };
  const dailyMg = Math.min(1000, w * dose);
  const tabs250 = Math.max(1, Math.round(dailyMg / 250));
  // Sweep197: whole 250 mg units rarely equal the target; disclose
  // the actual rounded dose and flag when it leaves the stated
  // 15-20 mg/kg range (e.g. 20 kg x 15 mg/kg = 300 mg target but
  // 1 tablet = 250 mg = 12.5 mg/kg).
  const roundedMg = tabs250 * 250;
  const roundedMgPerKg = roundedMg / w;
  const roundedWarning = roundedMgPerKg < 15 || roundedMgPerKg > 20
    ? `Whole-unit dose ${roundedMg} mg = ${roundedMgPerKg.toFixed(1)} mg/kg, outside 15-20 mg/kg; adjust per clinician/TDM.`
    : null;
  return finiteOk({ ok: true, dailyMg, tabs250, roundedMg, roundedWarning, tableData: { columns: ["Prothionamide Dosing", "Value"], rows: [["Weight (kg)", w.toFixed(1)], ["Target daily dose", `${dailyMg.toFixed(0)} mg/day (max 1000)`], ["250 mg tablets", `${tabs250} tabs/day`], ["Whole-unit dose", `${roundedMg} mg (${roundedMgPerKg.toFixed(1)} mg/kg)`], ["Rounding check", roundedWarning ?? "Whole-unit dose within stated mg/kg range"]] } });
}

export function computeProTabCourse(input: { dailyMg?: number; days?: number }): Result<{ totalTabs: number; tableData: TableData }> {
  const mg = input?.dailyMg ?? 750;
  const days = input?.days ?? 180;
  if (!Number.isFinite(mg) || mg < 250 || mg > 1000) return { ok: false, error: "dailyMg must be in [250, 1000] mg." };
  if (!Number.isFinite(days) || !Number.isInteger(days) || days < 1 || days > 730) return { ok: false, error: "days must be integer in [1, 730]." };
  // Whole tablets per day at the finalized (nearest-250 mg) dose,
  // matching the Weight Dose tab's tabs250: ceil here made supply
  // disagree with the displayed regimen (525 mg target -> Tabs=2
  // on Weight Dose but 3/day supply). Was fractional before
  // sweep197 (300 mg x 180 d gave 216 tabs).
  const tabsPerDay = Math.max(1, Math.round(mg / 250));
  const totalTabs = tabsPerDay * days;
  return finiteOk({ ok: true, totalTabs, tableData: { columns: ["Prothionamide Supply", "Value"], rows: [["Daily dose (mg)", mg.toFixed(0)], ["Finalized whole-unit dose", `${tabsPerDay * 250} mg/day (${tabsPerDay} x 250 mg, nearest whole tablet as on Weight Dose tab)`], ["Course (days)", String(days)], ["250 mg tablets", String(totalTabs)]] } });
}

export function computeProSafetyGate(input: { altUln?: number; tshMiul?: number }): Result<{ altUln: number; tshMiul: number; status: string; tableData: TableData }> {
  const alt = input?.altUln ?? 1.2;
  const tsh = input?.tshMiul ?? 3.0;
  if (!Number.isFinite(alt) || alt < 0 || alt > 50) return { ok: false, error: "ALT/ULN must be finite in [0, 50]." };
  if (!Number.isFinite(tsh) || tsh < 0 || tsh > 200) return { ok: false, error: "TSH must be finite in [0, 200] mIU/L." };
  const status = alt >= 5 ? "HOLD (ALT >=5x ULN hepatotoxicity)" : (alt >= 3 || tsh > 10) ? "MONITOR (GI/LFT/TSH review)" : "CONTINUE (routine monitoring)";
  return finiteOk({ ok: true, altUln: alt, tshMiul: tsh, status, tableData: { columns: ["Prothionamide Safety Gate", "Value"], rows: [["ALT (x ULN)", alt.toFixed(2)], ["TSH (mIU/L)", tsh.toFixed(2)], ["Status", status]] } });
}
