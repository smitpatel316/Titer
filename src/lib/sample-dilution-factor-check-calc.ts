// Batch 223: Dilution factor from final and initial volumes, plus initial volume from final volume and factor.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeSdfFactor(input: { finalVolumeMl?: number, initialVolumeMl?: number }): Result<{ dilutionFactor: number; tableData: TableData }> {
  const finalVolumeMl = input?.finalVolumeMl ?? 50, initialVolumeMl = input?.initialVolumeMl ?? 5;
  if (!(initialVolumeMl > 0 && initialVolumeMl <= 1000000 && finalVolumeMl >= initialVolumeMl && finalVolumeMl <= 1000000))
    return { ok: false, error: "Require 0 < initial volume <= final volume <= 1000000 mL." };
  const rawFactor = finalVolumeMl / initialVolumeMl;
  if (rawFactor > 1000000 * (1 + 1e-9)) return { ok: false, error: "Implied dilution factor exceeds the supported maximum 1000000." };
  const dilutionFactor = Math.min(rawFactor, 1000000);
  return finiteOk({ ok: true, dilutionFactor, tableData: { columns: ["Sample Dilution Factor", "Value"], rows: [["Dilution factor", fmt(dilutionFactor)]] } });
}
export function computeSdfInitial(input: { finalVolumeMl?: number, dilutionFactor?: number }): Result<{ initialVolumeMl: number; tableData: TableData }> {
  const finalVolumeMl = input?.finalVolumeMl ?? 50, dilutionFactor = input?.dilutionFactor ?? 10;
  if (!(finalVolumeMl > 0 && finalVolumeMl <= 1000000 && dilutionFactor >= 1 && dilutionFactor <= 1000000))
    return { ok: false, error: "Require final volume in (0, 1000000] mL and dilution factor in [1, 1000000]." };
  const initialVolumeMl = finalVolumeMl / dilutionFactor;
  return finiteOk({ ok: true, initialVolumeMl, tableData: { columns: ["Sample Dilution Factor", "Value"], rows: [["Initial volume (mL)", fmt(initialVolumeMl)]] } });
}
