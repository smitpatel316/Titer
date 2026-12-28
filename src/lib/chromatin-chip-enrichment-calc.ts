// ChIP-qPCR % Input, Fold Enrichment & Exogenous Spike-In Normalization (Roadmap D4-112).
import type { TableData } from "../store/types";

export type Result<T> = { ok: true } & T | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface ChipPercentInputResult {
  adjustedInputCt: number;
  deltaCt: number;
  percentInput: number;
  tableData: TableData;
}

export function computeChipPercentInput(input: {
  ctIp: number;
  ctInput: number;
  inputFractionPct: number;
  efficiency?: number;
}): Result<ChipPercentInputResult> {
  const { ctIp, ctInput, inputFractionPct, efficiency = 2 } = input ?? {};
  if (!Number.isFinite(ctIp) || !Number.isFinite(ctInput) || ctIp <= 0 || ctInput <= 0) {
    return { ok: false, error: "Ct values must be finite and > 0." };
  }
  if (!Number.isFinite(inputFractionPct) || inputFractionPct <= 0 || inputFractionPct > 100) {
    return { ok: false, error: "inputFractionPct must be in (0, 100]." };
  }
  if (!Number.isFinite(efficiency) || efficiency <= 1 || efficiency > 2.5) {
    return { ok: false, error: "Amplification efficiency base must be in (1, 2.5]." };
  }
  const dilutionFactor = 100 / inputFractionPct;
  const adjustedInputCt = ctInput - Math.log(dilutionFactor) / Math.log(efficiency);
  const deltaCt = adjustedInputCt - ctIp;
  const percentInput = 100 * Math.pow(efficiency, deltaCt);
  if (!Number.isFinite(percentInput)) return { ok: false, error: "% Input overflowed the finite range; check Ct values." };
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Dilution factor", `${dilutionFactor.toFixed(1)}×`],
      ["Adjusted Input Ct", adjustedInputCt.toFixed(2)],
      ["ΔCt (adj Input − IP)", deltaCt.toFixed(2)],
      ["% Input", `${percentInput.toFixed(3)}%`],
    ],
  };
  return { ok: true, adjustedInputCt, deltaCt, percentInput, tableData };
}

export interface ChipFoldResult {
  deltaCt: number;
  foldEnrichment: number;
  log2Fold: number;
  tableData: TableData;
}

export function computeChipFoldEnrichment(input: {
  ctIp: number;
  ctIgg: number;
  efficiency?: number;
}): Result<ChipFoldResult> {
  const { ctIp, ctIgg, efficiency = 2 } = input ?? {};
  if (!Number.isFinite(ctIp) || !Number.isFinite(ctIgg) || ctIp <= 0 || ctIgg <= 0) {
    return { ok: false, error: "Ct_IP and Ct_IgG must be > 0." };
  }
  if (!Number.isFinite(efficiency) || efficiency <= 1 || efficiency > 2.5) {
    return { ok: false, error: "efficiency must be in (1, 2.5]." };
  }
  const deltaCt = ctIgg - ctIp;
  const foldEnrichment = Math.pow(efficiency, deltaCt);
  if (!Number.isFinite(foldEnrichment)) return { ok: false, error: "Fold enrichment overflowed the finite range; check Ct values." };
  const log2Fold = Math.log2(foldEnrichment);
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["ΔCt (IgG − IP)", deltaCt.toFixed(2)],
      ["Fold Enrichment over IgG", `${foldEnrichment.toFixed(2)}×`],
      ["log₂ Fold Enrichment", log2Fold.toFixed(2)],
    ],
  };
  return { ok: true, deltaCt, foldEnrichment, log2Fold, tableData };
}

export interface ChipSpikeinResult {
  rrpmFactor: number;
  normalizedSignal: number;
  referenceRatio: number;
  tableData: TableData;
}

export function computeChipSpikeinScale(input: {
  spikeReadsSample: number;
  spikeReadsRef: number;
  targetSignal: number;
}): Result<ChipSpikeinResult> {
  const { spikeReadsSample, spikeReadsRef, targetSignal } = input ?? {};
  if (!Number.isFinite(spikeReadsSample) || spikeReadsSample <= 0 || !Number.isFinite(spikeReadsRef) || spikeReadsRef <= 0) {
    return { ok: false, error: "Spike-in read counts must be > 0." };
  }
  if (!Number.isFinite(targetSignal) || targetSignal < 0) return { ok: false, error: "targetSignal must be >= 0." };
  // Orlando et al. (2014) ChIP-Rx reference-adjusted scaling factor
  const rrpmFactor = spikeReadsRef / spikeReadsSample;
  const referenceRatio = spikeReadsSample / spikeReadsRef;
  const normalizedSignal = targetSignal * rrpmFactor;
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["ChIP-Rx scale factor (ref / sample)", rrpmFactor.toFixed(4)],
      ["Spike-in ratio (sample / ref)", referenceRatio.toFixed(4)],
      ["Normalized signal", normalizedSignal.toFixed(2)],
    ],
  };
  return { ok: true, rrpmFactor, normalizedSignal, referenceRatio, tableData };
}
