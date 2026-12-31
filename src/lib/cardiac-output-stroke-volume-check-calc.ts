// Batch 220: Cardiac output from stroke volume and heart rate, plus stroke volume from cardiac output.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeCosOutput(input: { strokeVolumeMl?: number, heartRateBpm?: number }): Result<{ cardiacOutputLMin: number; tableData: TableData }> {
  const strokeVolumeMl = input?.strokeVolumeMl ?? 70, heartRateBpm = input?.heartRateBpm ?? 72;
  if (!Number.isFinite(strokeVolumeMl) || strokeVolumeMl < 0 || strokeVolumeMl > 10000 || !Number.isFinite(heartRateBpm) || heartRateBpm < 0 || heartRateBpm > 1000)
    return { ok: false, error: "Require strokeVolumeMl in [0, 10000], heartRateBpm in [0, 1000]." };
  const cardiacOutputLMin = (strokeVolumeMl * heartRateBpm) / 1000;
  return finiteOk({ ok: true, cardiacOutputLMin, tableData: { columns: ["Cardiac Output", "Value"], rows: [["Cardiac output (L/min)", String(Number(cardiacOutputLMin.toPrecision(6)))]] } });
}
export function computeCosStroke(input: { cardiacOutputLMin?: number, heartRateBpm?: number }): Result<{ strokeVolumeMl: number; tableData: TableData }> {
  const cardiacOutputLMin = input?.cardiacOutputLMin ?? 5.04, heartRateBpm = input?.heartRateBpm ?? 72;
  if (!Number.isFinite(cardiacOutputLMin) || cardiacOutputLMin < 0 || cardiacOutputLMin > 10000 || !Number.isFinite(heartRateBpm) || heartRateBpm <= 0 || heartRateBpm > 1000)
    return { ok: false, error: "Require cardiacOutputLMin in [0, 10000], heartRateBpm in (0, 1000]." };
  const strokeVolumeMl = (cardiacOutputLMin * 1000) / heartRateBpm;
  return finiteOk({ ok: true, strokeVolumeMl, tableData: { columns: ["Stroke Volume", "Value"], rows: [["Stroke volume (mL)", String(Number(strokeVolumeMl.toPrecision(6)))]] } });
}
