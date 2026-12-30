// Single-Cell RNA-seq Capture, Sequencing Budget & Rare-Cell Power Calculator (Roadmap D4-47).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type CaptureDoubletResult =
  | {
      ok: true;
      cellsToLoad: number;
      expectedDoubletPct: number;
      expectedSinglets: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeCaptureDoublets(input: {
  targetRecoveredCells: number;
  captureEfficiencyPct?: number;
  doubletRatePer1kPct?: number;
}): CaptureDoubletResult {
  const {
    targetRecoveredCells,
    captureEfficiencyPct = 65,
    doubletRatePer1kPct = 0.8,
  } = input;
  if (
    !Number.isFinite(targetRecoveredCells) ||
    !Number.isFinite(captureEfficiencyPct) ||
    !Number.isFinite(doubletRatePer1kPct)
  ) {
    return { ok: false, error: "All capture inputs must be finite numbers." };
  }
  if (
    !Number.isInteger(targetRecoveredCells) || targetRecoveredCells < 1 ||
    captureEfficiencyPct <= 0 ||
    captureEfficiencyPct > 100 ||
    doubletRatePer1kPct < 0
  ) {
    return {
      ok: false,
      error: "Target cells ≥ 1, efficiency in (0, 100], and doublet rate ≥ 0 required.",
    };
  }

  const quotient = targetRecoveredCells / (captureEfficiencyPct / 100);
  const cellsToLoad = Math.ceil(quotient * (1 - 1e-12)); // exact-quotient FP noise, cf. multiplet calc
  const expectedDoubletPct = (targetRecoveredCells / 1000) * doubletRatePer1kPct;
  if (expectedDoubletPct >= 100) {
    return { ok: false, error: "Linear doublet model exceeds 100% at this loading; reduce target cells or doublet rate (model is only valid well below saturation)." };
  }
  const expectedSinglets = Math.round(targetRecoveredCells * Math.max(0, 1 - expectedDoubletPct / 100));

  return {
    ok: true,
    cellsToLoad,
    expectedDoubletPct,
    expectedSinglets,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Cells to load", cellsToLoad.toLocaleString(), `${captureEfficiencyPct}% capture eff.`],
        ["Target recovered", targetRecoveredCells.toLocaleString(), "Total barcodes"],
        ["Expected doublet rate", `${expectedDoubletPct.toFixed(2)}%`, `${doubletRatePer1kPct}% / 1k cells`],
        ["Expected singlets", expectedSinglets.toLocaleString(), "After doublet removal"],
      ],
    },
  };
}

export type SeqBudgetResult =
  | {
      ok: true;
      totalReadsMillions: number;
      totalGb: number;
      lanesRequired: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeSequencingBudget(input: {
  recoveredCells: number;
  readsPerCell: number;
  readLengthBp?: number;
  laneCapacityMillions?: number;
}): SeqBudgetResult {
  const {
    recoveredCells,
    readsPerCell,
    readLengthBp = 150,
    laneCapacityMillions = 400,
  } = input;
  if (
    !Number.isFinite(recoveredCells) ||
    !Number.isFinite(readsPerCell) ||
    !Number.isFinite(readLengthBp) ||
    !Number.isFinite(laneCapacityMillions)
  ) {
    return { ok: false, error: "All sequencing budget inputs must be finite numbers." };
  }
  if (!Number.isInteger(recoveredCells) || recoveredCells < 1 || readsPerCell <= 0 || !Number.isInteger(readLengthBp) || readLengthBp < 1 || laneCapacityMillions <= 0) {
    return { ok: false, error: "Integer cells/read length ≥ 1, reads/cell and lane capacity > 0 required." };
  }

  const totalReadsMillions = (recoveredCells * readsPerCell) / 1e6;
  const totalGb = (recoveredCells * readsPerCell * readLengthBp) / 1e9;
  const lanesRequired = totalReadsMillions / laneCapacityMillions;
  if (![totalReadsMillions, totalGb, lanesRequired].every(Number.isFinite)) {
    return { ok: false, error: "Sequencing budget is out of range (overflow); check magnitudes." };
  }

  return {
    ok: true,
    totalReadsMillions,
    totalGb,
    lanesRequired,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Total reads", totalReadsMillions.toFixed(1), "M reads"],
        ["Total bases", totalGb.toFixed(2), "Gb"],
        ["Sequencing lanes", lanesRequired.toFixed(2), `lanes (${laneCapacityMillions}M/lane)`],
      ],
    },
  };
}

export function poissonUpperTail(lambda: number, minK: number): number {
  if (minK <= 0) return 1;
  if (lambda <= 0) return 0;
  let cdf = 0;
  let term = Math.exp(-lambda);
  for (let j = 0; j < minK; j++) {
    cdf += term;
    term *= lambda / (j + 1);
  }
  return Math.max(0, Math.min(1, 1 - cdf));
}

export type RareCellPowerResult =
  | {
      ok: true;
      cellsRequired: number;
      expectedRareCells: number;
      achievedConfidencePct: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeRareCellPower(input: {
  rareFreqPct: number;
  minCellsWanted?: number;
  confidencePct?: number;
}): RareCellPowerResult {
  const { rareFreqPct, minCellsWanted = 10, confidencePct = 95 } = input;
  if (!Number.isFinite(rareFreqPct) || !Number.isFinite(minCellsWanted) || !Number.isFinite(confidencePct)) {
    return { ok: false, error: "All rare-cell power inputs must be finite numbers." };
  }
  if (rareFreqPct <= 0 || rareFreqPct >= 100) {
    return { ok: false, error: "Rare cell frequency % must be strictly between 0 and 100." };
  }
  if (!Number.isInteger(minCellsWanted) || minCellsWanted < 1 || minCellsWanted > 50) {
    return { ok: false, error: "Minimum rare cells wanted must be an integer in [1, 50]." };
  }
  if (confidencePct <= 0 || confidencePct >= 100) {
    return { ok: false, error: "Confidence % must be strictly between 0 and 100." };
  }

  const targetProb = confidencePct / 100;
  const p = rareFreqPct / 100;
  // Find minimum lambda such that P(Pois(lambda) >= k) >= targetProb via bisection
  let lo = 0;
  let hi = minCellsWanted + 10;
  while (poissonUpperTail(hi, minCellsWanted) < targetProb && hi < 500) {
    hi *= 2;
  }
  for (let iter = 0; iter < 50; iter++) {
    const mid = 0.5 * (lo + hi);
    if (poissonUpperTail(mid, minCellsWanted) >= targetProb) hi = mid;
    else lo = mid;
  }
  const cellsRequired = Math.ceil(hi / p);
  const expectedRareCells = cellsRequired * p;
  const achievedConfidencePct = poissonUpperTail(expectedRareCells, minCellsWanted) * 100;
  if (![cellsRequired, expectedRareCells, achievedConfidencePct].every(Number.isFinite)) {
    return { ok: false, error: "Rare-cell power is out of range (overflow); check frequency magnitude." };
  }

  return {
    ok: true,
    cellsRequired,
    expectedRareCells,
    achievedConfidencePct,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Cells required", cellsRequired.toLocaleString(), `To capture ≥${minCellsWanted} cells`],
        ["Rare frequency", `${rareFreqPct.toFixed(2)}%`, "Expected population share"],
        ["Expected rare cells", expectedRareCells.toFixed(1), "N × p"],
        ["Achieved confidence", `${achievedConfidencePct.toFixed(2)}%`, "Exact Poisson tail"],
      ],
    },
  };
}
