// Delamanid MDR-TB adult/pediatric dosing, tablet count & albumin gate (Roadmap D4-341).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export type DelaBand = "adult" | "pediatric_30_50kg" | "pediatric_20_30kg" | "pediatric_10_20kg";
export function computeDelaRegimen(input: { band?: DelaBand }): Result<{ doseMgBid: number | null; morningMg: number; eveningMg: number; dailyMg: number; schedule: string; tableData: TableData }> {
  const b = input?.band ?? "adult";
  if (b === "adult") return finiteOk({ ok: true, doseMgBid: 100, morningMg: 100, eveningMg: 100, dailyMg: 200, schedule: "100 mg PO BID \u00d7 24 weeks", tableData: { columns: ["Delamanid", "Regimen"], rows: [["Adult / >=50 kg", "100 mg PO BID"]] } });
  if (b === "pediatric_30_50kg") return finiteOk({ ok: true, doseMgBid: 50, morningMg: 50, eveningMg: 50, dailyMg: 100, schedule: "50 mg PO BID \u00d7 24 weeks (30 to <50 kg)", tableData: { columns: ["Delamanid", "Regimen"], rows: [["Pediatric 30 to <50 kg", "50 mg PO BID"]] } });
  // Asymmetric 50+25 band: doseMgBid null so no consumer doses
  // 50 mg BID (100 mg/day) off the legacy field; use morning/evening.
  if (b === "pediatric_20_30kg") return finiteOk({ ok: true, doseMgBid: null, morningMg: 50, eveningMg: 25, dailyMg: 75, schedule: "50 mg PO morning + 25 mg PO evening \u00d7 24 weeks (20 to <30 kg)", tableData: { columns: ["Delamanid", "Regimen"], rows: [["Pediatric 20 to <30 kg", "50 mg morning + 25 mg evening"]] } });
  if (b === "pediatric_10_20kg") return finiteOk({ ok: true, doseMgBid: 25, morningMg: 25, eveningMg: 25, dailyMg: 50, schedule: "25 mg PO BID \u00d7 24 weeks (10 to <20 kg)", tableData: { columns: ["Delamanid", "Regimen"], rows: [["Pediatric 10 to <20 kg", "25 mg PO BID"]] } });
  return { ok: false, error: `Unknown weight band "${String(b)}".` };
}

export function computeDelaCourseTabs(input: { weeks?: number; band?: DelaBand }): Result<{ tablets50: number; tableData: TableData }> {
  const w = input?.weeks ?? 24;
  if (!Number.isFinite(w) || !Number.isInteger(w) || w < 1) return { ok: false, error: "Weeks must be a positive integer." };
  const b = input?.band ?? "adult";
  const dailyTabs = b === "adult" ? 4 : b === "pediatric_30_50kg" ? 2 : b === "pediatric_20_30kg" ? 1.5 : b === "pediatric_10_20kg" ? 1 : null;
  if (dailyTabs === null) return { ok: false, error: `Unknown weight band "${String(b)}".` };
  const tablets50 = Math.ceil(w * 7 * dailyTabs - 1e-9);
  return finiteOk({ ok: true, tablets50, tableData: { columns: ["Delamanid Tablets", "Count"], rows: [[`${w}w (${b})`, `${tablets50} × 50 mg tabs`]] } });
}

export function computeDelaAlbuminGate(input: { albuminGdL: number }): Result<{ caution: boolean; status: string; tableData: TableData }> {
  const a = input?.albuminGdL;
  if (!Number.isFinite(a) || a <= 0 || a > 8) return { ok: false, error: "Albumin must be finite in (0, 8] g/dL." };
  const caution = a < 2.8;
  const status = caution ? "CONTRAINDICATED: albumin <2.8 g/dL (do not administer)" : "OK (albumin >=2.8 g/dL)";
  return finiteOk({ ok: true, caution, status, tableData: { columns: ["Delamanid Albumin Gate", "Status"], rows: [[`${a.toFixed(1)} g/dL`, status]] } });
}
