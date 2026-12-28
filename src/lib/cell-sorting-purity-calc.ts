// FACS Cell Sorting Purity, Poisson Abort Rate & Collection Volume (Roadmap D4-132).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface DropletPoissonResult {
  lambdaPerDrop: number;
  singleDropProbPct: number;
  purityAbortRatePct: number;
  theoreticalRecoveryPct: number;
  tableData: TableData;
}

export function computeDropletPoissonAbort(input: {
  eventRatePerSec: number;
  dropDriveHz: number;
  envelopeDrops?: number;
}): Result<DropletPoissonResult> {
  const { eventRatePerSec, dropDriveHz } = input ?? {};
  const envelopeDrops = input?.envelopeDrops ?? 1.5;
  if ([eventRatePerSec, dropDriveHz, envelopeDrops].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Event rate, drop frequency, and envelope must be positive." };
  }
  const lambdaPerDrop = eventRatePerSec / dropDriveHz;
  const singleDropProbPct = Math.exp(-lambdaPerDrop) * 100;
  const theoreticalRecoveryPct = Math.exp(-lambdaPerDrop * envelopeDrops) * 100;
  const purityAbortRatePct = 100 - theoreticalRecoveryPct;
  const tableData: TableData = {
    columns: ["FACS Poisson Metric", "Value"],
    rows: [
      ["Occupancy λ (events/drop)", lambdaPerDrop.toFixed(4)],
      ["Empty-drop probability", `${singleDropProbPct.toFixed(1)}%`],
      ["Purity-mode abort rate", `${purityAbortRatePct.toFixed(1)}%`],
      ["Theoretical recovery", `${theoreticalRecoveryPct.toFixed(1)}%`],
    ],
  };
  return { ok: true, lambdaPerDrop, singleDropProbPct, purityAbortRatePct, theoreticalRecoveryPct, tableData };
}

export interface SortTimeYieldResult {
  effectiveRatePerSec: number;
  durationMin: number;
  totalInputCellsNeeded: number;
  tableData: TableData;
}

export function computeSortTimeYield(input: {
  targetPopulationPct: number;
  desiredCells: number;
  eventRatePerSec: number;
  efficiencyPct?: number;
}): Result<SortTimeYieldResult> {
  const { targetPopulationPct, desiredCells, eventRatePerSec } = input ?? {};
  const eff = input?.efficiencyPct ?? 80;
  if ([targetPopulationPct, desiredCells, eventRatePerSec, eff].some((v) => !Number.isFinite(v) || v <= 0) || targetPopulationPct > 100 || eff > 100) {
    return { ok: false, error: "Require positive inputs with population % and efficiency % <= 100." };
  }
  const effectiveRatePerSec = eventRatePerSec * (targetPopulationPct / 100) * (eff / 100);
  const durationMin = (desiredCells / effectiveRatePerSec) / 60;
  const totalInputCellsNeeded = desiredCells / ((targetPopulationPct / 100) * (eff / 100));
  const tableData: TableData = {
    columns: ["Sort Plan Metric", "Value"],
    rows: [
      ["Effective target rate", `${effectiveRatePerSec.toFixed(1)} cells/s`],
      ["Estimated sort time", `${durationMin.toFixed(1)} min`],
      ["Total input cells needed", Math.ceil(totalInputCellsNeeded).toLocaleString("en-US")],
    ],
  };
  return { ok: true, effectiveRatePerSec, durationMin, totalInputCellsNeeded, tableData };
}

export interface CollectionTubeResult {
  dropVolNl: number;
  sheathAddedMl: number;
  finalVolumeMl: number;
  finalConcCellsMl: number;
  tableData: TableData;
}

const NOZZLE_DROP_NL: Record<number, number> = { 70: 1.0, 85: 1.8, 100: 3.1, 130: 7.0 };

export function computeCollectionTubeVol(input: {
  nozzleUm: 70 | 85 | 100 | 130;
  sortedCells: number;
  catchBufferUl: number;
}): Result<CollectionTubeResult> {
  const { nozzleUm, sortedCells, catchBufferUl } = input ?? {};
  const dropVolNl = NOZZLE_DROP_NL[nozzleUm];
  if (!dropVolNl || !Number.isFinite(sortedCells) || sortedCells <= 0 || !Number.isFinite(catchBufferUl) || catchBufferUl < 0) {
    return { ok: false, error: "Valid nozzle (70/85/100/130 µm), sortedCells > 0, and buffer >= 0 required." };
  }
  const sheathAddedMl = (sortedCells * dropVolNl) / 1e6;
  const finalVolumeMl = sheathAddedMl + catchBufferUl / 1000;
  const finalConcCellsMl = finalVolumeMl > 0 ? sortedCells / finalVolumeMl : 0;
  const tableData: TableData = {
    columns: ["Collection Metric", "Value"],
    rows: [
      [`Drop volume (${nozzleUm} µm)`, `${dropVolNl.toFixed(1)} nL`],
      ["Sheath added (mL)", sheathAddedMl.toFixed(3)],
      ["Final tube volume (mL)", finalVolumeMl.toFixed(3)],
      ["Final concentration", `${(finalConcCellsMl / 1e6).toFixed(2)} M/mL`],
    ],
  };
  return { ok: true, dropVolNl, sheathAddedMl, finalVolumeMl, finalConcCellsMl, tableData };
}
