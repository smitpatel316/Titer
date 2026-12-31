// Lefamulin CABP IV/PO dosing, Child-Pugh C hepatic gate & course units (Roadmap D4-337).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeLefaRegimen(input: { route?: "iv_cabp" | "po_cabp" }): Result<{ doseMg: number; dailyMg: number; schedule: string; tableData: TableData }> {
  const r = input?.route ?? "iv_cabp";
  if (r === "iv_cabp") return finiteOk({ ok: true, doseMg: 150, dailyMg: 300, schedule: "150 mg IV q12h × 5–7d", tableData: { columns: ["Lefamulin", "Regimen"], rows: [["IV CABP", "150 mg IV q12h × 5–7d"]] } });
  if (r === "po_cabp") return finiteOk({ ok: true, doseMg: 600, dailyMg: 1200, schedule: "600 mg PO q12h × 5d", tableData: { columns: ["Lefamulin", "Regimen"], rows: [["PO CABP", "600 mg PO q12h × 5d"]] } });
  return { ok: false, error: `Unknown route "${String(r)}".` };
}

export function computeLefaHepaticGate(input: { childPugh?: "A" | "B" | "C" }): Result<{ status: string; ivIntervalHr: number; poAllowed: boolean; tableData: TableData }> {
  const cp = input?.childPugh ?? "A";
  if (cp === "A" || cp === "B") return finiteOk({ ok: true, status: "Standard: 150 mg IV or 600 mg PO q12h", ivIntervalHr: 12, poAllowed: true, tableData: { columns: ["Lefamulin Hepatic", "Recommendation"], rows: [[`Child-Pugh ${cp}`, "Standard q12h"]] } });
  if (cp === "C") return finiteOk({ ok: true, status: "Child-Pugh C: 150 mg IV q24h; PO NOT recommended", ivIntervalHr: 24, poAllowed: false, tableData: { columns: ["Lefamulin Hepatic", "Recommendation"], rows: [["Child-Pugh C", "150 mg IV q24h; avoid PO"]] } });
  return { ok: false, error: `Unknown Child-Pugh class "${String(cp)}".` };
}

export function computeLefaCourseUnits(input: { days?: number; route?: "iv_cabp" | "po_cabp"; childPughC?: boolean }): Result<{ units: number; unitLabel: string; tableData: TableData }> {
  const d = input?.days ?? 5;
  if (!Number.isFinite(d) || !Number.isInteger(d) || d < 1) return { ok: false, error: "Days must be a positive integer." };
  const route = input?.route ?? "iv_cabp";
  if (route !== "iv_cabp" && route !== "po_cabp") return { ok: false, error: `Unknown route "${String(route)}".` };
  if (route === "po_cabp" && input?.childPughC) return { ok: false, error: "Lefamulin PO is not recommended in Child-Pugh C; use 150 mg IV q24h." };
  const perDay = route === "iv_cabp" && input?.childPughC ? 1 : 2;
  const units = d * perDay;
  const unitLabel = route === "iv_cabp" ? "150 mg vials" : "600 mg tablets";
  return finiteOk({ ok: true, units, unitLabel, tableData: { columns: ["Lefamulin Course Units", "Count"], rows: [[`${d} d (${route})`, `${units} ${unitLabel}`]] } });
}
