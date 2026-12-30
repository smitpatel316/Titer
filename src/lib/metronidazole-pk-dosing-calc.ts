// Metronidazole dosing, infusion rate & AUC/MIC calculator (Roadmap D4-305).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeMetroRegimen(input: { indication?: "anaerobic" | "cdiff" | "hepatic-c" }): Result<{ doseMg: number; intervalHr: number; dailyMg: number; tableData: TableData }> {
  const ind = input?.indication ?? "anaerobic";
  if (ind === "anaerobic") return finiteOk({ ok: true, doseMg: 500, intervalHr: 8, dailyMg: 1500, tableData: { columns: ["Metronidazole Regimen", "Value"], rows: [["Anaerobic IV/PO", "500 mg q8h (1500 mg/d)"]] } });
  if (ind === "cdiff") return finiteOk({ ok: true, doseMg: 500, intervalHr: 8, dailyMg: 1500, tableData: { columns: ["Metronidazole Regimen", "Value"], rows: [["Non-severe C. diff", "500 mg PO q8h ×10d"]] } });
  if (ind === "hepatic-c") return finiteOk({ ok: true, doseMg: 500, intervalHr: 12, dailyMg: 1000, tableData: { columns: ["Metronidazole Regimen", "Value"], rows: [["Child-Pugh C", "500 mg q12h (interval extended; 33% daily reduction — verify hepatic guidance)"]] } });
  return { ok: false, error: `Unknown indication "${String(ind)}".` };
}

export function computeMetroInfusionRate(input: { doseMg?: number; volumeMl?: number; durationMin?: number }): Result<{ rateMlHr: number; concMgMl: number; tableData: TableData }> {
  const d = input?.doseMg ?? 500; const v = input?.volumeMl ?? 100; const min = input?.durationMin ?? 60;
  if (![d, v, min].every(Number.isFinite) || d <= 0 || v <= 0 || min <= 0) return { ok: false, error: "Dose, volume, and duration must be > 0." };
  const rateMlHr = (v * 60) / min;
  const concMgMl = d / v;
  return finiteOk({ ok: true, rateMlHr, concMgMl, tableData: { columns: ["Metronidazole Infusion", "Value"], rows: [["Pump Rate", `${rateMlHr.toFixed(1)} mL/hr`], ["Concentration", `${concMgMl.toFixed(2)} mg/mL`]] } });
}

export function computeMetroAucMic(input: { dailyMg?: number; micMgL?: number; clearanceLh?: number }): Result<{ auc24: number; aucMicRatio: number; targetMet: boolean; tableData: TableData }> {
  const d = input?.dailyMg ?? 1500; const mic = input?.micMgL ?? 2; const cl = input?.clearanceLh ?? 4.5;
  if (![d, mic, cl].every(Number.isFinite) || d <= 0 || mic <= 0 || cl <= 0) return { ok: false, error: "Daily dose, MIC, and clearance must be > 0." };
  const auc24 = d / cl;
  const aucMicRatio = auc24 / mic;
  const targetMet = aucMicRatio >= 70;
  return finiteOk({ ok: true, auc24, aucMicRatio, targetMet, tableData: { columns: ["Metronidazole PK/PD", "Value"], rows: [["AUC24 (mg·h/L)", auc24.toFixed(1)], ["AUC24 / MIC", `${aucMicRatio.toFixed(1)} (${targetMet ? "Target >=70 met" : "Below 70"})`]] } });
}
