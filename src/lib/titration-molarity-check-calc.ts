// Batch 220: Analyte molarity from titrant molarity and endpoint volumes (1:1 stoichiometry), plus titrant volume needed.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeTitMolarity(input: { titrantMolarity?: number, titrantVolumeMl?: number, analyteVolumeMl?: number }): Result<{ analyteMolarity: number; tableData: TableData }> {
  const titrantMolarity = input?.titrantMolarity ?? 0.1, titrantVolumeMl = input?.titrantVolumeMl ?? 25, analyteVolumeMl = input?.analyteVolumeMl ?? 20;
  if (!Number.isFinite(titrantMolarity) || titrantMolarity < 0 || titrantMolarity > 1000000 || !Number.isFinite(titrantVolumeMl) || titrantVolumeMl < 0 || titrantVolumeMl > 1000000000 || !Number.isFinite(analyteVolumeMl) || analyteVolumeMl <= 0 || analyteVolumeMl > 1000000000)
    return { ok: false, error: "Require titrantMolarity in [0, 1000000], titrantVolumeMl in [0, 1000000000], analyteVolumeMl in (0, 1000000000]." };
  const molarityCandidates = [(titrantMolarity * titrantVolumeMl) / analyteVolumeMl, titrantMolarity * (titrantVolumeMl / analyteVolumeMl), (titrantMolarity / analyteVolumeMl) * titrantVolumeMl];
  const analyteMolarity = molarityCandidates.find((v) => Number.isFinite(v) && (titrantMolarity === 0 || titrantVolumeMl === 0 || v !== 0)) ?? molarityCandidates[0];
  return finiteOk({ ok: true, analyteMolarity, tableData: { columns: ["Analyte Molarity", "Value"], rows: [["Analyte molarity (M)", String(Number(analyteMolarity.toPrecision(6)))]] } });
}
export function computeTitVolume(input: { analyteMolarity?: number, analyteVolumeMl?: number, titrantMolarity?: number }): Result<{ titrantVolumeMl: number; tableData: TableData }> {
  const analyteMolarity = input?.analyteMolarity ?? 0.125, analyteVolumeMl = input?.analyteVolumeMl ?? 20, titrantMolarity = input?.titrantMolarity ?? 0.1;
  if (!Number.isFinite(analyteMolarity) || analyteMolarity < 0 || analyteMolarity > 1000000 || !Number.isFinite(analyteVolumeMl) || analyteVolumeMl < 0 || analyteVolumeMl > 1000000000 || !Number.isFinite(titrantMolarity) || titrantMolarity <= 0 || titrantMolarity > 1000000)
    return { ok: false, error: "Require analyteMolarity in [0, 1000000], analyteVolumeMl in [0, 1000000000], titrantMolarity in (0, 1000000]." };
  const volumeCandidates = [(analyteMolarity * analyteVolumeMl) / titrantMolarity, analyteVolumeMl * (analyteMolarity / titrantMolarity), (analyteVolumeMl / titrantMolarity) * analyteMolarity];
  const titrantVolumeMl = volumeCandidates.find((v) => Number.isFinite(v) && (analyteMolarity === 0 || analyteVolumeMl === 0 || v !== 0)) ?? volumeCandidates[0];
  return finiteOk({ ok: true, titrantVolumeMl, tableData: { columns: ["Titrant Volume", "Value"], rows: [["Titrant volume (mL)", String(Number(titrantVolumeMl.toPrecision(6)))]] } });
}
