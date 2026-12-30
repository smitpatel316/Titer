// TMP-SMX dosing, renal band, and tablet calculator (Roadmap D4-303).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeTmpSmxWeightDose(input: { weightKg: number; indication?: "pjp" | "ssti" }): Result<{ dailyTmpMg: number; perDoseTmpMg: number; schedule: string; tableData: TableData }> {
  const w = input?.weightKg; const ind = input?.indication ?? "pjp";
  if (!Number.isFinite(w) || w <= 0) return { ok: false, error: "Weight must be finite and > 0 kg." };
  let dailyTmpMg = 0; let div = 3; let schedule = "q8h";
  if (ind === "pjp") { dailyTmpMg = 15 * w; div = 3; schedule = "q8h (15 mg/kg/day TMP)"; }
  else if (ind === "ssti") { dailyTmpMg = 8 * w; div = 2; schedule = "q12h (8 mg/kg/day TMP)"; }
  else return { ok: false, error: `Unknown indication "${String(ind)}".` };
  const perDoseTmpMg = dailyTmpMg / div;
  return finiteOk({ ok: true, dailyTmpMg, perDoseTmpMg, schedule, tableData: { columns: ["TMP-SMX Weight Dosing", "Value"], rows: [["Daily TMP Total", `${dailyTmpMg.toFixed(0)} mg/day`], ["Per Dose", `${perDoseTmpMg.toFixed(0)} mg ${schedule}`]] } });
}

export function computeTmpSmxRenalBand(input: { crclMlMin: number }): Result<{ doseFactorPct: number; guidance: string; tableData: TableData }> {
  const c = input?.crclMlMin;
  if (!Number.isFinite(c) || c < 0) return { ok: false, error: "CrCl must be finite and >= 0." };
  const doseFactorPct = c > 30 ? 100 : c >= 15 ? 50 : 0;
  const guidance = c > 30 ? "Full dose (100%)" : c >= 15 ? "Reduce 50%" : "Avoid or HD protocol";
  return finiteOk({ ok: true, doseFactorPct, guidance, tableData: { columns: ["TMP-SMX Renal Band", "Guidance"], rows: [[`CrCl ${c.toFixed(0)} mL/min`, guidance]] } });
}

export function computeTmpSmxTablets(input: { dailyTmpMg: number; tabletStrength?: "ds" | "ss" }): Result<{ tabletsPerDay: number; tableData: TableData }> {
  const d = input?.dailyTmpMg; const str = input?.tabletStrength ?? "ds";
  if (!Number.isFinite(d) || d <= 0) return { ok: false, error: "Daily TMP dose must be > 0 mg." };
  if (str !== "ds" && str !== "ss") return { ok: false, error: `Unknown tablet strength "${String(str)}".` };
  const perTab = str === "ds" ? 160 : 80;
  const tabletsPerDay = d / perTab;
  return finiteOk({ ok: true, tabletsPerDay, tableData: { columns: ["TMP-SMX Tablet Count", "Value"], rows: [[str === "ds" ? "DS (160/800 mg)" : "SS (80/400 mg)", `${tabletsPerDay.toFixed(1)} tabs/day`]] } });
}
