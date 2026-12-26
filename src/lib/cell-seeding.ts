// Pure bench cell-culture hemocytometer, viability & plate-seeding calculator (Roadmap D4-9).
// Zero external dependencies.

export interface CellSeedingInput {
  liveCounts: readonly number[];
  deadCounts?: readonly number[];
  dilutionFactor: number;
  stockVolumeMl: number;
  targetCellsPerWell: number;
  wellCount: number;
  wellVolumeUl: number;
  overagePct?: number;
}

export interface CellSeedingResult {
  squaresCounted: number;
  meanLivePerSquare: number;
  liveCellsPerMl: number;
  totalLiveCells: number;
  viabilityPct: number | null;
  requiredCells: number;
  totalSeedVolMl: number;
  cellSuspensionMl: number;
  mediaToAddMl: number;
  feasibleWithoutSpin: boolean;
  warnings: string[];
}

export function computeCellSeedingPlan(
  input: CellSeedingInput,
): CellSeedingResult | { error: string } {
  const {
    liveCounts,
    deadCounts,
    dilutionFactor,
    stockVolumeMl,
    targetCellsPerWell,
    wellCount,
    wellVolumeUl,
  } = input;
  const overagePct = input.overagePct ?? 10;

  if (liveCounts.length === 0 || liveCounts.some((v) => !Number.isFinite(v) || v < 0)) {
    return { error: "Provide at least 1 valid non-negative live cell square count." };
  }
  const sumLive = liveCounts.reduce((a, b) => a + b, 0);
  if (sumLive <= 0) {
    return { error: "Total live cell count must be > 0." };
  }
  if (deadCounts && deadCounts.some((v) => !Number.isFinite(v) || v < 0)) {
    return { error: "Dead cell square counts must be non-negative finite numbers." };
  }
  if (deadCounts && deadCounts.length > 0 && deadCounts.length !== liveCounts.length) {
    return {
      error: `Dead cell counts must cover the same squares as live counts (got ${deadCounts.length} dead vs ${liveCounts.length} live); viability from mismatched squares would be wrong.`,
    };
  }
  if (!Number.isFinite(dilutionFactor) || dilutionFactor <= 0) {
    return { error: "Dilution factor must be strictly positive." };
  }
  if (!Number.isFinite(stockVolumeMl) || stockVolumeMl <= 0) {
    return { error: "Stock volume (mL) must be strictly positive." };
  }
  if (!Number.isFinite(targetCellsPerWell) || targetCellsPerWell <= 0) {
    return { error: "Target cells per well must be strictly positive." };
  }
  if (!Number.isInteger(wellCount) || wellCount < 1) {
    return { error: "Well count must be an integer >= 1." };
  }
  if (!Number.isFinite(wellVolumeUl) || wellVolumeUl <= 0) {
    return { error: "Well volume (µL) must be strictly positive." };
  }
  if (!Number.isFinite(overagePct) || overagePct < 0) {
    return { error: "Overage % must be >= 0." };
  }

  const squaresCounted = liveCounts.length;
  const meanLivePerSquare = sumLive / squaresCounted;
  const liveCellsPerMl = meanLivePerSquare * dilutionFactor * 1e4;
  const totalLiveCells = liveCellsPerMl * stockVolumeMl;

  let viabilityPct: number | null = null;
  const warnings: string[] = [];
  if (deadCounts && deadCounts.length > 0) {
    const sumDead = deadCounts.reduce((a, b) => a + b, 0);
    viabilityPct = (100 * sumLive) / (sumLive + sumDead);
    if (viabilityPct < 85) {
      warnings.push(`Low culture viability (${viabilityPct.toFixed(1)}% < 85%).`);
    }
  }

  const mult = 1 + overagePct / 100;
  const totalSeedVolMl = (wellCount * wellVolumeUl * mult) / 1000;
  const requiredCells = targetCellsPerWell * wellCount * mult;
  const cellSuspensionMl = requiredCells / liveCellsPerMl;
  const mediaToAddMl = totalSeedVolMl - cellSuspensionMl;

  let feasibleWithoutSpin = true;
  if (requiredCells > totalLiveCells) {
    feasibleWithoutSpin = false;
    warnings.push(
      `Insufficient total live cells (need ${requiredCells.toExponential(2)}, have ${totalLiveCells.toExponential(2)}).`,
    );
  } else if (cellSuspensionMl > totalSeedVolMl) {
    feasibleWithoutSpin = false;
    warnings.push(
      `Stock suspension is too dilute for target density; centrifuge and resuspend ${requiredCells.toExponential(2)} cells in ${totalSeedVolMl.toFixed(2)} mL media.`,
    );
  }

  return {
    squaresCounted,
    meanLivePerSquare,
    liveCellsPerMl,
    totalLiveCells,
    viabilityPct,
    requiredCells,
    totalSeedVolMl,
    cellSuspensionMl,
    mediaToAddMl,
    feasibleWithoutSpin,
    warnings,
  };
}
