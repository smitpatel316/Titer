// Telavancin weight-based dosing, CrCl renal gate & 60-min IV infusion (Roadmap D4-329).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeTelaWeightDose(input: { weightKg?: number }): Result<{ doseMg: number; vials750: number; tableData: TableData }> {
  const wt = input?.weightKg ?? 75;
  if (!Number.isFinite(wt) || wt <= 0 || wt > 400) return { ok: false, error: "Weight must be finite in (0, 400] kg." };
  const doseMg = wt * 10;
  const vials750 = Math.ceil(doseMg / 750);
  return finiteOk({ ok: true, doseMg, vials750, tableData: { columns: ["Telavancin Weight Dose", "Value"], rows: [["10 mg/kg Dose", `${doseMg.toFixed(0)} mg`], ["750 mg Vials", String(vials750)]] } });
}

export function computeTelaRenalGate(input: { crclMlMin: number }): Result<{ mgPerKg: number | null; intervalHr: number | null; status: string; tableData: TableData }> {
  const c = input?.crclMlMin;
  if (!Number.isFinite(c) || c < 0) return { ok: false, error: "CrCl must be finite and >= 0." };
  let mgPerKg: number | null = null; let intervalHr: number | null = null; let status = "Avoid / insufficient data (<10 mL/min)";
  if (c > 50) { mgPerKg = 10; intervalHr = 24; status = "10 mg/kg IV q24h (CrCl >50)"; }
  else if (c >= 30) { mgPerKg = 7.5; intervalHr = 24; status = "7.5 mg/kg IV q24h (CrCl 30–50)"; }
  else if (c >= 10) { mgPerKg = 10; intervalHr = 48; status = "10 mg/kg IV q48h (CrCl 10–29)"; }
  return finiteOk({ ok: true, mgPerKg, intervalHr, status, tableData: { columns: ["Telavancin Renal Gate", "Recommendation"], rows: [[`CrCl ${c.toFixed(0)} mL/min`, status]] } });
}

export function computeTelaInfusion(input: { bagMl?: number; durationMin?: number }): Result<{ rateMlHr: number; warning: string; tableData: TableData }> {
  const bag = input?.bagMl ?? 250;
  const min = input?.durationMin ?? 60;
  if (![bag, min].every(Number.isFinite) || bag <= 0 || min <= 0) return { ok: false, error: "Require bagMl > 0 and durationMin > 0." };
  const rateMlHr = (bag / min) * 60;
  const warning = min >= 60 ? "OK (>=60 min infusion)" : "WARNING: <60 min risks infusion reaction";
  return finiteOk({ ok: true, rateMlHr, warning, tableData: { columns: ["Telavancin Infusion", "Value"], rows: [["Rate", `${rateMlHr.toFixed(1)} mL/h`], ["Safety", warning]] } });
}
