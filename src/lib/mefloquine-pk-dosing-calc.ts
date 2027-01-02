// Mefloquine malaria prophylaxis/treatment dosing, neuropsychiatric contraindication gate, and QTc gate (Roadmap D4-403).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeMefIndDose(input: { indication?: string }): Result<{ saltMg: number; schedule: string; tableData: TableData }> {
  const ind = input?.indication ?? "ppx";
  if (ind !== "ppx" && ind !== "tx") return { ok: false, error: "Indication must be 'ppx' or 'tx'." };
  const saltMg = ind === "tx" ? 1250 : 250;
  const schedule = ind === "tx" ? "750 mg salt PO x1, then 500 mg salt 6-12 h later (total 1250 mg)" : "250 mg salt (228 mg base) PO once weekly (start 2 wks prior, continue 4 wks post)";
  return finiteOk({ ok: true, saltMg, schedule, tableData: { columns: ["Mefloquine Dosing", "Value"], rows: [["Indication", ind], ["Total regimen salt", `${String(saltMg)} mg`], ["Schedule", schedule]] } });
}

export function computeMefNeuroGate(input: { neuroHistory?: string }): Result<{ neuroHistory: string; status: string; tableData: TableData }> {
  const hx = input?.neuroHistory ?? "none";
  if (hx !== "none" && hx !== "mood_anxiety" && hx !== "psychosis_seizure") {
    return { ok: false, error: "Neuro history must be 'none', 'mood_anxiety', or 'psychosis_seizure'." };
  }
  const status = hx === "none" ? "ELIGIBLE (counsel on FDA boxed warning: stop if vivid dreams/anxiety/dizziness)" : "CONTRAINDICATED (FDA boxed warning — active or prior psychiatric/seizure disorder)";
  return finiteOk({ ok: true, neuroHistory: hx, status, tableData: { columns: ["Mefloquine Neuropsych Gate", "Value"], rows: [["History", hx], ["Verdict", status]] } });
}

export function computeMefQtcGate(input: { qtcMs?: number }): Result<{ qtcMs: number; status: string; tableData: TableData }> {
  const qtc = input?.qtcMs ?? 420;
  if (!Number.isFinite(qtc) || qtc < 300 || qtc > 700) return { ok: false, error: "QTc must be finite in [300, 700] ms." };
  const status = qtc >= 500 ? "CONTRAINDICATED (QTc >= 500 ms — torsades risk)" : qtc >= 470 ? "AVOID / USE ALTERNATIVE (QTc 470-499 ms)" : "PROCEED (QTc < 470 ms; avoid co-administered halofantrine/quinidine)";
  return finiteOk({ ok: true, qtcMs: qtc, status, tableData: { columns: ["Mefloquine QTc Gate", "Value"], rows: [["Baseline QTc (ms)", String(qtc)], ["Status", status]] } });
}
