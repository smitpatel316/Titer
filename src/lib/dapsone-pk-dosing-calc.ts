// Dapsone PCP dosing, G6PD screening gate, and methemoglobinemia gate (Roadmap D4-397).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeDapIndDose(input: { indication?: string }): Result<{ dailyMg: number; schedule: string; tableData: TableData }> {
  const ind = input?.indication ?? "pcp_ppx";
  if (ind !== "pcp_ppx" && ind !== "pcp_tx") return { ok: false, error: "Indication must be 'pcp_ppx' or 'pcp_tx'." };
  const dailyMg = 100;
  const schedule = ind === "pcp_tx" ? "100 mg PO daily + TMP 15 mg/kg/day (q8h) x 21 days" : "100 mg PO once daily (PCP prophylaxis)";
  return finiteOk({ ok: true, dailyMg, schedule, tableData: { columns: ["Dapsone PCP Dosing", "Value"], rows: [["Indication", ind], ["Dapsone dose", `${String(dailyMg)} mg/day`], ["Schedule", schedule]] } });
}

export function computeDapG6pdGate(input: { g6pdStatus?: string }): Result<{ g6pdStatus: string; status: string; tableData: TableData }> {
  const g6pd = input?.g6pdStatus ?? "normal";
  if (g6pd !== "normal" && g6pd !== "deficient" && g6pd !== "pending") return { ok: false, error: "G6PD status must be 'normal', 'deficient', or 'pending'." };
  const status = g6pd === "deficient" ? "CONTRAINDICATED (severe hemolytic anemia risk — use alternative)" : g6pd === "pending" ? "DEFER (obtain quantitative G6PD before starting)" : "ELIGIBLE (monitor CBC and reticulocytes)";
  return finiteOk({ ok: true, g6pdStatus: g6pd, status, tableData: { columns: ["Dapsone G6PD Gate", "Value"], rows: [["G6PD status", g6pd], ["Verdict", status]] } });
}

export function computeDapMethbGate(input: { metHbPct?: number }): Result<{ metHbPct: number; status: string; tableData: TableData }> {
  const mh = input?.metHbPct ?? 1.5;
  if (!Number.isFinite(mh) || mh < 0 || mh > 80) return { ok: false, error: "Methemoglobin % must be finite in [0, 80]." };
  const status = mh >= 10 ? "HOLD DAPSONE & TREAT (symptomatic/severe methemoglobinemia)" : mh >= 3 ? "MONITOR CLOSELY (consider cimetidine or switch agent)" : "CONTINUE (within expected baseline < 3%)";
  return finiteOk({ ok: true, metHbPct: mh, status, tableData: { columns: ["Dapsone MetHb Gate", "Value"], rows: [["Methemoglobin (%)", `${mh.toFixed(1)}%`], ["Status", status]] } });
}
