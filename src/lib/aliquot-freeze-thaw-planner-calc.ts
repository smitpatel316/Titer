// Batch 218: aliquot planning with overage and freeze-thaw gate.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const pos = (x: number) => Number.isFinite(x) && x > 0 && x <= 1e12;

export function computeAliPlan(input: { totalMl?: number; aliquotMl?: number; overagePct?: number }): Result<{ aliquotCount: number; remainderMl: number; tableData: TableData }> {
  const total = input?.totalMl ?? 10, aliquot = input?.aliquotMl ?? 0.5, ov = input?.overagePct ?? 10;
  if (!pos(total) || !pos(aliquot) || !Number.isFinite(ov) || ov < 0 || ov > 1000)
    return { ok: false, error: "Require totalMl, aliquotMl > 0 and overagePct in [0, 1000]." };
  const per = aliquot * (1 + ov / 100);
  // Snap only within float roundoff of an integer: 0.3/0.1 =
  // 2.9999999999999996 undercounts exact fills with a bare floor,
  // but a fixed epsilon would erase genuine large-value deficits.
  const q = total / per, nearest = Math.round(q);
  const aliquotCount = Math.abs(q - nearest) <= 8 * Number.EPSILON * Math.max(1, Math.abs(q)) ? nearest : Math.floor(q);
  if (aliquotCount < 1) return { ok: false, error: "Total volume cannot fill one aliquot including overage." };
  const rawRemainder = total - aliquotCount * per;
  const remainderMl = Math.abs(rawRemainder) <= 8 * Number.EPSILON * Math.max(total, aliquotCount * per) ? 0 : rawRemainder;
  return finiteOk({ ok: true, aliquotCount, remainderMl, tableData: { columns: ["Aliquot Plan", "Value"], rows: [["Aliquots", String(aliquotCount)], ["Per aliquot incl. overage (mL)", per.toFixed(3)], ["Remainder (mL)", String(Number(remainderMl.toPrecision(4)))]] } });
}

export function computeAliThawGate(input: { cyclesUsed?: number; maxCycles?: number }): Result<{ remainingCycles: number; status: string; tableData: TableData }> {
  const used = input?.cyclesUsed ?? 2, max = input?.maxCycles ?? 3;
  if (![used, max].every((x) => Number.isFinite(x) && Number.isInteger(x) && x >= 0 && x <= 1e6) || max < 1)
    return { ok: false, error: "Require integer cyclesUsed >= 0 and maxCycles >= 1." };
  const remainingCycles = max - used;
  const status = remainingCycles > 0 ? `OK (${remainingCycles} cycle(s) remaining)` : remainingCycles === 0 ? "AT LIMIT (max cycles already used — do not thaw again)" : "EXCEEDED (cycles used beyond max)";
  return finiteOk({ ok: true, remainingCycles, status, tableData: { columns: ["Freeze-Thaw Gate", "Value"], rows: [["Remaining cycles", String(remainingCycles)], ["Status", status]] } });
}
