// Oritavancin ABSSSI dosing, D5W/NS infusion & fAUC/MIC QC (Roadmap D4-325).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeOritaRegimen(input: { product?: "orbactiv" | "kimyrsa" }): Result<{ doseMg: number; vials: number; bagMl: number; hours: number; diluent: string; tableData: TableData }> {
  const p = input?.product ?? "orbactiv";
  if (p === "orbactiv") {
    return finiteOk({ ok: true, doseMg: 1200, vials: 3, bagMl: 1000, hours: 3, diluent: "D5W ONLY (avoid NS — precipitates)", tableData: { columns: ["Oritavancin (Orbactiv)", "Spec"], rows: [["Dose", "1200 mg (3×400 mg vials)"], ["Infusion", "1000 mL D5W over 3 h"], ["Warning", "D5W ONLY (NS incompatible)"]] } });
  }
  if (p === "kimyrsa") {
    return finiteOk({ ok: true, doseMg: 1200, vials: 1, bagMl: 250, hours: 1, diluent: "D5W or NS", tableData: { columns: ["Oritavancin (Kimyrsa)", "Spec"], rows: [["Dose", "1200 mg (1×1200 mg vial)"], ["Infusion", "250 mL D5W or NS over 1 h"]] } });
  }
  return { ok: false, error: `Unknown product "${String(p)}".` };
}

export function computeOritaInfusion(input: { bagMl?: number; hours?: number; product?: "orbactiv" | "kimyrsa" }): Result<{ rateMlHr: number; diluentWarning: string; tableData: TableData }> {
  const p = input?.product ?? "orbactiv";
  // Sweep196: a product typo must not fall through to the Kimyrsa
  // diluent branch ("D5W or NS permitted") for an Orbactiv infusion.
  if (p !== "orbactiv" && p !== "kimyrsa") return { ok: false, error: `Unknown product "${String(p)}".` };
  const bag = input?.bagMl ?? (p === "kimyrsa" ? 250 : 1000);
  const hrs = input?.hours ?? (p === "kimyrsa" ? 1 : 3);
  if (![bag, hrs].every(Number.isFinite) || bag <= 0 || hrs <= 0) return { ok: false, error: "Require bagMl > 0 and hours > 0." };
  const rateMlHr = bag / hrs;
  const diluentWarning = p === "orbactiv" ? "D5W ONLY — do NOT dilute Orbactiv in NS" : "D5W or NS permitted for Kimyrsa";
  return finiteOk({ ok: true, rateMlHr, diluentWarning, tableData: { columns: ["Oritavancin Infusion", "Value"], rows: [["Rate", `${rateMlHr.toFixed(1)} mL/h`], ["Diluent", diluentWarning]] } });
}

export function computeOritaFaucMic(input: { fauc?: number; micMgL?: number }): Result<{ ratio: number; status: string; tableData: TableData }> {
  const fauc = input?.fauc ?? 24;
  const mic = input?.micMgL ?? 0.12;
  if (![fauc, mic].every(Number.isFinite) || fauc < 0 || mic <= 0) return { ok: false, error: "Require fAUC >= 0 and MIC > 0." };
  const ratio = fauc / mic;
  const status = ratio >= 100 ? "TARGET MET (>=100)" : "BELOW target (<100)";
  return finiteOk({ ok: true, ratio, status, tableData: { columns: ["Oritavancin fAUC/MIC", "Value"], rows: [["fAUC / MIC", ratio.toFixed(1)], ["S. aureus Target", status]] } });
}
