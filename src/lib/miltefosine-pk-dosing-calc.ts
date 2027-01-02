// Miltefosine leishmaniasis weight-tiered dosing, teratogenicity/contraception gate, and hepatic/renal gate (Roadmap D4-413).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeMltWtDose(input: { weightKg?: number }): Result<{ dailyMg: number; schedule: string; tableData: TableData }> {
  const wt = input?.weightKg ?? 55;
  if (!Number.isFinite(wt) || wt < 30 || wt > 200) return { ok: false, error: "Weight must be finite in [30, 200] kg (FDA labeled >= 30 kg)." };
  const dailyMg = wt < 45 ? 100 : 150;
  const schedule = wt < 45 ? "50 mg PO BID (100 mg/day) with food x 28 days (30-44 kg)" : "50 mg PO TID (150 mg/day) with food x 28 days (>= 45 kg)";
  return finiteOk({ ok: true, dailyMg, schedule, tableData: { columns: ["Miltefosine Dosing", "Value"], rows: [["Weight (kg)", String(wt)], ["Daily total", `${String(dailyMg)} mg/day`], ["Schedule", schedule]] } });
}

export function computeMltPregGate(input: { pregStatus?: string }): Result<{ pregStatus: string; status: string; tableData: TableData }> {
  const st = input?.pregStatus ?? "negative_contraception";
  if (st !== "negative_contraception" && st !== "negative_no_contraception" && st !== "pregnant") {
    return { ok: false, error: "Status must be 'negative_contraception', 'negative_no_contraception', or 'pregnant'." };
  }
  const status = st === "pregnant" ? "CONTRAINDICATED (FDA boxed warning: embryo-fetal toxicity)" : st === "negative_no_contraception" ? "DEFER (require effective contraception during therapy + 5 months post-therapy)" : "ELIGIBLE (maintain effective contraception during + 5 months after completion)";
  return finiteOk({ ok: true, pregStatus: st, status, tableData: { columns: ["Miltefosine Teratogenicity Gate", "Value"], rows: [["Pregnancy/contraception", st], ["Verdict", status]] } });
}

export function computeMltOrganGate(input: { altUlnRatio?: number; scrRatio?: number }): Result<{ altUlnRatio: number; scrRatio: number; status: string; tableData: TableData }> {
  const alt = input?.altUlnRatio ?? 1.1;
  const scr = input?.scrRatio ?? 1.0;
  if (!Number.isFinite(alt) || alt < 0 || alt > 50) return { ok: false, error: "ALT/ULN ratio must be finite in [0, 50]." };
  if (!Number.isFinite(scr) || scr < 0.2 || scr > 20) return { ok: false, error: "SCr/baseline ratio must be finite in [0.2, 20]." };
  const status = (alt >= 5 || scr >= 2.0) ? "HOLD MILTEFOSINE (significant hepatotoxicity or nephrotoxicity)" : (alt >= 3 || scr >= 1.5) ? "MONITOR WEEKLY LFTs & SCr CLOSELY" : "CONTINUE (weekly SCr during therapy + 4 wks post; monitor LFTs)";
  return finiteOk({ ok: true, altUlnRatio: alt, scrRatio: scr, status, tableData: { columns: ["Miltefosine Organ Gate", "Value"], rows: [["ALT (x ULN)", alt.toFixed(2)], ["SCr (x baseline)", scr.toFixed(2)], ["Status", status]] } });
}
