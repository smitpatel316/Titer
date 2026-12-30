// Proteomics Trypsin Digestion, DTT/IAA Alkylation & C18 StageTip Load (Roadmap D4-210).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface TrypsinPrepResult {
  trypsinUg: number;
  stockVolUl: number;
  tableData: TableData;
}

export function computeTrypsinRatioPrep(input: {
  proteinUg: number;
  substrateToEnzymeRatio?: number;
  trypsinStockUgUl?: number;
}): Result<TrypsinPrepResult> {
  const proteinUg = input?.proteinUg;
  const ratio = input?.substrateToEnzymeRatio ?? 50;
  const stock = input?.trypsinStockUgUl ?? 0.5;
  if ([proteinUg, ratio, stock].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Protein mass, ratio, and trypsin stock must be positive." };
  }
  const trypsinUg = proteinUg / ratio;
  const stockVolUl = trypsinUg / stock;
  const tableData: TableData = {
    columns: ["Trypsin Digestion Prep", "Value"],
    rows: [
      [`Trypsin mass (1:${ratio} w/w)`, `${trypsinUg.toFixed(2)} µg`],
      [`Stock volume (${stock} µg/µL)`, `${stockVolUl.toFixed(2)} µL`],
    ],
  };
  return finiteOk({ ok: true, trypsinUg, stockVolUl, tableData });
}

export interface DttIaaResult {
  dttVolUl: number;
  iaaVolUl: number;
  tableData: TableData;
}

export function computeDttIaaAlkylation(input: {
  sampleVolUl: number;
  dttFinalMm?: number;
  dttStockMm?: number;
  iaaFinalMm?: number;
  iaaStockMm?: number;
}): Result<DttIaaResult> {
  const vol = input?.sampleVolUl;
  const dttF = input?.dttFinalMm ?? 10;
  const dttS = input?.dttStockMm ?? 500;
  const iaaF = input?.iaaFinalMm ?? 25;
  const iaaS = input?.iaaStockMm ?? 500;
  if ([vol, dttF, dttS, iaaF, iaaS].some((v) => !Number.isFinite(v) || v <= 0) || dttF >= dttS || iaaF >= iaaS) {
    return { ok: false, error: "Require positive volumes/concentrations with final < stock." };
  }
  // Exact dilution: added volume dilutes itself, so V = base*F/(S-F).
  // base*F/S understates the volume and the achieved final concentration
  // falls short of the label (400 mM from 500 mM stock achieved only
  // 222 mM under the old formula).
  const dttVolUl = (vol * dttF) / (dttS - dttF);
  const iaaVolUl = ((vol + dttVolUl) * iaaF) / (iaaS - iaaF);
  if (!Number.isFinite(dttVolUl) || !Number.isFinite(iaaVolUl)) {
    return { ok: false, error: "DTT/IAA volumes overflowed to a non-finite value; rescale the inputs." };
  }
  const tableData: TableData = {
    columns: ["Reduction / Alkylation", "Volume (µL)"],
    rows: [
      [`DTT (${dttF} mM final)`, dttVolUl.toFixed(2)],
      [`IAA (${iaaF} mM final, dark)`, iaaVolUl.toFixed(2)],
    ],
  };
  return finiteOk({ ok: true, dttVolUl, iaaVolUl, tableData });
}

export interface StageTipResult {
  disksNeeded: number;
  loadPct: number;
  tableData: TableData;
}

export function computeC18StageTipLoad(input: {
  peptideUg: number;
  capacityPerDiskUg?: number;
}): Result<StageTipResult> {
  const ug = input?.peptideUg;
  const cap = input?.capacityPerDiskUg ?? 10;
  if (!Number.isFinite(ug) || ug <= 0 || !Number.isFinite(cap) || cap <= 0) {
    return { ok: false, error: "Peptide mass and disk capacity must be positive." };
  }
  const disksNeeded = Math.max(1, Math.ceil(ug / cap));
  if (!Number.isFinite(disksNeeded)) return { ok: false, error: "StageTip disk count overflowed; rescale the inputs." };
  const loadPct = (ug / (disksNeeded * cap)) * 100;
  const tableData: TableData = {
    columns: ["C18 StageTip Capacity", "Value"],
    rows: [
      ["C18 membrane disks needed", `${disksNeeded}`],
      ["Capacity utilization", `${loadPct.toFixed(1)}%`],
    ],
  };
  return finiteOk({ ok: true, disksNeeded, loadPct, tableData });
}
