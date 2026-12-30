// Ethambutol & pyrazinamide TB TDM calculator (Roadmap D4-287).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeEmbC2hrCheck(input: { c2hrMgL: number; crclMlMin?: number }): Result<{ status: string; renalFlag: boolean; tableData: TableData }> {
  const c2 = input?.c2hrMgL; const crcl = input?.crclMlMin ?? 80;
  if (!Number.isFinite(c2) || c2 < 0 || !Number.isFinite(crcl) || crcl < 0) return { ok: false, error: "Level and CrCl must be finite and >= 0." };
  const status = c2 < 2 ? "Low (<2 mg/L)" : c2 <= 6 ? "Therapeutic (2-6 mg/L)" : "High (>6 mg/L)";
  const renalFlag = crcl < 30;
  const tableData: TableData = { columns: ["Ethambutol 2-hr TDM", "Value"], rows: [["Status", status], ["Renal Flag", renalFlag ? "CrCl <30: 3x/wk dosing" : "Standard daily"]] };
  return finiteOk({ ok: true, status, renalFlag, tableData });
}

export function computePzaC2hrCheck(input: { c2hrMgL: number }): Result<{ status: string; tableData: TableData }> {
  const c2 = input?.c2hrMgL;
  if (!Number.isFinite(c2) || c2 < 0) return { ok: false, error: "PZA 2-hr level must be finite and >= 0." };
  const status = c2 < 20 ? "Low (<20 mg/L)" : c2 <= 50 ? "Therapeutic (20-50 mg/L)" : "High (>50 mg/L)";
  const tableData: TableData = { columns: ["Pyrazinamide 2-hr TDM", "Value"], rows: [["Measured C2h", `${c2.toFixed(1)} mg/L`], ["Status", status]] };
  return finiteOk({ ok: true, status, tableData });
}

export function computeEmbPzaWeightDose(input: { weightKg: number }): Result<{ embMg: number; pzaMg: number; tableData: TableData }> {
  const w = input?.weightKg;
  if (!Number.isFinite(w) || w < 40) return { ok: false, error: "Adult weight band requires weightKg >= 40 kg (bands start at 40-55 kg; below that use mg/kg dosing)." };
  const [embMg, pzaMg] = w < 56 ? [800, 1000] : w <= 75 ? [1200, 1500] : [1600, 2000];
  const tableData: TableData = { columns: ["TB EMB/PZA Weight Band", "Daily Dose"], rows: [["Ethambutol (EMB)", `${embMg} mg`], ["Pyrazinamide (PZA)", `${pzaMg} mg`]] };
  return finiteOk({ ok: true, embMg, pzaMg, tableData });
}
