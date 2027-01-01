// Batch 225: Ankle-brachial index from ankle and brachial systolic pressures, plus ankle pressure from index and brachial pressure.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeAbiIndex(input: { ankleSystolicMmHg?: number, brachialSystolicMmHg?: number }): Result<{ ankleBrachialIndex: number; tableData: TableData }> {
  const ankleSystolicMmHg = input?.ankleSystolicMmHg ?? 120, brachialSystolicMmHg = input?.brachialSystolicMmHg ?? 125;
  if (!(ankleSystolicMmHg >= 0 && ankleSystolicMmHg <= 1000 && brachialSystolicMmHg > 0 && brachialSystolicMmHg <= 1000 && ankleSystolicMmHg / brachialSystolicMmHg <= 10))
    return { ok: false, error: "Require ankle systolic pressure in [0, 1000] mmHg, brachial systolic pressure in (0, 1000] mmHg, and an implied index <= 10." };
  const ankleBrachialIndex = ankleSystolicMmHg / brachialSystolicMmHg;
  return finiteOk({ ok: true, ankleBrachialIndex, tableData: { columns: ["Ankle-Brachial Index", "Value"], rows: [["Ankle-brachial index", fmt(ankleBrachialIndex)]] } });
}
export function computeAbiAnkle(input: { ankleBrachialIndex?: number, brachialSystolicMmHg?: number }): Result<{ ankleSystolicMmHg: number; tableData: TableData }> {
  const ankleBrachialIndex = input?.ankleBrachialIndex ?? 0.96, brachialSystolicMmHg = input?.brachialSystolicMmHg ?? 125;
  if (!(ankleBrachialIndex >= 0 && ankleBrachialIndex <= 10 && brachialSystolicMmHg > 0 && brachialSystolicMmHg <= 1000 && ankleBrachialIndex * brachialSystolicMmHg <= 1000))
    return { ok: false, error: "Require ankle-brachial index in [0, 10], brachial systolic pressure in (0, 1000] mmHg, and an implied ankle pressure <= 1000 mmHg." };
  const ankleSystolicMmHg = ankleBrachialIndex * brachialSystolicMmHg;
  return finiteOk({ ok: true, ankleSystolicMmHg, tableData: { columns: ["Ankle-Brachial Index", "Value"], rows: [["Ankle systolic pressure (mmHg)", fmt(ankleSystolicMmHg)]] } });
}
