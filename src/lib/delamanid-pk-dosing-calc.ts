// Delamanid MDR-TB adult/pediatric dosing, tablet count & albumin gate (Roadmap D4-341).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeDelaRegimen(input: { band?: "adult" | "pediatric_30_50kg" | "pediatric_20_30kg" }): Result<{ doseMgBid: number; dailyMg: number; schedule: string; tableData: TableData }> {
  const b = input?.band ?? "adult";
  if (b === "adult") return finiteOk({ ok: true, doseMgBid: 100, dailyMg: 200, schedule: "100 mg PO BID × 24 weeks", tableData: { columns: ["Delamanid", "Regimen"], rows: [["Adult / >=50 kg", "100 mg PO BID"]] } });
  if (b === "pediatric_30_50kg") return finiteOk({ ok: true, doseMgBid: 50, dailyMg: 100, schedule: "50 mg PO BID × 24 weeks", tableData: { columns: ["Delamanid", "Regimen"], rows: [["Pediatric 30–50 kg", "50 mg PO BID"]] } });
  if (b === "pediatric_20_30kg") return finiteOk({ ok: true, doseMgBid: 25, dailyMg: 50, schedule: "25 mg PO BID × 24 weeks", tableData: { columns: ["Delamanid", "Regimen"], rows: [["Pediatric 20–30 kg", "25 mg PO BID"]] } });
  return { ok: false, error: `Unknown weight band "${String(b)}".` };
}

export function computeDelaCourseTabs(input: { weeks?: number; band?: "adult" | "pediatric_30_50kg" | "pediatric_20_30kg" }): Result<{ tablets50: number; tableData: TableData }> {
  const w = input?.weeks ?? 24;
  if (!Number.isFinite(w) || !Number.isInteger(w) || w < 1) return { ok: false, error: "Weeks must be a positive integer." };
  const b = input?.band ?? "adult";
  const dailyTabs = b === "adult" ? 4 : b === "pediatric_30_50kg" ? 2 : 1;
  const tablets50 = w * 7 * dailyTabs;
  return finiteOk({ ok: true, tablets50, tableData: { columns: ["Delamanid Tablets", "Count"], rows: [[`${w}w (${b})`, `${tablets50} × 50 mg tabs`]] } });
}

export function computeDelaAlbuminGate(input: { albuminGdL: number }): Result<{ caution: boolean; status: string; tableData: TableData }> {
  const a = input?.albuminGdL;
  if (!Number.isFinite(a) || a <= 0 || a > 8) return { ok: false, error: "Albumin must be finite in (0, 8] g/dL." };
  const caution = a < 2.8;
  const status = caution ? "CAUTION: hypoalbuminemia (<2.8) raises QTc risk" : "OK (albumin >=2.8 g/dL)";
  return finiteOk({ ok: true, caution, status, tableData: { columns: ["Delamanid Albumin Gate", "Status"], rows: [[`${a.toFixed(1)} g/dL`, status]] } });
}
