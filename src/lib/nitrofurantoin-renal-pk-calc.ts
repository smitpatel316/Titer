// Nitrofurantoin dosing, renal CrCl gate & urine/MIC calculator (Roadmap D4-319).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeNitroRegimen(input: { formulation?: "macrobid" | "macrodantin" }): Result<{ dailyMg: number; schedule: string; tableData: TableData }> {
  const f = input?.formulation ?? "macrobid";
  if (f === "macrobid") return finiteOk({ ok: true, dailyMg: 200, schedule: "100 mg PO q12h × 5d", tableData: { columns: ["Nitrofurantoin", "Regimen"], rows: [["Macrobid (monohydrate/macrocrystals)", "100 mg q12h × 5d"]] } });
  if (f === "macrodantin") return finiteOk({ ok: true, dailyMg: 200, schedule: "50 mg PO q6h × 5d", tableData: { columns: ["Nitrofurantoin", "Regimen"], rows: [["Macrodantin (macrocrystals)", "50 mg q6h × 5d"]] } });
  return { ok: false, error: `Unknown formulation "${String(f)}".` };
}

export function computeNitroCrclGate(input: { crclMlMin: number }): Result<{ allowed: boolean; status: string; tableData: TableData }> {
  const c = input?.crclMlMin;
  if (!Number.isFinite(c) || c < 0) return { ok: false, error: "CrCl must be finite and >= 0." };
  const allowed = c >= 30;
  const status = allowed ? "OK (>=30 mL/min)" : "Avoid (<30 mL/min)";
  return finiteOk({ ok: true, allowed, status, tableData: { columns: ["Nitrofurantoin Renal Gate", "Status"], rows: [[`CrCl ${c.toFixed(0)} mL/min`, status]] } });
}

export function computeNitroUrineMic(input: { urineConcMgL?: number; micMgL?: number }): Result<{ ratio: number; tableData: TableData }> {
  const u = input?.urineConcMgL ?? 150; const m = input?.micMgL ?? 16;
  if (![u, m].every(Number.isFinite) || u < 0 || m <= 0) return { ok: false, error: "Require urineConc >= 0 and MIC > 0." };
  const ratio = u / m;
  return finiteOk({ ok: true, ratio, tableData: { columns: ["Nitrofurantoin Urine/MIC", "Value"], rows: [["Urine Conc / MIC", `${ratio.toFixed(2)}×`]] } });
}
