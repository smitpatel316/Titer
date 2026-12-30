// Rifampin 10 mg/kg / high-dose TB dosing, 2h peak TDM (8-24 µg/mL), and CYP3A4 DDI gate (Roadmap D4-375).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeRifWeightDose(input: { weightKg?: number; regimen?: string }): Result<{ doseMg: number; regimen: string; tableData: TableData }> {
  const wt = input?.weightKg ?? 60;
  const reg = input?.regimen ?? "standard";
  if (!Number.isFinite(wt) || wt < 20 || wt > 200) return { ok: false, error: "Weight must be finite in [20, 200] kg." };
  if (reg !== "standard" && reg !== "high_dose") return { ok: false, error: "Unknown regimen: must be 'standard' or 'high_dose'." };
  const raw = reg === "standard" ? wt * 10 : wt * 20;
  const cap = reg === "standard" ? 600 : 2400;
  const doseMg = Math.min(cap, Math.max(150, Math.round(raw / 150) * 150));
  return finiteOk({ ok: true, doseMg, regimen: reg, tableData: { columns: ["Rifampin Dosing", "Value"], rows: [["Weight (kg)", wt.toFixed(1)], ["Regimen", reg], ["Capsule-rounded (150 mg step)", `${doseMg} mg`]] } });
}

export function computeRifPeakTdm(input: { c2hUgMl?: number }): Result<{ c2hUgMl: number; status: string; tableData: TableData }> {
  const c2 = input?.c2hUgMl ?? 12;
  if (!Number.isFinite(c2) || c2 < 0 || c2 > 60) return { ok: false, error: "2h peak must be finite in [0, 60] µg/mL." };
  const status = c2 < 8 ? "LOW (< 8 µg/mL — check absorption / consider dose increase)" : c2 <= 24 ? "TARGET (8-24 µg/mL therapeutic peak)" : "HIGH (> 24 µg/mL — monitor hepatotoxicity)";
  return finiteOk({ ok: true, c2hUgMl: c2, status, tableData: { columns: ["Rifampin Peak TDM", "Value"], rows: [["2h Peak (µg/mL)", c2.toFixed(2)], ["Status", status]] } });
}

export function computeRifDdiGate(input: { coMed?: string }): Result<{ coMed: string; status: string; tableData: TableData }> {
  const cm = input?.coMed ?? "none";
  if (cm !== "none" && cm !== "warfarin_doac" && cm !== "protease_inhibitor") {
    return { ok: false, error: "Unknown coMed: must be 'none', 'warfarin_doac', or 'protease_inhibitor'." };
  }
  const status = cm === "protease_inhibitor" ? "CONTRAINDICATED (switch rifampin to rifabutin)" : cm === "warfarin_doac" ? "MAJOR DDI (CYP3A4/2C9 induction — avoid DOACs / close INR)" : "PROCEED (baseline LFTs & full DDI review)";
  return finiteOk({ ok: true, coMed: cm, status, tableData: { columns: ["Rifampin DDI Gate", "Value"], rows: [["Co-medication", cm], ["Status", status]] } });
}
