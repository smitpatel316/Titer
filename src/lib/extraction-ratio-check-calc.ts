// Batch 220: Organ extraction ratio from inlet/outlet concentrations, plus outlet concentration at a given extraction.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeExrRatio(input: { inletConcentration?: number, outletConcentration?: number }): Result<{ extractionRatio: number; tableData: TableData }> {
  const inletConcentration = input?.inletConcentration ?? 100, outletConcentration = input?.outletConcentration ?? 40;
  if (!Number.isFinite(inletConcentration) || inletConcentration <= 0 || inletConcentration > 1000000000000 || !Number.isFinite(outletConcentration) || outletConcentration < 0 || outletConcentration > 1000000000000)
    return { ok: false, error: "Require inletConcentration in (0, 1000000000000], outletConcentration in [0, 1000000000000]." };
  if (outletConcentration > inletConcentration) return { ok: false, error: "Outlet concentration cannot exceed inlet concentration for an extraction ratio in [0, 1]." };
  const extractionRatio = (inletConcentration - outletConcentration) / inletConcentration;
  return finiteOk({ ok: true, extractionRatio, tableData: { columns: ["Extraction Ratio", "Value"], rows: [["Extraction ratio", String(Number(extractionRatio.toPrecision(6)))]] } });
}
export function computeExrOutlet(input: { inletConcentration?: number, extractionRatio?: number }): Result<{ outletConcentration: number; tableData: TableData }> {
  const inletConcentration = input?.inletConcentration ?? 100, extractionRatio = input?.extractionRatio ?? 0.6;
  if (!Number.isFinite(inletConcentration) || inletConcentration < 0 || inletConcentration > 1000000000000 || !Number.isFinite(extractionRatio) || extractionRatio < 0 || extractionRatio > 1)
    return { ok: false, error: "Require inletConcentration in [0, 1000000000000], extractionRatio in [0, 1]." };
  const outletConcentration = inletConcentration * (1 - extractionRatio);
  return finiteOk({ ok: true, outletConcentration, tableData: { columns: ["Outlet Concentration", "Value"], rows: [["Outlet concentration", String(Number(outletConcentration.toPrecision(6)))]] } });
}
