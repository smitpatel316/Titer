// Batch 219: Mass to weigh for a target molarity/volume, plus molarity from a weighed mass.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

const mwOk = (x: number) => Number.isFinite(x) && x > 0 && x <= 1e7;
const volOk = (x: number) => Number.isFinite(x) && x > 0 && x <= 1e6;
export function computeSmmMass(input: { molarityMolL?: number; molecularWeight?: number; volumeL?: number }): Result<{ massG: number; tableData: TableData }> {
  const molarityMolL = input?.molarityMolL ?? 0.1, molecularWeight = input?.molecularWeight ?? 58.44, volumeL = input?.volumeL ?? 1;
  if (!Number.isFinite(molarityMolL) || molarityMolL < 0 || molarityMolL > 1e6 || !mwOk(molecularWeight) || !volOk(volumeL))
    return { ok: false, error: "Require molarityMolL in [0, 1e6], molecularWeight in (0, 1e7], volumeL in (0, 1e6]." };
  const massG = molarityMolL * molecularWeight * volumeL;
  return finiteOk({ ok: true, massG, tableData: { columns: ["Solute Molarity & Mass", "Value"], rows: [["Mass to weigh (g)", String(Number(massG.toPrecision(6)))]] } });
}
export function computeSmmMolarity(input: { massG?: number; molecularWeight?: number; volumeL?: number }): Result<{ molarityMolL: number; tableData: TableData }> {
  const massG = input?.massG ?? 5.844, molecularWeight = input?.molecularWeight ?? 58.44, volumeL = input?.volumeL ?? 1;
  if (!Number.isFinite(massG) || massG < 0 || massG > 1e12 || !mwOk(molecularWeight) || !volOk(volumeL))
    return { ok: false, error: "Require massG in [0, 1e12], molecularWeight in (0, 1e7], volumeL in (0, 1e6]." };
  // Magnitude-aware order (CR #1031): mw*volume can underflow,
  // mass/mw can overflow/underflow, mass/volume can too -- but at
  // most one order loses a representable result, so try both
  // sequential orders and keep a finite nonzero one. Zero mass is
  // a true zero.
  const byMw = (massG / molecularWeight) / volumeL;
  const byVol = (massG / volumeL) / molecularWeight;
  const molarityMolL = massG === 0 ? 0 : Number.isFinite(byMw) && byMw !== 0 ? byMw : byVol;
  return finiteOk({ ok: true, molarityMolL, tableData: { columns: ["Molarity", "Value"], rows: [["Molarity (mol/L)", String(Number(molarityMolL.toPrecision(6)))]] } });
}
