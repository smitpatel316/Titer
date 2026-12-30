// Phenytoin Sheiner-Tozer hypoalbuminemia, Winter-Tozer renal & free fraction PK (Roadmap D4-233).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface SheinerTozerResult {
  correctedTotalMcgMl: number;
  divisor: number;
  tableData: TableData;
}

export function computeSheinerTozerCorrected(input: {
  measuredTotalMcgMl: number;
  albuminGDl: number;
  normalAlbuminGDl?: number;
}): Result<SheinerTozerResult> {
  const measuredTotalMcgMl = input?.measuredTotalMcgMl;
  const albuminGDl = input?.albuminGDl;
  const normalAlbuminGDl = input?.normalAlbuminGDl ?? 4.4;
  if ([measuredTotalMcgMl, albuminGDl, normalAlbuminGDl].some((v) => !Number.isFinite(v) || v <= 0) || albuminGDl > 7) {
    return { ok: false, error: "Require measured phenytoin > 0 µg/mL and albumin in (0, 7] g/dL." };
  }
  const divisor = (0.2 * albuminGDl) / (normalAlbuminGDl / 4.4) + 0.1;
  const correctedTotalMcgMl = measuredTotalMcgMl / divisor;

  const tableData: TableData = {
    columns: ["Sheiner-Tozer Correction", "Value"],
    rows: [
      ["Measured Total Phenytoin", `${measuredTotalMcgMl.toFixed(2)} µg/mL`],
      ["Correction Divisor (0.2·Alb + 0.1)", divisor.toFixed(3)],
      ["Adjusted Total Phenytoin", `${correctedTotalMcgMl.toFixed(2)} µg/mL`],
    ],
  };

  return finiteOk({ ok: true, correctedTotalMcgMl, divisor, tableData });
}

export interface WinterTozerRenalResult {
  correctedTotalMcgMl: number;
  divisor: number;
  tableData: TableData;
}

export function computeWinterTozerRenal(input: {
  measuredTotalMcgMl: number;
  albuminGDl: number;
}): Result<WinterTozerRenalResult> {
  const { measuredTotalMcgMl, albuminGDl } = input ?? {};
  if (!Number.isFinite(measuredTotalMcgMl) || measuredTotalMcgMl <= 0 || !Number.isFinite(albuminGDl) || albuminGDl <= 0 || albuminGDl > 7) {
    return { ok: false, error: "Require measured phenytoin > 0 µg/mL and albumin in (0, 7] g/dL." };
  }
  // ESRD / CrCl < 10 mL/min uses coefficient 0.1 instead of 0.2
  const divisor = 0.1 * albuminGDl + 0.1;
  const correctedTotalMcgMl = measuredTotalMcgMl / divisor;

  const tableData: TableData = {
    columns: ["Winter-Tozer ESRD Correction", "Value"],
    rows: [
      ["Measured Total Phenytoin", `${measuredTotalMcgMl.toFixed(2)} µg/mL`],
      ["ESRD Divisor (0.1·Alb + 0.1)", divisor.toFixed(3)],
      ["Adjusted Total Phenytoin", `${correctedTotalMcgMl.toFixed(2)} µg/mL`],
    ],
  };

  return finiteOk({ ok: true, correctedTotalMcgMl, divisor, tableData });
}

export interface PhenytoinFreeResult {
  freeFractionPct: number;
  therapeuticStatus: string;
  tableData: TableData;
}

export function computePhenytoinFreeFraction(input: {
  freeMcgMl: number;
  totalMcgMl: number;
}): Result<PhenytoinFreeResult> {
  const { freeMcgMl, totalMcgMl } = input ?? {};
  if (!Number.isFinite(freeMcgMl) || !Number.isFinite(totalMcgMl) || freeMcgMl < 0 || totalMcgMl <= 0 || freeMcgMl > totalMcgMl) {
    return { ok: false, error: "Require total > 0 and 0 <= free <= total µg/mL." };
  }
  const freeFractionPct = (freeMcgMl / totalMcgMl) * 100;
  const therapeuticStatus = freeMcgMl < 1 ? "Subtherapeutic (<1 µg/mL)" : freeMcgMl <= 2 ? "Therapeutic (1–2 µg/mL)" : "Supratherapeutic (>2 µg/mL)";

  const tableData: TableData = {
    columns: ["Phenytoin Free Fraction", "Value"],
    rows: [
      ["Free Fraction (%)", `${freeFractionPct.toFixed(2)}% (normal ~10%)`],
      ["Free Phenytoin Status", therapeuticStatus],
    ],
  };

  return finiteOk({ ok: true, freeFractionPct, therapeuticStatus, tableData });
}
