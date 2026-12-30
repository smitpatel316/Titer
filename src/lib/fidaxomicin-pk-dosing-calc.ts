// Fidaxomicin C. diff regimen, tablet count & fecal/MIC calculator (Roadmap D4-317).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeFidaxoRegimen(input: { regimen?: "standard" | "extended" }): Result<{ totalTabs: number; schedule: string; tableData: TableData }> {
  const r = input?.regimen ?? "standard";
  if (r === "standard") return finiteOk({ ok: true, totalTabs: 20, schedule: "200 mg PO q12h × 10d", tableData: { columns: ["Fidaxomicin Regimen", "Value"], rows: [["Standard", "200 mg PO q12h × 10d (20 tabs)"]] } });
  if (r === "extended") return finiteOk({ ok: true, totalTabs: 20, schedule: "200 mg q12h ×5d, then q48h ×20d", tableData: { columns: ["Fidaxomicin Regimen", "Value"], rows: [["Extended-Pulsed", "200 mg q12h ×5d + q48h ×20d (20 tabs)"]] } });
  return { ok: false, error: `Unknown regimen "${String(r)}".` };
}

export function computeFidaxoCourseTabs(input: { days?: number; dosesPerDay?: number; mgPerDose?: number }): Result<{ totalTabs: number; tableData: TableData }> {
  const d = input?.days ?? 10; const dpd = input?.dosesPerDay ?? 2; const mg = input?.mgPerDose ?? 200;
  if (![d, dpd, mg].every(Number.isFinite) || d <= 0 || dpd <= 0 || mg <= 0) return { ok: false, error: "Days, doses/day, and mg/dose must be > 0." };
  const totalTabs = Math.ceil((d * dpd * mg) / 200 - 1e-9);
  return finiteOk({ ok: true, totalTabs, tableData: { columns: ["Fidaxomicin Course", "Value"], rows: [["200 mg Tablets Needed (whole)", String(totalTabs)]] } });
}

export function computeFidaxoFecalMic(input: { fecalConcUgG?: number; micUgMl?: number }): Result<{ ratio: number; tableData: TableData }> {
  const c = input?.fecalConcUgG ?? 1400; const m = input?.micUgMl ?? 0.25;
  if (![c, m].every(Number.isFinite) || c < 0 || m <= 0) return { ok: false, error: "Require fecalConc >= 0 and MIC > 0." };
  const ratio = c / m;
  return finiteOk({ ok: true, ratio, tableData: { columns: ["Fidaxomicin Fecal/MIC", "Value"], rows: [["Fecal Conc / MIC90", `${ratio.toFixed(0)}×`]] } });
}
