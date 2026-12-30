// Mammalian CHO Transient Transfection PEI/DNA, Feed & qP (Roadmap D4-208).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface PeiDnaResult {
  dnaMg: number;
  peiMg: number;
  dnaVolMl: number;
  peiVolMl: number;
  tableData: TableData;
}

export function computePeiDnaComplexMix(input: {
  cultureVolL: number;
  dnaMgPerL?: number;
  peiToDnaRatio?: number;
  dnaStockMgMl?: number;
  peiStockMgMl?: number;
}): Result<PeiDnaResult> {
  const volL = input?.cultureVolL;
  const dnaPerL = input?.dnaMgPerL ?? 1.0;
  const ratio = input?.peiToDnaRatio ?? 3.0;
  const dnaStock = input?.dnaStockMgMl ?? 1.0;
  const peiStock = input?.peiStockMgMl ?? 1.0;
  if ([volL, dnaPerL, ratio, dnaStock, peiStock].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "All PEI/DNA transient transfection inputs must be positive." };
  }
  const dnaMg = volL * dnaPerL;
  const peiMg = dnaMg * ratio;
  const dnaVolMl = dnaMg / dnaStock;
  const peiVolMl = peiMg / peiStock;
  const tableData: TableData = {
    columns: ["CHO PEI/DNA Complex", "Value"],
    rows: [
      ["Plasmid DNA mass / vol", `${dnaMg.toFixed(2)} mg (${dnaVolMl.toFixed(2)} mL)`],
      [`PEI (${ratio}:1 w/w) mass / vol`, `${peiMg.toFixed(2)} mg (${peiVolMl.toFixed(2)} mL)`],
    ],
  };
  return finiteOk({ ok: true, dnaMg, peiMg, dnaVolMl, peiVolMl, tableData });
}

export interface ChoFeedResult {
  feedVolMl: number;
  enhancerVolUl: number;
  tableData: TableData;
}

export function computeChoFeedEnhancer(input: {
  cultureVolMl: number;
  feedPct?: number;
  enhancerMmFinal?: number;
  enhancerStockMm?: number;
}): Result<ChoFeedResult> {
  const { cultureVolMl } = input ?? {};
  const feedPct = input?.feedPct ?? 5.0;
  const finalMm = input?.enhancerMmFinal ?? 3.0;
  const stockMm = input?.enhancerStockMm ?? 500;
  if ([cultureVolMl, feedPct, finalMm, stockMm].some((v) => !Number.isFinite(v)) ||
      cultureVolMl <= 0 || feedPct < 0 || feedPct > 100 || finalMm < 0 || stockMm <= 0 || finalMm >= stockMm) {
    return { ok: false, error: "Require positive volume/stock, feed in [0, 100]%, and enhancer final < stock." };
  }
  const feedVolMl = cultureVolMl * (feedPct / 100);
  // Exact dilution (added volume dilutes itself): V = base*F/(S-F).
  const enhancerVolUl = finalMm === 0 ? 0 : ((cultureVolMl * finalMm) / (stockMm - finalMm)) * 1000;
  if (!Number.isFinite(feedVolMl) || !Number.isFinite(enhancerVolUl)) {
    return { ok: false, error: "CHO feed/enhancer volumes overflowed to a non-finite value; rescale the inputs." };
  }
  const tableData: TableData = {
    columns: ["CHO Feed & Enhancer", "Volume"],
    rows: [
      [`Feed bolus (${feedPct}% v/v)`, `${feedVolMl.toFixed(1)} mL`],
      [`Enhancer (e.g. VPA, ${finalMm} mM)`, `${enhancerVolUl.toFixed(0)} µL`],
    ],
  };
  return finiteOk({ ok: true, feedVolMl, enhancerVolUl, tableData });
}

export interface SpecificQpResult {
  qpPgCellDay: number;
  tableData: TableData;
}

export function computeTiterSpecificQp(input: {
  titerMgL: number;
  ivcdMillionCellsDayMl: number;
}): Result<SpecificQpResult> {
  const { titerMgL, ivcdMillionCellsDayMl } = input ?? {};
  if (!Number.isFinite(titerMgL) || !Number.isFinite(ivcdMillionCellsDayMl) || titerMgL < 0 || ivcdMillionCellsDayMl <= 0) {
    return { ok: false, error: "Require titer >= 0 mg/L and IVCD > 0." };
  }
  // (mg/L = ug/mL = 1e6 pg/mL) / (1e6 cells*day/mL) = pg/cell/day
  const qpPgCellDay = titerMgL / ivcdMillionCellsDayMl;
  if (!Number.isFinite(qpPgCellDay)) return { ok: false, error: "q_P overflowed to a non-finite value; rescale the inputs." };
  const tableData: TableData = {
    columns: ["CHO Productivity (q_P)", "Value"],
    rows: [
      ["Harvest titer", `${titerMgL.toFixed(1)} mg/L`],
      ["Specific productivity q_P", `${qpPgCellDay.toFixed(2)} pg/cell/day`],
    ],
  };
  return finiteOk({ ok: true, qpPgCellDay, tableData });
}
