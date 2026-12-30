// Bedaquiline MDR-TB regimen, tablet count & QTcF safety gate (Roadmap D4-339).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeBedaqRegimen(input: { phase?: "loading" | "maintenance" }): Result<{ doseMg: number; schedule: string; tableData: TableData }> {
  const p = input?.phase ?? "loading";
  if (p === "loading") return finiteOk({ ok: true, doseMg: 400, schedule: "400 mg PO daily × 2 weeks", tableData: { columns: ["Bedaquiline", "Phase"], rows: [["Weeks 1–2 (loading)", "400 mg PO qd"]] } });
  if (p === "maintenance") return finiteOk({ ok: true, doseMg: 200, schedule: "200 mg PO 3×/week × 22 weeks", tableData: { columns: ["Bedaquiline", "Phase"], rows: [["Weeks 3–24 (maint.)", "200 mg PO TIW"]] } });
  return { ok: false, error: `Unknown phase "${String(p)}".` };
}

export function computeBedaqCourseTabs(input: { maintWeeks?: number }): Result<{ tablets100: number; tableData: TableData }> {
  const w = input?.maintWeeks ?? 22;
  if (!Number.isFinite(w) || !Number.isInteger(w) || w < 0) return { ok: false, error: "Maintenance weeks must be an integer >= 0." };
  const tablets100 = 14 * 4 + w * 3 * 2;
  return finiteOk({ ok: true, tablets100, tableData: { columns: ["Bedaquiline Tablets", "Count"], rows: [[`2w load + ${w}w maint.`, `${tablets100} × 100 mg tabs`]] } });
}

export function computeBedaqQtcfGate(input: { qtcfMs: number }): Result<{ safe: boolean; status: string; tableData: TableData }> {
  const q = input?.qtcfMs;
  if (!Number.isFinite(q) || q < 250 || q > 800) return { ok: false, error: "QTcF must be finite in [250, 800] ms." };
  const safe = q < 500;
  const status = safe ? (q >= 450 ? "MONITOR (450–499 ms)" : "OK (<450 ms)") : "HOLD (>=500 ms)";
  return finiteOk({ ok: true, safe, status, tableData: { columns: ["Bedaquiline QTcF Gate", "Status"], rows: [[`${q.toFixed(0)} ms`, status]] } });
}
