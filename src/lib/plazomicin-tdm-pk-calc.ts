// Plazomicin weight-based dosing, CrCl renal gate & trough TDM (Roadmap D4-331).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computePlazoDose(input: { weightKg?: number }): Result<{ doseMg: number; vials500: number; volumeMl: number; tableData: TableData }> {
  const wt = input?.weightKg ?? 70;
  if (!Number.isFinite(wt) || wt <= 0 || wt > 400) return { ok: false, error: "Weight must be finite in (0, 400] kg." };
  const doseMg = wt * 15;
  const volumeMl = doseMg / 50;
  const vials500 = Math.ceil(doseMg / 500);
  return finiteOk({ ok: true, doseMg, vials500, volumeMl, tableData: { columns: ["Plazomicin Dose", "Value"], rows: [["15 mg/kg Dose", `${doseMg.toFixed(0)} mg`], ["Volume (50 mg/mL)", `${volumeMl.toFixed(1)} mL`], ["500 mg Vials", String(vials500)]] } });
}

export function computePlazoRenalGate(input: { crclMlMin: number }): Result<{ mgPerKg: number | null; intervalHr: number | null; status: string; tableData: TableData }> {
  const c = input?.crclMlMin;
  if (!Number.isFinite(c) || c < 0) return { ok: false, error: "CrCl must be finite and >= 0." };
  let mgPerKg: number | null = null; let intervalHr: number | null = null; let status = "Avoid / specialist (<15 mL/min)";
  if (c >= 60) { mgPerKg = 15; intervalHr = 24; status = "15 mg/kg IV q24h (CrCl >=60)"; }
  else if (c >= 30) { mgPerKg = 10; intervalHr = 24; status = "10 mg/kg IV q24h (CrCl 30–59)"; }
  else if (c >= 15) { mgPerKg = 10; intervalHr = 48; status = "10 mg/kg IV q48h (CrCl 15–29)"; }
  return finiteOk({ ok: true, mgPerKg, intervalHr, status, tableData: { columns: ["Plazomicin Renal Gate", "Recommendation"], rows: [[`CrCl ${c.toFixed(0)} mL/min`, status]] } });
}

export function computePlazoTroughTdm(input: { troughUgMl?: number; currentIntervalHr?: number }): Result<{ newIntervalHr: number; status: string; tableData: TableData }> {
  const tr = input?.troughUgMl ?? 2.2;
  const cur = input?.currentIntervalHr ?? 24;
  if (![tr, cur].every(Number.isFinite) || tr < 0 || cur <= 0) return { ok: false, error: "Require trough >= 0 and interval > 0." };
  const extend = tr >= 3;
  const newIntervalHr = extend ? cur * 1.5 : cur;
  const status = extend ? `EXTEND to q${newIntervalHr.toFixed(0)}h (trough >=3)` : `MAINTAIN q${cur.toFixed(0)}h (trough <3)`;
  return finiteOk({ ok: true, newIntervalHr, status, tableData: { columns: ["Plazomicin Trough TDM", "Action"], rows: [[`Cmin ${tr.toFixed(2)} ug/mL`, status]] } });
}
