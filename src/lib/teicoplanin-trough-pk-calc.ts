// Teicoplanin TDM & renal interval calculator (Roadmap D4-295).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeTeicoLoadingDose(input: { weightKg: number; mgPerKg?: number; nDoses?: number }): Result<{ perDoseMg: number; totalLoadMg: number; tableData: TableData }> {
  const w = input?.weightKg; const mpk = input?.mgPerKg ?? 12; const n = input?.nDoses ?? 3;
  if (![w, mpk, n].every(Number.isFinite) || w <= 0 || mpk <= 0 || !Number.isInteger(n) || n < 1) return { ok: false, error: "Require positive weight/dose and integer nDoses >= 1." };
  const perDoseMg = w * mpk; const totalLoadMg = perDoseMg * n;
  return finiteOk({ ok: true, perDoseMg, totalLoadMg, tableData: { columns: ["Teicoplanin Loading", "Value"], rows: [["Per Load Dose (q12h)", `${perDoseMg.toFixed(0)} mg`], [`Total Load (${n} doses)`, `${totalLoadMg.toFixed(0)} mg`]] } });
}
export function computeTeicoTroughTarget(input: { cminMgL: number; indication?: "standard" | "deep" }): Result<{ status: string; targetMin: number; tableData: TableData }> {
  const cmin = input?.cminMgL; const ind = input?.indication ?? "standard";
  // Sweep196: an indication typo must not silently use the standard
  // 15 mg/L target instead of the deep-infection 20 mg/L target.
  if (ind !== "standard" && ind !== "deep") return { ok: false, error: `Unknown indication "${String(ind)}".` };
  if (!Number.isFinite(cmin) || cmin < 0) return { ok: false, error: "Trough must be finite and >= 0 mg/L." };
  if (ind !== "standard" && ind !== "deep") return { ok: false, error: `Unknown indication "${String(ind)}".` };
  const targetMin = ind === "deep" ? 20 : 15;
  const status = cmin > 60 ? "Toxic (>60 mg/L)" : cmin >= targetMin ? "Therapeutic" : "Subtherapeutic";
  return finiteOk({ ok: true, status, targetMin, tableData: { columns: ["Teicoplanin Trough", "Value"], rows: [["Measured Cmin", `${cmin.toFixed(1)} mg/L`], ["Status", `${status} (target >=${targetMin})`]] } });
}
export function computeTeicoRenalInterval(input: { crclMlMin: number }): Result<{ interval: string; tableData: TableData }> {
  const c = input?.crclMlMin;
  if (!Number.isFinite(c) || c < 0) return { ok: false, error: "CrCl must be finite and >= 0." };
  const interval = c > 80 ? "q24h" : c >= 30 ? "q48h" : "q72h";
  return finiteOk({ ok: true, interval, tableData: { columns: ["Teicoplanin Renal Band", "Interval"], rows: [[`CrCl ${Number(c.toFixed(2))} mL/min`, interval]] } });
}
