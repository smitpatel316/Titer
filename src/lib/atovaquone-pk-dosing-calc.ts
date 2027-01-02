// Atovaquone PCP/babesiosis suspension dosing, high-fat meal check, and DDI/LFT gate (Roadmap D4-393).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeAtqIndDose(input: { indication?: string }): Result<{ dailyMg: number; schedule: string; tableData: TableData }> {
  const ind = input?.indication ?? "pcp_tx";
  if (ind !== "pcp_tx" && ind !== "pcp_ppx" && ind !== "babesiosis") {
    return { ok: false, error: "Unknown indication: must be 'pcp_tx', 'pcp_ppx', or 'babesiosis'." };
  }
  const dailyMg = 1500;
  const schedule = ind === "pcp_ppx" ? "1500 mg (10 mL) PO once daily with food" : ind === "babesiosis" ? "750 mg (5 mL) PO q12h + azithromycin" : "750 mg (5 mL) PO q12h x 21 days (mild-moderate PCP)";
  return finiteOk({ ok: true, dailyMg, schedule, tableData: { columns: ["Atovaquone Dosing", "Value"], rows: [["Indication", ind], ["Daily total", `${String(dailyMg)} mg/day`], ["Schedule", schedule]] } });
}

export function computeAtqMealGate(input: { meal?: string }): Result<{ meal: string; relBioavail: number; guidance: string; tableData: TableData }> {
  const meal = input?.meal ?? "high_fat";
  if (meal !== "high_fat" && meal !== "fasted") {
    return { ok: false, error: "Unknown meal: must be 'high_fat' or 'fasted'." };
  }
  const relBioavail = meal === "high_fat" ? 2.0 : 1.0;
  const guidance = meal === "high_fat" ? "OPTIMAL (~2x AUC with high-fat meal)" : "SUBOPTIMAL (fasted absorption ~50% lower — take with fatty food)";
  return finiteOk({ ok: true, meal, relBioavail, guidance, tableData: { columns: ["Atovaquone Meal Check", "Value"], rows: [["Meal state", meal], ["Relative AUC", `${relBioavail.toFixed(1)}x`], ["Guidance", guidance]] } });
}

export function computeAtqDdiGate(input: { coMed?: string; altUln?: number }): Result<{ coMed: string; altUln: number; status: string; tableData: TableData }> {
  const cm = input?.coMed ?? "none";
  const alt = input?.altUln ?? 1.2;
  if (cm !== "none" && cm !== "rifampin" && cm !== "tetracycline") {
    return { ok: false, error: "Unknown coMed: must be 'none', 'rifampin', or 'tetracycline'." };
  }
  if (!Number.isFinite(alt) || alt < 0 || alt > 50) return { ok: false, error: "ALT/ULN must be finite in [0, 50]." };
  const status = cm === "rifampin" ? "AVOID (rifampin drops atovaquone levels ~50%)" : alt >= 5 ? "HOLD (hepatotoxicity ALT >= 5x ULN)" : (cm === "tetracycline" || alt >= 3) ? "CAUTION (tetracycline reduces exposure ~40% / monitor LFTs)" : "PROCEED (baseline LFTs & take with meal)";
  return finiteOk({ ok: true, coMed: cm, altUln: alt, status, tableData: { columns: ["Atovaquone DDI & LFT Gate", "Value"], rows: [["Co-medication", cm], ["ALT (x ULN)", alt.toFixed(2)], ["Status", status]] } });
}
