// Hemocytometer Cell Counting, Subculture Passage & Cryopreservation (Roadmap D4-28).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function parseCountList(raw: string): number[] | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const tokens = trimmed.split(/[,\s;]+/);
  const nums: number[] = [];
  for (const t of tokens) {
    const n = parseStrictFinite(t);
    if (n === null || !Number.isInteger(n) || n < 0) return null;
    nums.push(n);
  }
  return nums.length > 0 ? nums : null;
}

export interface CalcError {
  ok: false;
  error: string;
}

export interface HemocytometerSuccess {
  ok: true;
  numSquares: number;
  meanLivePerSquare: number;
  liveCellsPerMl: number;
  totalCellsPerMl: number;
  viabilityPct: number;
  totalLiveCells: number;
  squareCvPct: number;
  unevenLoadingWarning: boolean;
  tableData: TableData;
}

export type HemocytometerResult = HemocytometerSuccess | CalcError;

export function computeHemocytometer(input: {
  liveCounts: number[];
  deadCounts: number[];
  dilutionFactor: number;
  totalVolumeMl: number;
}): HemocytometerResult {
  const { liveCounts, deadCounts, dilutionFactor, totalVolumeMl } = input;
  if (!Array.isArray(liveCounts) || liveCounts.length < 1) {
    return { ok: false, error: "Enter at least 1 hemocytometer square count." };
  }
  if (!Array.isArray(deadCounts) || deadCounts.length !== liveCounts.length) {
    return { ok: false, error: "Dead counts must match the number of live squares." };
  }
  if (!Number.isFinite(dilutionFactor) || dilutionFactor < 1) {
    return { ok: false, error: "Dilution factor must be >= 1." };
  }
  if (!Number.isFinite(totalVolumeMl) || totalVolumeMl <= 0) {
    return { ok: false, error: "Total suspension volume (mL) must be > 0." };
  }
  for (let i = 0; i < liveCounts.length; i++) {
    if (!Number.isInteger(liveCounts[i]) || liveCounts[i] < 0) {
      return { ok: false, error: "Live square counts must be non-negative integers." };
    }
    if (!Number.isInteger(deadCounts[i]) || deadCounts[i] < 0) {
      return { ok: false, error: "Dead square counts must be non-negative integers." };
    }
  }

  const numSquares = liveCounts.length;
  const sumLive = liveCounts.reduce((a, b) => a + b, 0);
  const sumDead = deadCounts.reduce((a, b) => a + b, 0);
  if (sumLive <= 0) {
    return { ok: false, error: "Total live cell count must be > 0." };
  }

  const meanLivePerSquare = sumLive / numSquares;
  const meanDeadPerSquare = sumDead / numSquares;
  const liveCellsPerMl = meanLivePerSquare * dilutionFactor * 1e4;
  const totalCellsPerMl = (meanLivePerSquare + meanDeadPerSquare) * dilutionFactor * 1e4;
  const viabilityPct = (sumLive / (sumLive + sumDead)) * 100;
  const totalLiveCells = liveCellsPerMl * totalVolumeMl;

  let squareCvPct = 0;
  if (numSquares >= 2) {
    const ss = liveCounts.reduce((acc, c) => acc + (c - meanLivePerSquare) ** 2, 0);
    const sd = Math.sqrt(ss / (numSquares - 1));
    squareCvPct = (sd / meanLivePerSquare) * 100;
  }
  const unevenLoadingWarning = squareCvPct > 20;

  const tableData: TableData = {
    columns: ["Metric", "Value", "Units / Notes"],
    rows: [
      ["Live Concentration", liveCellsPerMl.toExponential(2), "cells/mL"],
      ["Total Concentration", totalCellsPerMl.toExponential(2), "cells/mL"],
      ["Viability", `${viabilityPct.toFixed(1)}%`, `${sumLive} live / ${sumLive + sumDead} total`],
      ["Total Live Cells", totalLiveCells.toExponential(2), `in ${totalVolumeMl} mL`],
      ["Square-to-Square CV", `${squareCvPct.toFixed(1)}%`, unevenLoadingWarning ? "Uneven loading (>20%)" : "Uniform"],
    ],
  };

  return {
    ok: true,
    numSquares,
    meanLivePerSquare,
    liveCellsPerMl,
    totalCellsPerMl,
    viabilityPct,
    totalLiveCells,
    squareCvPct,
    unevenLoadingWarning,
    tableData,
  };
}

export interface PassageSplitSuccess {
  ok: true;
  cellsPerVessel: number;
  stockVolPerVesselMl: number;
  diluentPerVesselMl: number;
  masterStockMl: number;
  masterMediaMl: number;
  tableData: TableData;
}

export type PassageSplitResult = PassageSplitSuccess | CalcError;

export function computePassageSplit(input: {
  stockLiveCellsPerMl: number;
  targetDensityPerCm2: number;
  vesselAreaCm2: number;
  vesselCount: number;
  mediaPerVesselMl: number;
  safetyMarginPct: number;
}): PassageSplitResult {
  const {
    stockLiveCellsPerMl,
    targetDensityPerCm2,
    vesselAreaCm2,
    vesselCount,
    mediaPerVesselMl,
    safetyMarginPct,
  } = input;
  if (!Number.isFinite(stockLiveCellsPerMl) || stockLiveCellsPerMl <= 0) {
    return { ok: false, error: "Stock concentration must be > 0." };
  }
  if (!Number.isFinite(targetDensityPerCm2) || targetDensityPerCm2 <= 0) {
    return { ok: false, error: "Target density (cells/cm²) must be > 0." };
  }
  if (!Number.isFinite(vesselAreaCm2) || vesselAreaCm2 <= 0) {
    return { ok: false, error: "Vessel area (cm²) must be > 0." };
  }
  if (!Number.isInteger(vesselCount) || vesselCount < 1) {
    return { ok: false, error: "Vessel count must be an integer >= 1." };
  }
  if (!Number.isFinite(mediaPerVesselMl) || mediaPerVesselMl <= 0) {
    return { ok: false, error: "Media per vessel (mL) must be > 0." };
  }
  if (!Number.isFinite(safetyMarginPct) || safetyMarginPct < 0 || safetyMarginPct > 50) {
    return { ok: false, error: "Safety margin (%) must be between 0 and 50." };
  }

  const cellsPerVessel = targetDensityPerCm2 * vesselAreaCm2;
  const stockVolPerVesselMl = cellsPerVessel / stockLiveCellsPerMl;
  if (stockVolPerVesselMl > mediaPerVesselMl) {
    return {
      ok: false,
      error: "Stock concentration is too low for the target seeding density and vessel volume.",
    };
  }
  const diluentPerVesselMl = mediaPerVesselMl - stockVolPerVesselMl;
  const factor = vesselCount * (1 + safetyMarginPct / 100);
  const masterStockMl = stockVolPerVesselMl * factor;
  const masterMediaMl = diluentPerVesselMl * factor;

  const tableData: TableData = {
    columns: ["Component", "Per Vessel", `Master Mix (${vesselCount} + ${safetyMarginPct}%)`],
    rows: [
      ["Cell Stock", `${stockVolPerVesselMl.toFixed(2)} mL`, `${masterStockMl.toFixed(2)} mL`],
      ["Fresh Media", `${diluentPerVesselMl.toFixed(2)} mL`, `${masterMediaMl.toFixed(2)} mL`],
      ["Total Volume", `${mediaPerVesselMl.toFixed(2)} mL`, `${(masterStockMl + masterMediaMl).toFixed(2)} mL`],
      ["Cells Seeded", cellsPerVessel.toExponential(2), `${vesselAreaCm2} cm²/vessel`],
    ],
  };

  return { ok: true, cellsPerVessel, stockVolPerVesselMl, diluentPerVesselMl, masterStockMl, masterMediaMl, tableData };
}

export interface CryoVialsSuccess {
  ok: true;
  numVials: number;
  totalFreezeVolMl: number;
  dmsoVolMl: number;
  baseMediaVolMl: number;
  leftoverCells: number;
  tableData: TableData;
}

export type CryoVialsResult = CryoVialsSuccess | CalcError;

export function computeCryoVials(input: {
  totalLiveCells: number;
  cellsPerVial: number;
  volumePerVialMl: number;
  dmsoPct: number;
}): CryoVialsResult {
  const { totalLiveCells, cellsPerVial, volumePerVialMl, dmsoPct } = input;
  if (!Number.isFinite(totalLiveCells) || totalLiveCells <= 0) {
    return { ok: false, error: "Total live cells must be > 0." };
  }
  if (!Number.isFinite(cellsPerVial) || cellsPerVial <= 0) {
    return { ok: false, error: "Cells per vial must be > 0." };
  }
  if (!Number.isFinite(volumePerVialMl) || volumePerVialMl <= 0) {
    return { ok: false, error: "Volume per vial (mL) must be > 0." };
  }
  if (!Number.isFinite(dmsoPct) || dmsoPct <= 0 || dmsoPct > 20) {
    return { ok: false, error: "DMSO (%) must be in (0, 20]." };
  }

  const numVials = Math.floor(totalLiveCells / cellsPerVial);
  if (numVials < 1) {
    return { ok: false, error: "Not enough live cells for 1 cryovial at the target density." };
  }
  const totalFreezeVolMl = numVials * volumePerVialMl;
  const dmsoVolMl = totalFreezeVolMl * (dmsoPct / 100);
  const baseMediaVolMl = totalFreezeVolMl - dmsoVolMl;
  const leftoverCells = totalLiveCells - numVials * cellsPerVial;

  const tableData: TableData = {
    columns: ["Parameter", "Amount", "Notes"],
    rows: [
      ["Cryovials", `${numVials} vials`, `${volumePerVialMl.toFixed(2)} mL each`],
      ["DMSO", `${dmsoVolMl.toFixed(2)} mL`, `${dmsoPct}% final`],
      ["Base Freezing Media", `${baseMediaVolMl.toFixed(2)} mL`, "FBS / Cryo medium"],
      ["Total Freezing Volume", `${totalFreezeVolMl.toFixed(2)} mL`, `Leftover ${leftoverCells.toExponential(1)} cells`],
    ],
  };

  return { ok: true, numVials, totalFreezeVolMl, dmsoVolMl, baseMediaVolMl, leftoverCells, tableData };
}
