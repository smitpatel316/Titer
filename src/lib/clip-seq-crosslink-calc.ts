// CLIP-seq / eCLIP RNase I dilution, UV fluence & IP enrichment (Roadmap D4-264).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface ClipRnaseResult {
  dilutionFactor: number;
  stockVolUl: number;
  tableData: TableData;
}

export function computeClipRnaseDilution(input: {
  stockUnitsPerUl: number;
  targetUnitsPerUl: number;
  rxnVolUl?: number;
}): Result<ClipRnaseResult> {
  const stockUnitsPerUl = input?.stockUnitsPerUl;
  const targetUnitsPerUl = input?.targetUnitsPerUl;
  const rxnVolUl = input?.rxnVolUl ?? 50;
  if (
    !Number.isFinite(stockUnitsPerUl) || stockUnitsPerUl <= 0 ||
    !Number.isFinite(targetUnitsPerUl) || targetUnitsPerUl <= 0 ||
    !Number.isFinite(rxnVolUl) || rxnVolUl <= 0 ||
    targetUnitsPerUl > stockUnitsPerUl
  ) {
    return { ok: false, error: "Require positive values and target <= stock concentration." };
  }
  const dilutionFactor = stockUnitsPerUl / targetUnitsPerUl;
  const stockVolUl = (targetUnitsPerUl / stockUnitsPerUl) * rxnVolUl;
  const tableData: TableData = {
    columns: ["CLIP-seq RNase I Titration", "Value"],
    rows: [
      ["Dilution Factor", `${dilutionFactor.toFixed(1)}×`],
      [`Stock Volume (${rxnVolUl} µL total)`, `${stockVolUl.toPrecision(4)} µL`],
    ],
  };
  return finiteOk({ ok: true, dilutionFactor, stockVolUl, tableData });
}

export interface ClipUvResult {
  exposureSec: number;
  tableData: TableData;
}

export function computeClipUvFluence(input: {
  targetMjCm2: number;
  irradianceMwCm2: number;
}): Result<ClipUvResult> {
  const { targetMjCm2, irradianceMwCm2 } = input ?? {};
  if (!Number.isFinite(targetMjCm2) || targetMjCm2 <= 0 || !Number.isFinite(irradianceMwCm2) || irradianceMwCm2 <= 0) {
    return { ok: false, error: "Require target fluence (mJ/cm²) and irradiance (mW/cm²) > 0." };
  }
  const exposureSec = targetMjCm2 / irradianceMwCm2;
  const tableData: TableData = {
    columns: ["CLIP-seq UV Crosslink Timer", "Value"],
    rows: [
      ["Target Fluence / Lamp Power", `${targetMjCm2} mJ/cm² @ ${irradianceMwCm2} mW/cm²`],
      ["Exposure Duration", `${exposureSec.toFixed(1)} s`],
    ],
  };
  return finiteOk({ ok: true, exposureSec, tableData });
}

export interface ClipIpResult {
  foldEnrichment: number;
  log2Fold: number;
  tableData: TableData;
}

export function computeClipIpEnrichment(input: {
  ipCpm: number;
  inputCpm: number;
}): Result<ClipIpResult> {
  const { ipCpm, inputCpm } = input ?? {};
  if (!Number.isFinite(ipCpm) || ipCpm <= 0 || !Number.isFinite(inputCpm) || inputCpm <= 0) {
    return { ok: false, error: "Require IP and Input CPM strictly > 0." };
  }
  const foldEnrichment = ipCpm / inputCpm;
  const log2Fold = Math.log2(foldEnrichment);
  const tableData: TableData = {
    columns: ["CLIP-seq IP vs Input Enrichment", "Value"],
    rows: [
      ["Fold Enrichment (IP / Input)", `${foldEnrichment.toFixed(2)}×`],
      ["log₂ Fold Enrichment", log2Fold.toFixed(2)],
    ],
  };
  return finiteOk({ ok: true, foldEnrichment, log2Fold, tableData });
}
