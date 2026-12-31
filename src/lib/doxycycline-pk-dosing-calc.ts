// Doxycycline dosing, IV concentration & fAUC/MIC calculator (Roadmap D4-307).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

// Sweep198 LM4: the adult regimen is a fixed dose and does not use
// weight, so a stale/invalid weight passed by any caller must not
// reject it — the earlier fix only bypassed weight in the dialog.
// Weight is validated only for peds.
export function computeDoxyRegimen(input: { weightKg?: number; indication?: "adult" | "peds" }): Result<{ perDoseMg: number; dailyMg: number; capped: boolean; schedule: string; tableData: TableData }> {
  const ind = input?.indication ?? "adult";
  if (ind === "adult") return finiteOk({ ok: true, perDoseMg: 100, dailyMg: 200, capped: false, schedule: "100 mg q12h", tableData: { columns: ["Doxycycline Regimen", "Dose"], rows: [["Adult Standard", "100 mg PO/IV q12h (200 mg/d)"]] } });
  if (ind === "peds") {
    const w = input?.weightKg;
    if (typeof w !== "number" || !Number.isFinite(w) || w <= 0) return { ok: false, error: "Weight must be finite and > 0 kg." };
    const uncappedMg = 2.2 * w;
    const perDoseMg = Math.min(100, uncappedMg);
    const capped = uncappedMg > 100;
    const dailyMg = perDoseMg * 2;
    // LM2: disclose when the 100 mg/dose cap binds. LM3: weight-only —
    // no age floor/band is applied; say so instead of implying eligibility.
    return finiteOk({ ok: true, perDoseMg, dailyMg, capped, schedule: "2.2 mg/kg q12h (max 100 mg)", tableData: { columns: ["Doxycycline Regimen", "Dose"], rows: [["Pediatric Dose", `${perDoseMg.toFixed(1)} mg q12h (${dailyMg.toFixed(1)} mg/d)${capped ? " (capped at 100 mg/dose)" : ""}`], ["Note", "Weight-based only: no age floor/band applied — verify age eligibility against current labeling."]] } });
  }
  return { ok: false, error: `Unknown indication "${String(ind)}".` };
}

export function computeDoxyIvConc(input: { doseMg?: number; volumeMl?: number }): Result<{ concMgMl: number; withinWindow: boolean; tableData: TableData }> {
  const d = input?.doseMg ?? 100; const v = input?.volumeMl ?? 250;
  if (![d, v].every(Number.isFinite) || d <= 0 || v <= 0) return { ok: false, error: "Dose and volume must be > 0." };
  const concMgMl = d / v;
  const withinWindow = concMgMl >= 0.1 && concMgMl <= 1.0;
  return finiteOk({ ok: true, concMgMl, withinWindow, tableData: { columns: ["Doxycycline IV Conc", "Value"], rows: [["Dose", `${d} mg in ${v} mL`], ["Concentration", `${concMgMl.toFixed(2)} mg/mL (${withinWindow ? "OK 0.1-1.0" : "OUT OF RANGE"})`]] } });
}

export function computeDoxyFaucMic(input: { dailyMg?: number; micMgL?: number; clearanceLh?: number; fu?: number }): Result<{ fAuc24: number; fAucMic: number; targetMet: boolean; tableData: TableData }> {
  const d = input?.dailyMg ?? 200; const mic = input?.micMgL ?? 0.25; const cl = input?.clearanceLh ?? 2.8; const fu = input?.fu ?? 0.1;
  if (![d, mic, cl, fu].every(Number.isFinite) || d <= 0 || mic <= 0 || cl <= 0 || fu <= 0 || fu > 1) return { ok: false, error: "Require positive dose/MIC/CL and 0 < fu <= 1." };
  const fAuc24 = (d / cl) * fu;
  const fAucMic = fAuc24 / mic;
  const targetMet = fAucMic >= 25;
  return finiteOk({ ok: true, fAuc24, fAucMic, targetMet, tableData: { columns: ["Doxycycline PK/PD", "Value"], rows: [["Inputs", `Daily dose ${d} mg, CL ${cl} L/h, fu ${fu}, MIC ${mic} mg/L`], ["fAUC24 (mg·h/L)", fAuc24.toFixed(2)], ["fAUC24 / MIC", `${fAucMic.toFixed(1)} (${targetMet ? "Target >=25 met" : "Below 25"})`]] } });
}
