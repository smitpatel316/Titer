// Eravacycline weight dosing, CYP3A4 inducer adjustment & IV infusion (Roadmap D4-333).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeEravaDose(input: { weightKg?: number; strongCyp3a4Inducer?: boolean }): Result<{ doseMg: number; mgPerKg: number; vials50: number; tableData: TableData }> {
  const wt = input?.weightKg ?? 70;
  if (!Number.isFinite(wt) || wt <= 0 || wt > 400) return { ok: false, error: "Weight must be finite in (0, 400] kg." };
  const mgPerKg = input?.strongCyp3a4Inducer ? 1.5 : 1;
  const doseMg = wt * mgPerKg;
  const vials50 = Math.ceil(doseMg / 50);
  return finiteOk({ ok: true, doseMg, mgPerKg, vials50, tableData: { columns: ["Eravacycline Dose", "Value"], rows: [[`${mgPerKg} mg/kg q12h`, `${doseMg.toFixed(1)} mg`], ["50 mg Vials", String(vials50)]] } });
}

export function computeEravaCypGate(input: { inducer?: "none" | "strong" }): Result<{ mgPerKg: number; note: string; tableData: TableData }> {
  const ind = input?.inducer ?? "none";
  if (ind === "strong") return finiteOk({ ok: true, mgPerKg: 1.5, note: "Increase to 1.5 mg/kg IV q12h with strong CYP3A4 inducer", tableData: { columns: ["Eravacycline CYP3A4", "Recommendation"], rows: [["Strong inducer", "1.5 mg/kg IV q12h"]] } });
  if (ind === "none") return finiteOk({ ok: true, mgPerKg: 1, note: "Standard 1 mg/kg IV q12h", tableData: { columns: ["Eravacycline CYP3A4", "Recommendation"], rows: [["No strong inducer", "1 mg/kg IV q12h"]] } });
  return { ok: false, error: `Unknown inducer "${String(ind)}".` };
}

export function computeEravaInfusion(input: { bagMl?: number; durationMin?: number }): Result<{ rateMlHr: number; tableData: TableData }> {
  const bag = input?.bagMl ?? 250;
  const min = input?.durationMin ?? 60;
  if (![bag, min].every(Number.isFinite) || bag <= 0 || min < 60) return { ok: false, error: "Require bagMl > 0 and durationMin >= 60." };
  const rateMlHr = (bag / min) * 60;
  return finiteOk({ ok: true, rateMlHr, tableData: { columns: ["Eravacycline Infusion", "Value"], rows: [["Rate", `${rateMlHr.toFixed(1)} mL/h`]] } });
}
