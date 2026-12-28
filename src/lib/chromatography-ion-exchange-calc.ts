// Ion-Exchange Chromatography (IEX) Resin pH, Salt Gradient & DBC Load Sizing (Roadmap D4-118).
import type { TableData } from "../store/types";

export type Result<T> = { ok: true } & T | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface IexResinPhResult {
  netChargeSign: "positive" | "negative" | "neutral";
  recommendedResin: string;
  targetBufferPh: number;
  deltaPh: number;
  tableData: TableData;
}

export function computeIexResinPh(input: { proteinPi: number; bufferPh: number }): Result<IexResinPhResult> {
  const { proteinPi, bufferPh } = input ?? {};
  if (!Number.isFinite(proteinPi) || proteinPi < 2 || proteinPi > 13 || !Number.isFinite(bufferPh) || bufferPh < 2 || bufferPh > 13) {
    return { ok: false, error: "pI and buffer pH must be in [2, 13]." };
  }
  const deltaPh = bufferPh - proteinPi;
  const netChargeSign = deltaPh > 0.5 ? "negative" : deltaPh < -0.5 ? "positive" : "neutral";
  const recommendedResin = netChargeSign === "negative"
    ? "Anion exchanger (Q / DEAE)"
    : netChargeSign === "positive"
      ? "Cation exchanger (SP / CM)"
      : "Near pI (shift pH ≥ 1 unit from pI)";
  const targetBufferPh = deltaPh >= 0 ? Math.min(10, proteinPi + 1.5) : Math.max(4, proteinPi - 1.5);
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["pH − pI", deltaPh.toFixed(2)],
      ["Net protein charge", netChargeSign],
      ["Recommended resin", recommendedResin],
    ],
  };
  return { ok: true, netChargeSign, recommendedResin, targetBufferPh, deltaPh, tableData };
}

export interface SaltGradientResult {
  gradientVolMl: number;
  durationMin: number;
  slopeMmPerMl: number;
  slopeMmPerCv: number;
  tableData: TableData;
}

export function computeSaltGradientCv(input: {
  columnVolMl: number;
  gradientCv: number;
  flowRateMlMin: number;
  startSaltMm: number;
  endSaltMm: number;
}): Result<SaltGradientResult> {
  const { columnVolMl, gradientCv, flowRateMlMin, startSaltMm, endSaltMm } = input ?? {};
  if (!Number.isFinite(columnVolMl) || columnVolMl <= 0 || !Number.isFinite(gradientCv) || gradientCv <= 0 || !Number.isFinite(flowRateMlMin) || flowRateMlMin <= 0) {
    return { ok: false, error: "columnVolMl, gradientCv, and flowRateMlMin must be > 0." };
  }
  if (!Number.isFinite(startSaltMm) || !Number.isFinite(endSaltMm) || startSaltMm < 0 || endSaltMm <= startSaltMm) {
    return { ok: false, error: "Require 0 <= startSaltMm < endSaltMm." };
  }
  const gradientVolMl = columnVolMl * gradientCv;
  const durationMin = gradientVolMl / flowRateMlMin;
  const slopeMmPerCv = (endSaltMm - startSaltMm) / gradientCv;
  const slopeMmPerMl = (endSaltMm - startSaltMm) / gradientVolMl;
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Gradient volume (mL)", gradientVolMl.toFixed(1)],
      ["Run time (min)", durationMin.toFixed(1)],
      ["Slope (mM / CV)", slopeMmPerCv.toFixed(2)],
      ["Slope (mM / mL)", slopeMmPerMl.toFixed(3)],
    ],
  };
  return { ok: true, gradientVolMl, durationMin, slopeMmPerMl, slopeMmPerCv, tableData };
}

export interface DbcLoadResult {
  minColumnVolMl: number;
  maxLoadMg: number;
  cyclesNeeded: number;
  tableData: TableData;
}

export function computeDbcLoadSizing(input: {
  proteinMassMg: number;
  dbcMgMl: number;
  safetyFactor?: number;
  columnVolMl?: number;
}): Result<DbcLoadResult> {
  const { proteinMassMg, dbcMgMl, safetyFactor = 0.8, columnVolMl = 5 } = input ?? {};
  if (!Number.isFinite(proteinMassMg) || proteinMassMg <= 0 || !Number.isFinite(dbcMgMl) || dbcMgMl <= 0 || !Number.isFinite(columnVolMl) || columnVolMl <= 0) {
    return { ok: false, error: "proteinMassMg, dbcMgMl, and columnVolMl must be > 0." };
  }
  if (!Number.isFinite(safetyFactor) || safetyFactor <= 0 || safetyFactor > 1) {
    return { ok: false, error: "safetyFactor must be in (0, 1]." };
  }
  const effectiveDbc = dbcMgMl * safetyFactor;
  const minColumnVolMl = proteinMassMg / effectiveDbc;
  const maxLoadMg = columnVolMl * effectiveDbc;
  const cyclesNeeded = Math.max(1, Math.ceil(proteinMassMg / maxLoadMg));
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Min column volume (mL)", minColumnVolMl.toFixed(2)],
      [`Max load on ${columnVolMl} mL col (mg)`, maxLoadMg.toFixed(1)],
      ["Cycles required", String(cyclesNeeded)],
    ],
  };
  return { ok: true, minColumnVolMl, maxLoadMg, cyclesNeeded, tableData };
}
