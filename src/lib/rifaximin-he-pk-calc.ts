// Rifaximin TD/IBS-D/HE dosing, course tablets & fecal/MIC ratio (Roadmap D4-327).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeRifaxRegimen(input: { indication?: "td" | "ibs_d" | "he" }): Result<{ dailyMg: number; schedule: string; tableData: TableData }> {
  const ind = input?.indication ?? "he";
  if (ind === "td") return finiteOk({ ok: true, dailyMg: 600, schedule: "200 mg PO TID × 3d", tableData: { columns: ["Rifaximin", "Regimen"], rows: [["Traveler's diarrhea", "200 mg PO TID × 3d"]] } });
  if (ind === "ibs_d") return finiteOk({ ok: true, dailyMg: 1650, schedule: "550 mg PO TID × 14d", tableData: { columns: ["Rifaximin", "Regimen"], rows: [["IBS-D", "550 mg PO TID × 14d"]] } });
  if (ind === "he") return finiteOk({ ok: true, dailyMg: 1100, schedule: "550 mg PO BID (chronic)", tableData: { columns: ["Rifaximin", "Regimen"], rows: [["Hepatic encephalopathy", "550 mg PO BID"]] } });
  return { ok: false, error: `Unknown indication "${String(ind)}".` };
}

export function computeRifaxCourseTabs(input: { indication?: "td" | "ibs_d" | "he"; days?: number }): Result<{ tablets: number; tableData: TableData }> {
  const ind = input?.indication ?? "ibs_d";
  // Sweep196: an indication typo must not silently fabricate a
  // 30-day, 3-tablets/day course (the ternary else), and a
  // non-string indication must error here, not throw on toUpperCase.
  if (ind !== "td" && ind !== "ibs_d" && ind !== "he") return { ok: false, error: `Unknown indication "${String(ind)}".` };
  const defaultDays = ind === "td" ? 3 : ind === "ibs_d" ? 14 : 30;
  const d = input?.days ?? defaultDays;
  if (!Number.isFinite(d) || !Number.isInteger(d) || d < 1) return { ok: false, error: "Days must be a positive integer." };
  const perDay = ind === "he" ? 2 : 3;
  const tablets = d * perDay;
  return finiteOk({ ok: true, tablets, tableData: { columns: ["Rifaximin Tablets", "Count"], rows: [[`${ind.toUpperCase()} (${d} d)`, `${tablets} tablets`]] } });
}

export function computeRifaxFecalMic(input: { fecalConcUgG?: number; micUgMl?: number }): Result<{ ratio: number; tableData: TableData }> {
  const fec = input?.fecalConcUgG ?? 4000;
  const mic = input?.micUgMl ?? 32;
  if (![fec, mic].every(Number.isFinite) || fec < 0 || mic <= 0) return { ok: false, error: "Require fecalConc >= 0 and MIC > 0." };
  const ratio = fec / mic;
  return finiteOk({ ok: true, ratio, tableData: { columns: ["Rifaximin Fecal/MIC", "Value"], rows: [["Fecal Conc / MIC", `${ratio.toFixed(1)}×`]] } });
}
