// Ivermectin strongyloidiasis/onchocerciasis weight-based dosing, Loa loa gate, and weight/pregnancy gate (Roadmap D4-409).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeIvmWtDose(input: { weightKg?: number; indication?: string }): Result<{ doseMg: number; tablets3Mg: number; ugPerKg: number; tableData: TableData }> {
  const wt = input?.weightKg ?? 60;
  const ind = input?.indication ?? "strongyloidiasis";
  if (!Number.isFinite(wt) || wt < 15 || wt > 200) return { ok: false, error: "Weight must be finite in [15, 200] kg (>= 15 kg labeled floor)." };
  if (ind !== "strongyloidiasis" && ind !== "onchocerciasis") return { ok: false, error: "Indication must be 'strongyloidiasis' or 'onchocerciasis'." };
  const ugPerKg = ind === "strongyloidiasis" ? 200 : 150;
  const doseMg = (wt * ugPerKg) / 1000;
  const tablets3Mg = Math.max(1, Math.round(doseMg / 3));
  return finiteOk({ ok: true, doseMg, tablets3Mg, ugPerKg, tableData: { columns: ["Ivermectin Dosing", "Value"], rows: [["Weight (kg)", String(wt)], ["Indication", `${ind} (${String(ugPerKg)} µg/kg)`], ["Calculated dose", `${doseMg.toFixed(2)} mg`], ["3 mg tablets (rounded)", `${String(tablets3Mg)} tab (${String(tablets3Mg * 3)} mg)`]] } });
}

export function computeIvmLoaGate(input: { loaMfPerMl?: number }): Result<{ loaMfPerMl: number; status: string; tableData: TableData }> {
  const mf = input?.loaMfPerMl ?? 0;
  if (!Number.isFinite(mf) || mf < 0 || mf > 500000) return { ok: false, error: "Loa loa microfilariae/mL must be finite in [0, 500000]." };
  const status = mf >= 30000 ? "CONTRAINDICATED (>= 30,000 mf/mL — severe Loa loa encephalopathy risk)" : mf >= 8000 ? "HIGH RISK (8,000-29,999 mf/mL — defer/reduce burden under specialist supervision)" : "ELIGIBLE (< 8,000 mf/mL — standard monitoring)";
  return finiteOk({ ok: true, loaMfPerMl: mf, status, tableData: { columns: ["Ivermectin Loa loa Gate", "Value"], rows: [["Loa loa (mf/mL)", String(mf)], ["Verdict", status]] } });
}

export function computeIvmWtGate(input: { weightKg?: number; pregnant?: string }): Result<{ weightKg: number; pregnant: string; status: string; tableData: TableData }> {
  const wt = input?.weightKg ?? 60;
  const preg = input?.pregnant ?? "no";
  if (!Number.isFinite(wt) || wt < 3 || wt > 200) return { ok: false, error: "Weight must be finite in [3, 200] kg." };
  if (preg !== "no" && preg !== "yes") return { ok: false, error: "Pregnancy status must be 'no' or 'yes'." };
  const status = preg === "yes" ? "DEFER / AVOID IN PREGNANCY (unless life-threatening hyperinfection)" : wt < 15 ? "BELOW 15 KG FLOOR (safety not established — specialist review)" : "ELIGIBLE (>= 15 kg, non-pregnant)";
  return finiteOk({ ok: true, weightKg: wt, pregnant: preg, status, tableData: { columns: ["Ivermectin Eligibility Gate", "Value"], rows: [["Weight (kg)", String(wt)], ["Pregnant", preg], ["Verdict", status]] } });
}
