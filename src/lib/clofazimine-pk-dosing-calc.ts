// Clofazimine MDR-TB/leprosy dosing, capsules & QTcF gate (Roadmap D4-345).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeClofaRegimen(input: { indication?: "mdr_tb" | "leprosy" }): Result<{ dailyMg: number; schedule: string; tableData: TableData }> {
  const ind = input?.indication ?? "mdr_tb";
  if (ind === "mdr_tb") return finiteOk({ ok: true, dailyMg: 100, schedule: "100 mg PO daily (with meals)", tableData: { columns: ["Clofazimine", "Regimen"], rows: [["MDR-TB", "100 mg PO daily"]] } });
  if (ind === "leprosy") return finiteOk({ ok: true, dailyMg: 50, schedule: "300 mg supervised day 1 + 50 mg PO daily days 2-28 per 28-day cycle", tableData: { columns: ["Clofazimine", "Regimen"], rows: [["Leprosy MB", "300 mg day 1 + 50 mg days 2-28 (28d cycle)"]] } });
  return { ok: false, error: `Unknown indication "${String(ind)}".` };
}

export function computeClofaCourseCaps(input: { days?: number; dailyMg?: number; indication?: "mdr_tb" | "leprosy" }): Result<{ capsules50: number; tableData: TableData }> {
  const d = input?.days ?? 30;
  const mg = input?.dailyMg ?? 100;
  const ind = input?.indication;
  if (ind !== undefined && ind !== "mdr_tb" && ind !== "leprosy") return { ok: false, error: `Unknown indication "${String(ind)}".` };
  if (!Number.isFinite(d) || !Number.isInteger(d) || d < 1 || !Number.isFinite(mg) || mg <= 0 || mg > 300 || mg % 50 !== 0) {
    return { ok: false, error: "Require integer days >= 1 and dailyMg a multiple of 50 in (0, 300] mg (capsules cannot be split; 300 mg/day is the label maximum)." };
  }
  if (ind === "mdr_tb" && mg > 100) return { ok: false, error: "Clofazimine MDR-TB dose must not exceed 100 mg/day." };
  if (ind === "leprosy" && mg === 50) {
    const fullCycles = Math.floor(d / 28);
    const rem = d % 28;
    const capsules50 = fullCycles * 33 + (rem > 0 ? 6 + (rem - 1) : 0);
    return finiteOk({ ok: true, capsules50, tableData: { columns: ["Clofazimine Capsules", "Count"], rows: [[`${d} d leprosy (300 mg supervised day 1 + 50 mg days 2-28 per 28d cycle)`, `${capsules50} \u00d7 50 mg caps`]] } });
  }
  const capsules50 = (d * mg) / 50;
  return finiteOk({ ok: true, capsules50, tableData: { columns: ["Clofazimine Capsules", "Count"], rows: [[`${d} d at ${mg} mg/d`, `${capsules50} \u00d7 50 mg caps`]] } });
}

export function computeClofaQtcfGate(input: { qtcfMs: number }): Result<{ safe: boolean; status: string; tableData: TableData }> {
  const q = input?.qtcfMs;
  if (!Number.isFinite(q) || q < 250 || q > 800) return { ok: false, error: "QTcF must be finite in [250, 800] ms." };
  const safe = q < 500;
  const status = safe ? (q >= 450 ? "MONITOR (450–499 ms)" : "OK (<450 ms)") : "HOLD (>=500 ms)";
  return finiteOk({ ok: true, safe, status, tableData: { columns: ["Clofazimine QTcF Gate", "Status"], rows: [[`${q.toFixed(0)} ms`, status]] } });
}
