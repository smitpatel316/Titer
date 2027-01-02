// Paromomycin luminal amebiasis/giardiasis dosing, intestinal ulceration gate, and renal/ototoxicity gate (Roadmap D4-421).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computePrmWtDose(input: { weightKg?: number; mgPerKgDay?: number }): Result<{ exactDailyMg: number; tidCaps250: number; tidMg: number; deliveredDailyMg: number; deliveredMgPerKgDay: number; deliveredWarning: string; tableData: TableData }> {
  const wt = input?.weightKg ?? NaN;
  const target = input?.mgPerKgDay ?? 30;
  if (!Number.isFinite(wt) || wt < 10 || wt > 200) return { ok: false, error: "Weight must be finite in [10, 200] kg." };
  if (!Number.isFinite(target) || target < 25 || target > 35) return { ok: false, error: "Target dose must be finite in [25, 35] mg/kg/day." };
  const exactDailyMg = wt * target;
  const tidCaps250 = Math.max(1, Math.round(exactDailyMg / 3 / 250));
  const tidMg = tidCaps250 * 250;
  const deliveredDailyMg = tidMg * 3;
  const deliveredMgPerKgDay = deliveredDailyMg / wt;
  const deviationPct = (Math.abs(deliveredDailyMg - exactDailyMg) / exactDailyMg) * 100;
  const deliveredWarning = deliveredMgPerKgDay < 25 || deliveredMgPerKgDay > 35 || deviationPct > 10
    ? `WARNING: 250 mg capsule rounding delivers ${deliveredMgPerKgDay.toFixed(1)} mg/kg/day (${String(deliveredDailyMg)} mg/day), ${deviationPct.toFixed(0)}% from the exact ${exactDailyMg.toFixed(0)} mg/day target${deliveredMgPerKgDay < 25 || deliveredMgPerKgDay > 35 ? " and OUTSIDE the 25-35 mg/kg/day range" : ""} — do not assume the target dose is delivered; use an alternative formulation/schedule or specialist review.`
    : "";
  return finiteOk({ ok: true, exactDailyMg, tidCaps250, tidMg, deliveredDailyMg, deliveredMgPerKgDay, deliveredWarning, tableData: { columns: ["Paromomycin Dosing", "Value"], rows: [["Weight (kg)", wt.toFixed(1)], ["Exact daily (25-35 mg/kg/day)", `${exactDailyMg.toFixed(0)} mg/day`], ["250 mg capsules q8h (rounded)", `${String(tidCaps250)} cap (${String(tidMg)} mg) PO TID x 7 days with meals`], ["Delivered after capsule rounding", `${String(deliveredDailyMg)} mg/day (${deliveredMgPerKgDay.toFixed(1)} mg/kg/day)${deliveredWarning ? ` — ${deliveredWarning}` : " — within 25-35 mg/kg/day and 10% of exact"}`]] } });
}

export function computePrmUlcerGate(input: { bowelStatus?: string }): Result<{ bowelStatus: string; status: string; tableData: TableData }> {
  const st = input?.bowelStatus ?? "intact";
  if (st !== "intact" && st !== "ulcerated_or_ibd") return { ok: false, error: "Bowel status must be 'intact' or 'ulcerated_or_ibd'." };
  const status = st === "ulcerated_or_ibd" ? "CAUTION (ulcerated bowel increases systemic aminoglycoside absorption — monitor renal & auditory function)" : "STANDARD LUMINAL THERAPY (minimal systemic absorption across intact GI mucosa)";
  return finiteOk({ ok: true, bowelStatus: st, status, tableData: { columns: ["Paromomycin Mucosal Gate", "Value"], rows: [["GI mucosal integrity", st], ["Verdict", status]] } });
}

export function computePrmRenalGate(input: { crclMlMin?: number }): Result<{ crclMlMin: number; status: string; tableData: TableData }> {
  const crcl = input?.crclMlMin ?? 85;
  if (!Number.isFinite(crcl) || crcl < 5 || crcl > 200) return { ok: false, error: "CrCl must be finite in [5, 200] mL/min." };
  const status = crcl < 30 ? "HIGH NEPHRO/OTOTOXICITY RISK IF ABSORBED (avoid prolonged courses or mucosal ulceration)" : crcl < 60 ? "MONITOR SCr & HEARING IF ULCERATED BOWEL" : "STANDARD LUMINAL REGIMEN";
  return finiteOk({ ok: true, crclMlMin: crcl, status, tableData: { columns: ["Paromomycin Renal/Oto Gate", "Value"], rows: [["CrCl (mL/min)", crcl.toFixed(0)], ["Status", status]] } });
}
