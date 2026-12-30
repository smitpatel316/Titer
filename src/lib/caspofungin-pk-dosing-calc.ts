// Caspofungin echinocandin hepatic & BSA dosing calculator (Roadmap D4-301).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeCaspofunginAdultDose(input: { childPugh?: "A" | "B" | "C" }): Result<{ loadMg: number; maintMg: number; note: string; tableData: TableData }> {
  const cp = input?.childPugh ?? "A";
  if (cp === "A") return finiteOk({ ok: true, loadMg: 70, maintMg: 50, note: "Standard hepatic function", tableData: { columns: ["Caspofungin Adult", "Dose"], rows: [["Load / Maint q24h", "70 mg / 50 mg"], ["Child-Pugh A", "Standard"], ["Weight >80 kg (EU SmPC)", "Maint 70 mg/day — not applied above"], ["Rifampin (US label)", "Maint 70 mg/day — not applied above"], ["Other enzyme inducers", "Consider maint 70 mg/day — not applied above"]] } });
  if (cp === "B") return finiteOk({ ok: true, loadMg: 70, maintMg: 35, note: "Moderate hepatic impairment", tableData: { columns: ["Caspofungin Adult", "Dose"], rows: [["Load / Maint q24h", "70 mg / 35 mg"], ["Child-Pugh B", "Reduced maint"]] } });
  if (cp === "C") return finiteOk({ ok: true, loadMg: 70, maintMg: 35, note: "Severe hepatic impairment — monitor closely", tableData: { columns: ["Caspofungin Adult", "Dose"], rows: [["Load / Maint q24h", "70 mg / 35 mg"], ["Child-Pugh C", "Limited data; caution"]] } });
  return { ok: false, error: `Unknown Child-Pugh class "${String(cp)}".` };
}

export function computeCaspofunginPedsBsa(input: { bsaM2: number }): Result<{ loadMg: number; maintMg: number; tableData: TableData }> {
  const bsa = input?.bsaM2;
  if (!Number.isFinite(bsa) || bsa <= 0) return { ok: false, error: "BSA must be finite and > 0 m²." };
  const loadMg = Math.min(70, 70 * bsa);
  const maintMg = Math.min(70, 50 * bsa);
  return finiteOk({ ok: true, loadMg, maintMg, tableData: { columns: ["Caspofungin Pediatric BSA", "Dose"], rows: [["Day 1 Load (70 mg/m²)", `${loadMg.toFixed(1)} mg (cap 70)`], ["Maint (50 mg/m²)", `${maintMg.toFixed(1)} mg (cap 70)`]] } });
}

export function computeCaspofunginInfusion(input: { doseMg: number; volumeMl?: number; durationMin?: number }): Result<{ rateMlHr: number; concMgMl: number; tableData: TableData }> {
  const d = input?.doseMg; const v = input?.volumeMl ?? 250; const min = input?.durationMin ?? 60;
  if (![d, v, min].every(Number.isFinite) || d <= 0 || v <= 0 || min <= 0) return { ok: false, error: "Dose, volume, and duration must be > 0." };
  const rateMlHr = (v / min) * 60;
  const concMgMl = d / v;
  return finiteOk({ ok: true, rateMlHr, concMgMl, tableData: { columns: ["Caspofungin Infusion", "Value"], rows: [["Pump Rate", `${rateMlHr.toFixed(1)} mL/hr`], ["Concentration", `${concMgMl.toFixed(2)} mg/mL`]] } });
}
