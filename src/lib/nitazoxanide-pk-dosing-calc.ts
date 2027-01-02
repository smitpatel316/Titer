// Nitazoxanide age-tiered antiprotozoal dosing, food co-administration check, and protein-binding DDI gate (Roadmap D4-411).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeNtzAgeDose(input: { ageYears?: number }): Result<{ doseMgQ12h: number; formulation: string; schedule: string; tableData: TableData }> {
  const age = input?.ageYears ?? 30;
  if (!Number.isFinite(age) || !Number.isInteger(age) || age < 1 || age > 120) {
    return { ok: false, error: "Age must be an integer in [1, 120] years (labeled >= 1 yr)." };
  }
  const doseMgQ12h = age <= 3 ? 100 : age <= 11 ? 200 : 500;
  const formulation = age <= 11 ? "Oral suspension (100 mg/5 mL)" : "500 mg film-coated tablet";
  const schedule = `${String(doseMgQ12h)} mg PO q12h x 3 days with food (${formulation})`;
  return finiteOk({ ok: true, doseMgQ12h, formulation, schedule, tableData: { columns: ["Nitazoxanide Dosing", "Value"], rows: [["Age (years)", String(age)], ["Dose q12h", `${String(doseMgQ12h)} mg`], ["Formulation", formulation], ["Schedule", schedule]] } });
}

export function computeNtzFoodQc(input: { withFood?: string }): Result<{ withFood: string; status: string; tableData: TableData }> {
  const wf = input?.withFood ?? "yes";
  if (wf !== "yes" && wf !== "no") return { ok: false, error: "Food status must be 'yes' or 'no'." };
  const status = wf === "yes" ? "OPTIMAL (food approximately doubles tizoxanide AUC)" : "SUBOPTIMAL (administer with food to maximize systemic/luminal exposure)";
  return finiteOk({ ok: true, withFood: wf, status, tableData: { columns: ["Nitazoxanide Food Check", "Value"], rows: [["Administered with food", wf], ["Status", status]] } });
}

export function computeNtzDdiGate(input: { highProteinDrug?: string }): Result<{ highProteinDrug: string; status: string; tableData: TableData }> {
  const drug = input?.highProteinDrug ?? "none";
  if (drug !== "none" && drug !== "warfarin" && drug !== "narrow_ti_other") {
    return { ok: false, error: "Co-medication must be 'none', 'warfarin', or 'narrow_ti_other'." };
  }
  const status = drug === "warfarin" ? "MONITOR INR CLOSELY (tizoxanide > 99.9% plasma protein bound — displacement risk)" : drug === "narrow_ti_other" ? "CAUTION & TDM (competition for plasma protein binding sites)" : "STANDARD THERAPY (check baseline hepatic/renal status if impaired)";
  return finiteOk({ ok: true, highProteinDrug: drug, status, tableData: { columns: ["Nitazoxanide Protein-Binding Gate", "Value"], rows: [["High-protein-bound co-med", drug], ["Verdict", status]] } });
}
