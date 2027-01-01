// Batch 221: Stock volume to reach a target antibiotic concentration, plus final concentration from a stock volume.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeAsvVolume(input: { targetUgPerMl?: number, finalVolumeMl?: number, stockMgPerMl?: number }): Result<{ stockVolumeUl: number; tableData: TableData }> {
  const targetUgPerMl = input?.targetUgPerMl ?? 100, finalVolumeMl = input?.finalVolumeMl ?? 500, stockMgPerMl = input?.stockMgPerMl ?? 50;
  if (!Number.isFinite(targetUgPerMl) || targetUgPerMl < 0 || targetUgPerMl > 1000000 || !Number.isFinite(finalVolumeMl) || finalVolumeMl <= 0 || finalVolumeMl > 1000000 || !Number.isFinite(stockMgPerMl) || stockMgPerMl <= 0 || stockMgPerMl > 10000)
    return { ok: false, error: "Require targetUgPerMl in [0, 1000000], finalVolumeMl in (0, 1000000], stockMgPerMl in (0, 10000]." };
  // A dilution cannot exceed the stock concentration: the required
  // stock volume must fit inside the final volume.
  if (targetUgPerMl > stockMgPerMl * 1000) return { ok: false, error: "Target concentration exceeds stock concentration; dilution cannot concentrate." };
  const volCandidates = [(targetUgPerMl / stockMgPerMl) * finalVolumeMl, targetUgPerMl * (finalVolumeMl / stockMgPerMl), targetUgPerMl * finalVolumeMl / stockMgPerMl];
  const stockVolumeUl = volCandidates.find((v) => Number.isFinite(v) && (targetUgPerMl === 0 || v !== 0)) ?? volCandidates[0];
  return finiteOk({ ok: true, stockVolumeUl, tableData: { columns: ["Stock volume (uL)", "Value"], rows: [["Stock volume (uL)", String(Number(stockVolumeUl.toPrecision(6)))]] } });
}
export function computeAsvConc(input: { stockVolumeUl?: number, stockMgPerMl?: number, finalVolumeMl?: number }): Result<{ targetUgPerMl: number; tableData: TableData }> {
  const stockVolumeUl = input?.stockVolumeUl ?? 1000, stockMgPerMl = input?.stockMgPerMl ?? 50, finalVolumeMl = input?.finalVolumeMl ?? 500;
  if (!Number.isFinite(stockVolumeUl) || stockVolumeUl < 0 || stockVolumeUl > 1000000000 || !Number.isFinite(stockMgPerMl) || stockMgPerMl <= 0 || stockMgPerMl > 10000 || !Number.isFinite(finalVolumeMl) || finalVolumeMl <= 0 || finalVolumeMl > 1000000)
    return { ok: false, error: "Require stockVolumeUl in [0, 1000000000], stockMgPerMl in (0, 10000], finalVolumeMl in (0, 1000000]." };
  if (stockVolumeUl > finalVolumeMl * 1000) return { ok: false, error: "Stock volume exceeds final volume; dilution cannot concentrate." };
  const concCandidates = [(stockVolumeUl / finalVolumeMl) * stockMgPerMl, stockVolumeUl * (stockMgPerMl / finalVolumeMl), stockVolumeUl * stockMgPerMl / finalVolumeMl];
  const targetUgPerMl = concCandidates.find((v) => Number.isFinite(v) && (stockVolumeUl === 0 || v !== 0)) ?? concCandidates[0];
  return finiteOk({ ok: true, targetUgPerMl, tableData: { columns: ["Final concentration (ug/mL)", "Value"], rows: [["Final concentration (ug/mL)", String(Number(targetUgPerMl.toPrecision(6)))]] } });
}
