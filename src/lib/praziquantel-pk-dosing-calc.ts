// Praziquantel schistosomiasis weight-based dosing, CYP3A4 inducer gate, and neuro/ocular safety gate (Roadmap D4-405).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computePzqWtDose(input: { weightKg?: number; species?: string }): Result<{ totalMg: number; mgPerKg: number; schedule: string; tableData: TableData }> {
  const wt = input?.weightKg ?? 60;
  const sp = input?.species ?? "mansoni_haematobium";
  if (!Number.isFinite(wt) || wt < 10 || wt > 200) return { ok: false, error: "Weight must be finite in [10, 200] kg." };
  if (sp !== "mansoni_haematobium" && sp !== "japonicum_mekongi") {
    return { ok: false, error: "Species must be 'mansoni_haematobium' or 'japonicum_mekongi'." };
  }
  const mgPerKg = sp === "japonicum_mekongi" ? 60 : 40;
  const totalMg = wt * mgPerKg;
  const schedule = sp === "japonicum_mekongi" ? "60 mg/kg/day PO in 3 divided doses (q4-6h) x 1 day with food" : "40 mg/kg/day PO in 2 divided doses (q4-6h) x 1 day with food";
  return finiteOk({ ok: true, totalMg, mgPerKg, schedule, tableData: { columns: ["Praziquantel Dosing", "Value"], rows: [["Weight (kg)", wt.toFixed(1)], ["Species tier", sp], ["Total 1-day dose", `${totalMg.toFixed(0)} mg (${String(mgPerKg)} mg/kg)`], ["Schedule", schedule]] } });
}

export function computePzqDdiGate(input: { cypInducer?: string }): Result<{ cypInducer: string; status: string; tableData: TableData }> {
  const ddi = input?.cypInducer ?? "none";
  if (ddi !== "none" && ddi !== "rifampin" && ddi !== "anticonvulsant") {
    return { ok: false, error: "CYP3A4 inducer must be 'none', 'rifampin', or 'anticonvulsant'." };
  }
  const status = ddi === "rifampin" ? "CONTRAINDICATED (strong CYP3A4 induction — discontinue rifampin 4 wks prior)" : ddi === "anticonvulsant" ? "AVOID / SUBTHERAPEUTIC (phenytoin/carbamazepine markedly lower PZQ AUC)" : "CLEAR (administer with meal to maximize bioavailability)";
  return finiteOk({ ok: true, cypInducer: ddi, status, tableData: { columns: ["Praziquantel CYP3A4 Gate", "Value"], rows: [["Co-medication", ddi], ["Verdict", status]] } });
}

export function computePzqSafetyGate(input: { cnsStatus?: string }): Result<{ cnsStatus: string; status: string; tableData: TableData }> {
  const cns = input?.cnsStatus ?? "none";
  if (cns !== "none" && cns !== "neurocysticercosis" && cns !== "ocular") {
    return { ok: false, error: "CNS/ocular status must be 'none', 'neurocysticercosis', or 'ocular'." };
  }
  const status = cns === "ocular" ? "CONTRAINDICATED (ocular cysticercosis — parasite destruction causes irreversible eye damage)" : cns === "neurocysticercosis" ? "HOSPITALIZE & CO-ADMINISTER CORTICOSTEROIDS (seizure/edema risk)" : "STANDARD OUTPATIENT THERAPY";
  return finiteOk({ ok: true, cnsStatus: cns, status, tableData: { columns: ["Praziquantel Safety Gate", "Value"], rows: [["CNS/Ocular status", cns], ["Verdict", status]] } });
}
