// Transwell migration seeding, Matrigel invasion index, and TEER barrier integrity (Roadmap D4-214).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface TranswellSeedResult {
  cellsPerInsert: number;
  totalCells: number;
  stockVolUl: number;
  mediaTopUpUl: number;
  masterMixVolUl: number;
  tableData: TableData;
}

export function computeTranswellSeedDensity(input: {
  areaCm2?: number;
  targetDensityPerCm2: number;
  stockCellsPerMl: number;
  insertVolUl?: number;
  replicates?: number;
}): Result<TranswellSeedResult> {
  const areaCm2 = input?.areaCm2 ?? 0.33;
  const targetDensityPerCm2 = input?.targetDensityPerCm2;
  const stockCellsPerMl = input?.stockCellsPerMl;
  const insertVolUl = input?.insertVolUl ?? 200;
  const replicates = input?.replicates ?? 3;
  if ([areaCm2, targetDensityPerCm2, stockCellsPerMl, insertVolUl, replicates].some((v) => !Number.isFinite(v) || v <= 0) ||
      !Number.isInteger(replicates)) {
    return { ok: false, error: "Area, density, stock concentration, and insert volume must be > 0; replicates must be a positive integer." };
  }
  const cellsPerInsert = areaCm2 * targetDensityPerCm2;
  const stockVolUl = (cellsPerInsert / stockCellsPerMl) * 1000;
  if (stockVolUl > insertVolUl) {
    return { ok: false, error: `Required stock volume (${stockVolUl.toFixed(1)} µL) exceeds insert volume (${insertVolUl} µL).` };
  }
  const mediaTopUpUl = insertVolUl - stockVolUl;
  const totalCells = cellsPerInsert * replicates;
  const masterMixVolUl = insertVolUl * replicates;
  if (![cellsPerInsert, totalCells, stockVolUl, mediaTopUpUl, masterMixVolUl].every(Number.isFinite)) {
    return { ok: false, error: "Seeding quantities overflowed (inputs too large to represent)." };
  }

  const tableData: TableData = {
    columns: ["Transwell Seeding", "Value"],
    rows: [
      ["Cells per Insert", `${cellsPerInsert.toFixed(0)} cells`],
      ["Total Cells (all replicates)", `${totalCells.toFixed(0)} cells`],
      ["Stock Volume / Insert", `${stockVolUl.toFixed(2)} µL`],
      ["Serum-Free Media Top-Up / Insert", `${mediaTopUpUl.toFixed(2)} µL`],
      ["Total Master Mix Volume", `${masterMixVolUl.toFixed(1)} µL (${replicates} inserts)`],
    ],
  };

  return finiteOk({ ok: true, cellsPerInsert, totalCells, stockVolUl, mediaTopUpUl, masterMixVolUl, tableData });
}

export interface InvasionIndexResult {
  invasionIndexPct: number;
  ratio: number;
  tableData: TableData;
}

export function computeInvasionIndexPct(input: {
  invadedCells: number;
  migratedCells: number;
}): Result<InvasionIndexResult> {
  const { invadedCells, migratedCells } = input ?? {};
  if (!Number.isFinite(invadedCells) || !Number.isFinite(migratedCells) || invadedCells < 0 || migratedCells <= 0) {
    return { ok: false, error: "Invaded cells must be >= 0 and migrated control cells must be > 0." };
  }
  const ratio = invadedCells / migratedCells;
  const invasionIndexPct = ratio * 100;
  if (!Number.isFinite(ratio) || !Number.isFinite(invasionIndexPct)) {
    return { ok: false, error: "Invasion index overflowed (counts too disparate to represent)." };
  }

  const tableData: TableData = {
    columns: ["Matrigel Invasion Index", "Value"],
    rows: [
      ["Invaded (Matrigel)", `${invadedCells.toFixed(1)} cells`],
      ["Migrated (Uncoated Control)", `${migratedCells.toFixed(1)} cells`],
      ["Invasion Ratio", ratio.toFixed(4)],
      ["Invasion Index (%)", `${invasionIndexPct.toFixed(2)}%`],
    ],
  };

  return finiteOk({ ok: true, invasionIndexPct, ratio, tableData });
}

export interface TeerResult {
  netResistanceOhm: number;
  teerOhmCm2: number;
  barrierTier: string;
  tableData: TableData;
}

export function computeTeerOhmCm2(input: {
  rSampleOhm: number;
  rBlankOhm: number;
  areaCm2?: number;
}): Result<TeerResult> {
  const rSampleOhm = input?.rSampleOhm;
  const rBlankOhm = input?.rBlankOhm;
  const areaCm2 = input?.areaCm2 ?? 0.33;
  if (!Number.isFinite(rSampleOhm) || !Number.isFinite(rBlankOhm) || !Number.isFinite(areaCm2) || areaCm2 <= 0 || rBlankOhm < 0 || rSampleOhm < 0) {
    return { ok: false, error: "Resistances must be >= 0 and membrane area must be > 0 cm²." };
  }
  const netResistanceOhm = rSampleOhm - rBlankOhm;
  const teerOhmCm2 = netResistanceOhm * areaCm2;
  if (!Number.isFinite(teerOhmCm2)) {
    return { ok: false, error: "TEER overflowed (resistance/area too large to represent)." };
  }
  const barrierTier = netResistanceOhm < 0
    ? "Negative net resistance (blank > sample — check blank)"
    : teerOhmCm2 >= 500 ? "Tight (>500 Ω·cm²)" : teerOhmCm2 >= 150 ? "Moderate (150–500 Ω·cm²)" : "Leaky (<150 Ω·cm²)";

  const tableData: TableData = {
    columns: ["TEER Barrier Integrity", "Value"],
    rows: [
      ["Sample / Blank Resistance", `${rSampleOhm.toFixed(1)} / ${rBlankOhm.toFixed(1)} Ω`],
      ["Net Resistance (R_net)", `${netResistanceOhm.toFixed(1)} Ω`],
      ["Membrane Area", `${areaCm2.toFixed(3)} cm²`],
      ["TEER", `${teerOhmCm2.toFixed(2)} Ω·cm²`],
      ["Barrier Classification", barrierTier],
    ],
  };

  return finiteOk({ ok: true, netResistanceOhm, teerOhmCm2, barrierTier, tableData });
}
