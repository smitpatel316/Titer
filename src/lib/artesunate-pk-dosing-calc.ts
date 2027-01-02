// IV Artesunate severe malaria weight-tiered dosing, parasitemia step-down QC, and PADH gate (Roadmap D4-401).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeArtWtDose(input: { weightKg?: number }): Result<{ mgPerKg: number; doseMg: number; schedule: string; tableData: TableData }> {
  const wt = input?.weightKg ?? 70;
  if (!Number.isFinite(wt) || wt < 3 || wt > 200) return { ok: false, error: "Weight must be finite in [3, 200] kg." };
  const mgPerKg = wt < 20 ? 3.0 : 2.4;
  const doseMg = wt * mgPerKg;
  const schedule = wt < 20 ? "3.0 mg/kg IV at 0, 12, 24 h (< 20 kg WHO/CDC pediatric tier)" : "2.4 mg/kg IV at 0, 12, 24 h (>= 20 kg standard tier)";
  return finiteOk({ ok: true, mgPerKg, doseMg, schedule, tableData: { columns: ["IV Artesunate Dosing", "Value"], rows: [["Weight (kg)", String(wt)], ["Dose tier", `${mgPerKg.toFixed(1)} mg/kg`], ["Per-dose total", `${doseMg.toFixed(1)} mg IV`], ["Schedule", schedule]] } });
}

export function computeArtParaQc(input: { parasitemiaPct?: number }): Result<{ parasitemiaPct: number; status: string; tableData: TableData }> {
  const pct = input?.parasitemiaPct ?? 0.6;
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return { ok: false, error: "Parasitemia % must be finite in [0, 100]." };
  const status = pct <= 1.0 ? "ELIGIBLE FOR ORAL STEP-DOWN (<= 1% after >= 3 IV doses if tolerating PO)" : "CONTINUE IV ARTESUNATE q24h (> 1% parasitemia)";
  return finiteOk({ ok: true, parasitemiaPct: pct, status, tableData: { columns: ["Artesunate Parasitemia QC", "Value"], rows: [["Parasitemia (%)", `${pct.toFixed(2)}%`], ["Status", status]] } });
}

export function computeArtPadhGate(input: { hbDropGDl?: number }): Result<{ hbDropGDl: number; status: string; tableData: TableData }> {
  const drop = input?.hbDropGDl ?? 0.5;
  if (!Number.isFinite(drop) || drop < 0 || drop > 15) return { ok: false, error: "Hemoglobin drop must be finite in [0, 15] g/dL." };
  const status = drop >= 2.0 ? "PADH ALERT (check LDH, haptoglobin, retic, DAT; evaluate transfusion)" : drop >= 1.0 ? "REPEAT CBC/LDH IN 48-72h (watch for delayed hemolysis)" : "CONTINUE WEEKLY CBC MONITORING (days 7, 14, 21, 28)";
  return finiteOk({ ok: true, hbDropGDl: drop, status, tableData: { columns: ["Artesunate PADH Gate", "Value"], rows: [["Hb drop from nadir (g/dL)", String(drop)], ["Status", status]] } });
}
