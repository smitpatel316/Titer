// Baculovirus Sf9 MOI Inoculum, Culture Split & Harvest Yield QC (Roadmap D4-144).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface MoiVirusResult {
  totalCells: number;
  virusVolMl: number;
  tableData: TableData;
}

export function computeMoiVirusInoculum(input: {
  cultureVolMl: number;
  cellDensityMPerMl: number;
  targetMoi: number;
  virusTiterPfuPerMl: number;
}): Result<MoiVirusResult> {
  const { cultureVolMl, cellDensityMPerMl, targetMoi, virusTiterPfuPerMl } = input ?? {};
  if ([cultureVolMl, cellDensityMPerMl, targetMoi, virusTiterPfuPerMl].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "All MOI inoculum inputs must be positive." };
  }
  const totalCells = cultureVolMl * cellDensityMPerMl * 1e6;
  const virusVolMl = (totalCells * targetMoi) / virusTiterPfuPerMl;
  const tableData: TableData = {
    columns: ["Baculovirus Infection", "Value"],
    rows: [
      ["Total Sf9 cells", totalCells.toExponential(2)],
      ["Target MOI (PFU/cell)", targetMoi.toFixed(2)],
      ["Virus inoculum volume", `${virusVolMl.toFixed(2)} mL`],
    ],
  };
  return { ok: true, totalCells, virusVolMl, tableData };
}

export interface Sf9SplitResult {
  seedVolMl: number;
  freshMediaMl: number;
  tableData: TableData;
}

export function computeSf9CultureSplit(input: {
  currentDensityMPerMl: number;
  targetDensityMPerMl: number;
  targetVolMl: number;
}): Result<Sf9SplitResult> {
  const { currentDensityMPerMl, targetDensityMPerMl, targetVolMl } = input ?? {};
  if ([currentDensityMPerMl, targetDensityMPerMl, targetVolMl].some((v) => !Number.isFinite(v) || v <= 0) || targetDensityMPerMl > currentDensityMPerMl) {
    return { ok: false, error: "Require positive densities with target <= current density." };
  }
  const seedVolMl = (targetDensityMPerMl * targetVolMl) / currentDensityMPerMl;
  const freshMediaMl = targetVolMl - seedVolMl;
  const tableData: TableData = {
    columns: ["Sf9 Split Prep", "Value"],
    rows: [
      ["Cell suspension volume", `${seedVolMl.toFixed(1)} mL`],
      ["Fresh insect media", `${freshMediaMl.toFixed(1)} mL`],
    ],
  };
  return { ok: true, seedVolMl, freshMediaMl, tableData };
}

export interface HarvestYieldResult {
  yieldMgPerL: number;
  specificYieldPgPerCell: number;
  tableData: TableData;
}

export function computeHarvestYieldQc(input: {
  purifiedMg: number;
  cultureVolL: number;
  harvestDensityMPerMl: number;
}): Result<HarvestYieldResult> {
  const { purifiedMg, cultureVolL, harvestDensityMPerMl } = input ?? {};
  if ([purifiedMg, cultureVolL, harvestDensityMPerMl].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "All harvest yield inputs must be positive." };
  }
  const yieldMgPerL = purifiedMg / cultureVolL;
  const specificYieldPgPerCell = (yieldMgPerL * 1e9) / (harvestDensityMPerMl * 1e9);
  const tableData: TableData = {
    columns: ["Expression Yield QC", "Value"],
    rows: [
      ["Volumetric yield", `${yieldMgPerL.toFixed(2)} mg/L`],
      ["Specific yield", `${specificYieldPgPerCell.toFixed(2)} pg/cell`],
    ],
  };
  return { ok: true, yieldMgPerL, specificYieldPgPerCell, tableData };
}