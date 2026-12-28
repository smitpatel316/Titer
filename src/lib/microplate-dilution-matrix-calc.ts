// Microplate 2D Checkerboard, Dose-Series Stock & Plate Dead-Volume Planner (Roadmap D4-120).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface Checkerboard2dResult {
  gridA: number[];
  gridB: number[];
  stock4xA: number;
  stock4xB: number;
  ficA: number;
  ficB: number;
  fici: number;
  verdict: "Synergy" | "Additivity" | "Indifference" | "Antagonism";
  tableData: TableData;
}

export function computeCheckerboard2d(input: {
  rows: number;
  cols: number;
  topConcA: number;
  topConcB: number;
  foldA: number;
  foldB: number;
  wellVolumeUl: number;
  micAAlone: number;
  micBAlone: number;
  comboConcA: number;
  comboConcB: number;
}): Result<Checkerboard2dResult> {
  const { rows, cols, topConcA, topConcB, foldA, foldB, wellVolumeUl, micAAlone, micBAlone, comboConcA, comboConcB } = input ?? {};
  const all = [rows, cols, topConcA, topConcB, foldA, foldB, wellVolumeUl, micAAlone, micBAlone, comboConcA, comboConcB];
  if (all.some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "All checkerboard parameters must be finite positive numbers." };
  }
  if (rows < 2 || rows > 16 || cols < 2 || cols > 24) {
    return { ok: false, error: "Rows must be in [2, 16] and cols in [2, 24]." };
  }
  if (foldA <= 1 || foldB <= 1) {
    return { ok: false, error: "Dilution fold factors must be > 1." };
  }
  const gridA = Array.from({ length: Math.floor(rows) }, (_, r) =>
    r === Math.floor(rows) - 1 ? 0 : topConcA / Math.pow(foldA, r),
  );
  const gridB = Array.from({ length: Math.floor(cols) }, (_, c) =>
    c === Math.floor(cols) - 1 ? 0 : topConcB / Math.pow(foldB, c),
  );
  const stock4xA = topConcA * 4;
  const stock4xB = topConcB * 4;
  const ficA = comboConcA / micAAlone;
  const ficB = comboConcB / micBAlone;
  const fici = ficA + ficB;
  const verdict = fici <= 0.5
    ? "Synergy"
    : fici <= 1.0
      ? "Additivity"
      : fici <= 4.0
        ? "Indifference"
        : "Antagonism";

  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Grid dimensions", `${Math.floor(rows)} × ${Math.floor(cols)} (${wellVolumeUl} µL/well)`],
      ["4× Working stock A / B", `${stock4xA.toFixed(2)} / ${stock4xB.toFixed(2)}`],
      ["FIC_A / FIC_B", `${ficA.toFixed(3)} / ${ficB.toFixed(3)}`],
      ["FICI", fici.toFixed(3)],
      ["Verdict", verdict],
      ["Drug A series", gridA.map((v) => v.toFixed(3)).join(", ")],
      ["Drug B series", gridB.map((v) => v.toFixed(3)).join(", ")],
    ],
  };

  return { ok: true, gridA, gridB, stock4xA, stock4xB, ficA, ficB, fici, verdict, tableData };
}

export interface DoseSeriesStep {
  step: number;
  conc: number;
  transferUl: number;
  diluentUl: number;
}

export interface DoseSeriesStockResult {
  topDmsoPct: number;
  intermediateStockMm: number;
  stockTransferUl: number;
  bufferDiluentUl: number;
  steps: DoseSeriesStep[];
  tableData: TableData;
}

export function computeDoseSeriesStock(input: {
  masterStockMm: number;
  topConcUm: number;
  foldFactor: number;
  nPoints: number;
  finalWellVolUl: number;
  maxDmsoPct: number;
}): Result<DoseSeriesStockResult> {
  const { masterStockMm, topConcUm, foldFactor, nPoints, finalWellVolUl, maxDmsoPct } = input ?? {};
  const all = [masterStockMm, topConcUm, foldFactor, nPoints, finalWellVolUl, maxDmsoPct];
  if (all.some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "All dose-series inputs must be finite positive numbers." };
  }
  if (foldFactor <= 1 || nPoints < 2 || nPoints > 24 || maxDmsoPct > 100) {
    return { ok: false, error: "Require foldFactor > 1, nPoints in [2, 24], and maxDmsoPct <= 100." };
  }
  const masterUm = masterStockMm * 1000;
  const topDmsoPct = (topConcUm / masterUm) * 100;
  if (topDmsoPct > maxDmsoPct) {
    return {
      ok: false,
      error: `Top conc requires ${topDmsoPct.toFixed(3)}% DMSO, exceeding max ${maxDmsoPct.toFixed(2)}% ceiling.`,
    };
  }
  const dilutionRatio = masterUm / topConcUm;
  const stockTransferUl = finalWellVolUl / dilutionRatio;
  const bufferDiluentUl = finalWellVolUl - stockTransferUl;
  const intermediateStockMm = (topConcUm * (100 / maxDmsoPct)) / 1000;
  const transferUl = finalWellVolUl / (foldFactor - 1);
  const diluentUl = finalWellVolUl;
  const steps: DoseSeriesStep[] = Array.from({ length: Math.floor(nPoints) }, (_, i) => ({
    step: i + 1,
    conc: topConcUm / Math.pow(foldFactor, i),
    transferUl: i === 0 ? stockTransferUl : transferUl,
    diluentUl: i === 0 ? bufferDiluentUl : diluentUl,
  }));

  const tableData: TableData = {
    columns: ["Step", "Conc (µM)", "Transfer (µL)", "Diluent (µL)"],
    rows: steps.map((s) => [String(s.step), s.conc.toFixed(4), s.transferUl.toFixed(2), s.diluentUl.toFixed(2)]),
  };

  return {
    ok: true,
    topDmsoPct,
    intermediateStockMm,
    stockTransferUl,
    bufferDiluentUl,
    steps,
    tableData,
  };
}

export interface PlateDeadVolumeResult {
  totalActiveWells: number;
  baseVolumeMl: number;
  totalWithDeadAndOverageMl: number;
  stockVolMl: number;
  diluentVolMl: number;
  tableData: TableData;
}

export function computePlateDeadVolume(input: {
  plateCount: number;
  wellsPerPlate: number;
  dispenseUl: number;
  deadVolumeMl: number;
  overagePct: number;
  stockFactorX: number;
}): Result<PlateDeadVolumeResult> {
  const { plateCount, wellsPerPlate, dispenseUl, deadVolumeMl, overagePct, stockFactorX } = input ?? {};
  const all = [plateCount, wellsPerPlate, dispenseUl, deadVolumeMl, overagePct, stockFactorX];
  if (all.some((v) => !Number.isFinite(v)) || plateCount < 1 || wellsPerPlate < 1 || dispenseUl <= 0 || deadVolumeMl < 0 || overagePct < 0 || stockFactorX < 1) {
    return { ok: false, error: "Plate count/wells >= 1, dispense > 0, dead/overage >= 0, and stockFactorX >= 1." };
  }
  const totalActiveWells = Math.floor(plateCount) * Math.floor(wellsPerPlate);
  const baseVolumeMl = (totalActiveWells * dispenseUl) / 1000;
  const totalWithDeadAndOverageMl = (baseVolumeMl + deadVolumeMl) * (1 + overagePct / 100);
  const stockVolMl = totalWithDeadAndOverageMl / stockFactorX;
  const diluentVolMl = totalWithDeadAndOverageMl - stockVolMl;

  const tableData: TableData = {
    columns: ["Budget Item", "Value"],
    rows: [
      ["Total active wells", String(totalActiveWells)],
      ["Base dispense volume (mL)", baseVolumeMl.toFixed(2)],
      ["Total w/ dead vol + overage (mL)", totalWithDeadAndOverageMl.toFixed(2)],
      [`${stockFactorX}× stock volume (mL)`, stockVolMl.toFixed(3)],
      ["Diluent volume (mL)", diluentVolMl.toFixed(3)],
    ],
  };

  return {
    ok: true,
    totalActiveWells,
    baseVolumeMl,
    totalWithDeadAndOverageMl,
    stockVolMl,
    diluentVolMl,
    tableData,
  };
}
