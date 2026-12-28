// Yeast LiAc/PEG Transformation Master Mix, OD600 Harvest & CFU Efficiency (Roadmap D4-142).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface LiAcPegMixResult {
  pegUl: number;
  liAcUl: number;
  ssDnaUl: number;
  totalUl: number;
  tableData: TableData;
}

export function computeLiAcPegMix(input: {
  reactions: number;
  overagePct?: number;
  peg50UlPerRxn?: number;
  liAc1MUlPerRxn?: number;
  ssDnaUlPerRxn?: number;
}): Result<LiAcPegMixResult> {
  const reactions = input?.reactions;
  const overagePct = input?.overagePct ?? 10;
  const peg = input?.peg50UlPerRxn ?? 240;
  const liAc = input?.liAc1MUlPerRxn ?? 36;
  const ssDna = input?.ssDnaUlPerRxn ?? 50;
  if ([reactions, overagePct, peg, liAc, ssDna].some((v) => !Number.isFinite(v)) || reactions < 1 || overagePct < 0 || peg <= 0 || liAc <= 0 || ssDna <= 0) {
    return { ok: false, error: "Require reactions >= 1, overage >= 0%, and positive volumes." };
  }
  const mult = reactions * (1 + overagePct / 100);
  const pegUl = peg * mult;
  const liAcUl = liAc * mult;
  const ssDnaUl = ssDna * mult;
  const totalUl = pegUl + liAcUl + ssDnaUl;
  const tableData: TableData = {
    columns: ["LiAc/PEG Master Mix", "Volume (µL)"],
    rows: [
      ["50% w/v PEG 3350", pegUl.toFixed(1)],
      ["1.0 M LiAc", liAcUl.toFixed(1)],
      ["Boiled ssDNA (2 mg/mL)", ssDnaUl.toFixed(1)],
      [`Total (${reactions} rxn + ${overagePct}%)`, totalUl.toFixed(1)],
    ],
  };
  return { ok: true, pegUl, liAcUl, ssDnaUl, totalUl, tableData };
}

export interface Od600HarvestResult {
  cellsPerMl: number;
  harvestVolMl: number;
  tableData: TableData;
}

export function computeOd600HarvestPrep(input: {
  targetCellsTotal: number;
  currentOd600: number;
  cellsPerMlAtOd1?: number;
}): Result<Od600HarvestResult> {
  const { targetCellsTotal, currentOd600 } = input ?? {};
  const cOd1 = input?.cellsPerMlAtOd1 ?? 1e7;
  if ([targetCellsTotal, currentOd600, cOd1].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "All OD600 harvest inputs must be positive finite numbers." };
  }
  const cellsPerMl = currentOd600 * cOd1;
  const harvestVolMl = targetCellsTotal / cellsPerMl;
  const tableData: TableData = {
    columns: ["Yeast Harvest Prep", "Value"],
    rows: [
      ["Culture density", `${cellsPerMl.toExponential(2)} cells/mL`],
      ["Harvest volume needed", `${harvestVolMl.toFixed(2)} mL`],
    ],
  };
  return { ok: true, cellsPerMl, harvestVolMl, tableData };
}

export interface CfuEfficiencyResult {
  totalTransformants: number;
  effCfuPerUg: number;
  tableData: TableData;
}

export function computeCfuEfficiencyLib(input: {
  colonyCount: number;
  dilutionFactor: number;
  plateVolUl: number;
  totalRecoveryUl: number;
  dnaUg: number;
}): Result<CfuEfficiencyResult> {
  const { colonyCount, dilutionFactor, plateVolUl, totalRecoveryUl, dnaUg } = input ?? {};
  if ([colonyCount, dilutionFactor, plateVolUl, totalRecoveryUl, dnaUg].some((v) => !Number.isFinite(v)) ||
      colonyCount < 0 || dilutionFactor <= 0 || plateVolUl <= 0 || totalRecoveryUl <= 0 || dnaUg <= 0) {
    return { ok: false, error: "Require colonies >= 0 and positive dilution, volumes, and DNA mass." };
  }
  const totalTransformants = colonyCount * dilutionFactor * (totalRecoveryUl / plateVolUl);
  const effCfuPerUg = totalTransformants / dnaUg;
  const tableData: TableData = {
    columns: ["Transformation Efficiency", "Value"],
    rows: [
      ["Total transformants", `${totalTransformants.toExponential(2)} CFU`],
      ["Efficiency", `${effCfuPerUg.toExponential(2)} CFU/µg`],
    ],
  };
  return { ok: true, totalTransformants, effCfuPerUg, tableData };
}