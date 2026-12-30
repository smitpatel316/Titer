// Dalbavancin ABSSSI dosing, renal adjustment & D5W infusion QC (Roadmap D4-323).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeDalbaRegimen(input: { regimen?: "single_dose" | "two_dose" }): Result<{ totalMg: number; schedule: string; tableData: TableData }> {
  const r = input?.regimen ?? "single_dose";
  if (r === "single_dose") return finiteOk({ ok: true, totalMg: 1500, schedule: "1500 mg IV × 1 dose (30 min)", tableData: { columns: ["Dalbavancin", "Regimen"], rows: [["Single-dose ABSSSI", "1500 mg IV × 1"]] } });
  if (r === "two_dose") return finiteOk({ ok: true, totalMg: 1500, schedule: "1000 mg day 1 + 500 mg day 8", tableData: { columns: ["Dalbavancin", "Regimen"], rows: [["Two-dose ABSSSI", "1000 mg D1 + 500 mg D8"]] } });
  return { ok: false, error: `Unknown regimen "${String(r)}".` };
}

export function computeDalbaRenalGate(input: { crclMlMin: number; onHemodialysis?: boolean }): Result<{ adjustedSingleMg: number; status: string; tableData: TableData }> {
  const c = input?.crclMlMin;
  if (!Number.isFinite(c) || c < 0) return { ok: false, error: "CrCl must be finite and >= 0." };
  if (input?.onHemodialysis !== undefined && typeof input.onHemodialysis !== "boolean") return { ok: false, error: "onHemodialysis must be a boolean." };
  const reduce = c < 30 && !input?.onHemodialysis;
  const adjustedSingleMg = reduce ? 1125 : 1500;
  const status = reduce ? "Reduce: 1125 mg × 1 (or 750+375 mg); no reduction if on regular HD (pass onHemodialysis)" : "Standard: 1500 mg × 1 (or 1000+500 mg)";
  return finiteOk({ ok: true, adjustedSingleMg, status, tableData: { columns: ["Dalbavancin Renal Gate", "Recommendation"], rows: [[`CrCl ${c.toFixed(0)} mL/min`, status]] } });
}

export function computeDalbaInfusion(input: { bagMl?: number; durationMin?: number }): Result<{ rateMlHr: number; diluentNote: string; tableData: TableData }> {
  const bag = input?.bagMl ?? 500;
  const min = input?.durationMin ?? 30;
  if (![bag, min].every(Number.isFinite) || bag <= 0 || min < 30) return { ok: false, error: "Require bagMl > 0 and durationMin >= 30." };
  const rateMlHr = (bag / min) * 60;
  const diluentNote = "D5W ONLY (avoid normal saline — precipitates)";
  return finiteOk({ ok: true, rateMlHr, diluentNote, tableData: { columns: ["Dalbavancin Infusion", "Value"], rows: [["Rate", `${rateMlHr.toFixed(1)} mL/h`], ["Diluent", diluentNote]] } });
}
