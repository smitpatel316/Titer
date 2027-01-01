// Batch 222: Glycerol volume for a target percent v/v of a final volume, plus percent v/v from glycerol and final volumes.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeGspVolume(input: { finalVolumeMl?: number, glycerolPercent?: number }): Result<{ glycerolVolumeMl: number; tableData: TableData }> {
  const finalVolumeMl = input?.finalVolumeMl ?? 10, glycerolPercent = input?.glycerolPercent ?? 15;
  if (!(finalVolumeMl > 0 && finalVolumeMl <= 1000000000 && glycerolPercent >= 0 && glycerolPercent <= 100))
    return { ok: false, error: "Require finalVolumeMl in (0, 1000000000] and glycerolPercent in [0, 100]." };
  const glycerolVolumeMl = finalVolumeMl * glycerolPercent / 100;
  return finiteOk({ ok: true, glycerolVolumeMl, tableData: { columns: ["Glycerol Stock Percent (v/v)", "Value"], rows: [["Glycerol volume (mL)", fmt(glycerolVolumeMl)]] } });
}
export function computeGspPercent(input: { glycerolVolumeMl?: number, finalVolumeMl?: number }): Result<{ glycerolPercent: number; tableData: TableData }> {
  const glycerolVolumeMl = input?.glycerolVolumeMl ?? 1.5, finalVolumeMl = input?.finalVolumeMl ?? 10;
  if (!(glycerolVolumeMl >= 0 && glycerolVolumeMl <= 1000000000 && finalVolumeMl > 0 && finalVolumeMl <= 1000000000 && glycerolVolumeMl <= finalVolumeMl))
    return { ok: false, error: "Require finalVolumeMl in (0, 1000000000] and glycerolVolumeMl in [0, finalVolumeMl]." };
  const glycerolPercent = 100 * glycerolVolumeMl / finalVolumeMl;
  return finiteOk({ ok: true, glycerolPercent, tableData: { columns: ["Glycerol Stock Percent (v/v)", "Value"], rows: [["Glycerol (% v/v)", fmt(glycerolPercent)]] } });
}
