// Batch 221: Receptor occupancy from ligand concentration and Kd, plus ligand concentration for a target occupancy.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeRcpOcc(input: { ligandConcentration?: number, kd?: number }): Result<{ occupancyPercent: number; tableData: TableData }> {
  const ligandConcentration = input?.ligandConcentration ?? 10, kd = input?.kd ?? 10;
  if (!Number.isFinite(ligandConcentration) || ligandConcentration < 0 || ligandConcentration > 1000000000000 || !Number.isFinite(kd) || kd <= 0 || kd > 1000000000000)
    return { ok: false, error: "Require ligandConcentration in [0, 1000000000000], kd in (0, 1000000000000]." };
  const occupancyPercent = 100 * ligandConcentration / (ligandConcentration + kd);
  return finiteOk({ ok: true, occupancyPercent, tableData: { columns: ["Occupancy (%)", "Value"], rows: [["Occupancy (%)", String(Number(occupancyPercent.toPrecision(6)))]] } });
}
export function computeRcpLigand(input: { occupancyPercent?: number, kd?: number }): Result<{ ligandConcentration: number; tableData: TableData }> {
  const occupancyPercent = input?.occupancyPercent ?? 50, kd = input?.kd ?? 10;
  if (!Number.isFinite(occupancyPercent) || occupancyPercent < 0 || occupancyPercent >= 100 || !Number.isFinite(kd) || kd <= 0 || kd > 1000000000000)
    return { ok: false, error: "Require occupancyPercent in [0, 100), kd in (0, 1000000000000]." };
  const ligandConcentration = kd * occupancyPercent / (100 - occupancyPercent);
  return finiteOk({ ok: true, ligandConcentration, tableData: { columns: ["Ligand concentration", "Value"], rows: [["Ligand concentration", String(Number(ligandConcentration.toPrecision(6)))]] } });
}
