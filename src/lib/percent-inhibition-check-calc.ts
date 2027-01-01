// Batch 221: Percent inhibition of a treated signal versus control, plus treated signal at a given inhibition.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computePihPercent(input: { controlSignal?: number, treatedSignal?: number }): Result<{ inhibitionPercent: number; tableData: TableData }> {
  const controlSignal = input?.controlSignal ?? 100, treatedSignal = input?.treatedSignal ?? 25;
  if (!Number.isFinite(controlSignal) || controlSignal <= 0 || controlSignal > 1000000000000 || !Number.isFinite(treatedSignal) || treatedSignal < 0 || treatedSignal > 1000000000000)
    return { ok: false, error: "Require controlSignal in (0, 1000000000000], treatedSignal in [0, 1000000000000]." };
  const inhibitionPercent = 100 * (1 - treatedSignal / controlSignal);
  return finiteOk({ ok: true, inhibitionPercent, tableData: { columns: ["Inhibition (%)", "Value"], rows: [["Inhibition (%)", String(Number(inhibitionPercent.toPrecision(6)))]] } });
}
export function computePihTreated(input: { controlSignal?: number, inhibitionPercent?: number }): Result<{ treatedSignal: number; tableData: TableData }> {
  const controlSignal = input?.controlSignal ?? 100, inhibitionPercent = input?.inhibitionPercent ?? 75;
  if (!Number.isFinite(controlSignal) || controlSignal <= 0 || controlSignal > 1000000000000 || !Number.isFinite(inhibitionPercent) || inhibitionPercent < -10000 || inhibitionPercent > 100)
    return { ok: false, error: "Require controlSignal in (0, 1000000000000], inhibitionPercent in [-10000, 100]." };
  const treatedSignal = controlSignal * (1 - inhibitionPercent / 100);
  return finiteOk({ ok: true, treatedSignal, tableData: { columns: ["Treated signal", "Value"], rows: [["Treated signal", String(Number(treatedSignal.toPrecision(6)))]] } });
}
