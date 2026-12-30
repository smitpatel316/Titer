// Azithromycin NTM daily/TIW dosing, QTc gate, and ototoxicity/GI tolerance gate (Roadmap D4-383).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeAzmNtmDose(input: { regimen?: string }): Result<{ doseMg: number; schedule: string; tableData: TableData }> {
  const reg = input?.regimen ?? "tiw";
  if (reg !== "daily" && reg !== "tiw") return { ok: false, error: "Unknown regimen: must be 'daily' or 'tiw'." };
  const doseMg = reg === "tiw" ? 500 : 250;
  const schedule = reg === "tiw" ? "500 mg TIW (nodular/bronchiectatic MAC)" : "250 mg once daily (cavitary/severe MAC)";
  return finiteOk({ ok: true, doseMg, schedule, tableData: { columns: ["Azithromycin NTM Dosing", "Value"], rows: [["Regimen", reg], ["Dose", `${doseMg} mg`], ["Schedule", schedule]] } });
}

export function computeAzmQtcGate(input: { qtcMs?: number }): Result<{ qtcMs: number; status: string; tableData: TableData }> {
  const qtc = input?.qtcMs ?? 430;
  if (!Number.isFinite(qtc) || qtc < 300 || qtc > 700) return { ok: false, error: "QTc must be finite in [300, 700] ms." };
  const status = qtc >= 500 ? "HOLD (QTc >= 500 ms — torsades risk)" : qtc >= 470 ? "CAUTION (borderline QTc — serial ECGs & K/Mg)" : "PROCEED (QTc < 470 ms)";
  return finiteOk({ ok: true, qtcMs: qtc, status, tableData: { columns: ["Azithromycin QTc Gate", "Value"], rows: [["QTc (ms)", qtc.toFixed(0)], ["Status", status]] } });
}

export function computeAzmOtoGiGate(input: { symptom?: string }): Result<{ symptom: string; status: string; tableData: TableData }> {
  const sym = input?.symptom ?? "none";
  if (sym !== "none" && sym !== "gi_mild" && sym !== "hearing_loss") {
    return { ok: false, error: "Unknown symptom: must be 'none', 'gi_mild', or 'hearing_loss'." };
  }
  const status = sym === "hearing_loss" ? "HOLD & AUDIOLOGY EVAL (macrolide ototoxicity)" : sym === "gi_mild" ? "SUPPORTIVE (take with food / consider TIW if eligible)" : "CONTINUE (monitor hearing & baseline ECG)";
  return finiteOk({ ok: true, symptom: sym, status, tableData: { columns: ["Azithromycin Safety Gate", "Value"], rows: [["Symptom", sym], ["Status", status]] } });
}
