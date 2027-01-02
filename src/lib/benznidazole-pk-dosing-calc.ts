// Benznidazole Chagas disease weight-based dosing, dermatologic/neuropathy toxicity gate, and alcohol/disulfiram gate (Roadmap D4-415).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeBnzWtDose(input: { weightKg?: number; mgPerKgDay?: number }): Result<{ dailyMg: number; bidMg: number; capHit: boolean; deliveredMgPerKg: number; warning: string; tableData: TableData }> {
  const wt = input?.weightKg ?? NaN;
  const target = input?.mgPerKgDay ?? 5;
  if (!Number.isFinite(wt) || wt < 10 || wt > 200) return { ok: false, error: "Weight must be finite in [10, 200] kg." };
  if (!Number.isFinite(target) || target < 5 || target > 8) return { ok: false, error: "Target dose must be finite in [5, 8] mg/kg/day." };
  const rawDaily = wt * target;
  const capHit = rawDaily > 400;
  const dailyMg = Math.min(400, rawDaily);
  const bidMg = dailyMg / 2;
  const deliveredMgPerKg = dailyMg / wt;
  const warning = deliveredMgPerKg < 5
    ? `WARNING: the 400 mg cap delivers only ${deliveredMgPerKg.toFixed(2)} mg/kg/day, BELOW the 5 mg/kg/day floor (target ${target.toFixed(1)} mg/kg/day) — specialist review; efficacy at this delivered dose is not established.`
    : "";
  return finiteOk({ ok: true, dailyMg, bidMg, capHit, deliveredMgPerKg, warning, tableData: { columns: ["Benznidazole Dosing", "Value"], rows: [["Weight (kg)", wt.toFixed(1)], ["Target (mg/kg/day)", target.toFixed(1)], ["Daily total (cap 400 mg)", `${dailyMg.toFixed(0)} mg/day${capHit ? " (400 mg adult cap reached)" : ""}`], ["Delivered (mg/kg/day)", `${deliveredMgPerKg.toFixed(2)} mg/kg/day${warning ? ` — ${warning}` : ""}`], ["Divided q12h x 60 days", `${bidMg.toFixed(0)} mg PO BID`]] } });
}

export function computeBnzToxGate(input: { toxGrade?: string }): Result<{ toxGrade: string; status: string; tableData: TableData }> {
  const g = input?.toxGrade ?? "none";
  if (g !== "none" && g !== "mild_rash" && g !== "severe_rash_or_neuropathy") {
    return { ok: false, error: "Toxicity grade must be 'none', 'mild_rash', or 'severe_rash_or_neuropathy'." };
  }
  const status = g === "severe_rash_or_neuropathy" ? "DISCONTINUE IMMEDIATELY (severe exfoliative dermatitis, DRESS/SJS, or peripheral neuropathy)" : g === "mild_rash" ? "SUPPORTIVE CARE & CLOSE FOLLOW-UP (antihistamines/topical steroid; stop if fever/mucosal)" : "CONTINUE (monitor CBC every 2 wks, skin & neuropathy symptoms)";
  return finiteOk({ ok: true, toxGrade: g, status, tableData: { columns: ["Benznidazole Toxicity Gate", "Value"], rows: [["Adverse event", g], ["Verdict", status]] } });
}

export function computeBnzEtohGate(input: { alcoholOrDisulfiram?: string }): Result<{ alcoholOrDisulfiram: string; status: string; tableData: TableData }> {
  const exp = input?.alcoholOrDisulfiram ?? "no";
  if (exp !== "no" && exp !== "yes") return { ok: false, error: "Exposure must be 'no' or 'yes'." };
  const status = exp === "yes" ? "CONTRAINDICATED (disulfiram-like reaction with alcohol; acute psychosis risk with disulfiram within 2 wks)" : "CLEAR (counsel strict alcohol avoidance during therapy + 3 days post)";
  return finiteOk({ ok: true, alcoholOrDisulfiram: exp, status, tableData: { columns: ["Benznidazole Alcohol/Disulfiram Gate", "Value"], rows: [["Alcohol or recent disulfiram", exp], ["Verdict", status]] } });
}
