// Ribosome profiling (Ribo-seq) translation efficiency, RNase I digest & gradient prep (Roadmap D4-246).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface RiboTeResult {
  translationEfficiency: number;
  log2Te: number;
  tableData: TableData;
}

export function computeRiboTranslationEfficiency(input: {
  rpfRpkm: number;
  rnaRpkm: number;
}): Result<RiboTeResult> {
  const { rpfRpkm, rnaRpkm } = input ?? {};
  if (!Number.isFinite(rpfRpkm) || !Number.isFinite(rnaRpkm) || rpfRpkm <= 0 || rnaRpkm <= 0) {
    return { ok: false, error: "Require RPF RPKM and RNA-seq RPKM strictly > 0." };
  }
  const translationEfficiency = rpfRpkm / rnaRpkm;
  const log2Te = Math.log2(translationEfficiency);

  const tableData: TableData = {
    columns: ["Ribo-seq Translation Efficiency", "Value"],
    rows: [
      ["TE (RPF RPKM / RNA RPKM)", String(Number(translationEfficiency.toPrecision(4)))],
      ["log₂(TE)", log2Te.toFixed(3)],
    ],
  };

  return finiteOk({ ok: true, translationEfficiency, log2Te, tableData });
}

export interface RiboRnaseResult {
  rnaseUnits: number;
  stockUl: number;
  tableData: TableData;
}

export function computeRiboFootprintRnaseDigest(input: {
  rnaMassUg: number;
  unitsPerUg?: number;
  stockUnitsPerUl?: number;
}): Result<RiboRnaseResult> {
  const rnaMassUg = input?.rnaMassUg;
  const unitsPerUg = input?.unitsPerUg ?? 0.5;
  const stockUnitsPerUl = input?.stockUnitsPerUl ?? 100;
  if (
    !Number.isFinite(rnaMassUg) || rnaMassUg <= 0 ||
    !Number.isFinite(unitsPerUg) || unitsPerUg <= 0 ||
    !Number.isFinite(stockUnitsPerUl) || stockUnitsPerUl <= 0
  ) {
    return { ok: false, error: "Require RNA mass, units/µg, and stock U/µL > 0." };
  }
  const rnaseUnits = rnaMassUg * unitsPerUg;
  const stockUl = rnaseUnits / stockUnitsPerUl;

  const tableData: TableData = {
    columns: ["RNase I Footprinting Digest", "Value"],
    rows: [
      ["Total RNase I Units", `${rnaseUnits.toFixed(2)} U`],
      [`Stock Volume (${stockUnitsPerUl} U/µL)`, `${String(Number(stockUl.toPrecision(4)))} µL`],
    ],
  };

  return finiteOk({ ok: true, rnaseUnits, stockUl, tableData });
}

export interface RiboGradientResult {
  sucroseMassG: number;
  totalVolMl: number;
  tableData: TableData;
}

export function computeRiboSucroseGradientPrep(input: {
  targetPctWV: number;
  totalVolMl: number;
}): Result<RiboGradientResult> {
  const { targetPctWV, totalVolMl } = input ?? {};
  if (!Number.isFinite(targetPctWV) || targetPctWV <= 0 || targetPctWV > 65 || !Number.isFinite(totalVolMl) || totalVolMl <= 0) {
    return { ok: false, error: "Require sucrose % (w/v) in (0, 65] and total volume > 0 mL." };
  }
  const sucroseMassG = (targetPctWV / 100) * totalVolMl;

  const tableData: TableData = {
    columns: [`${targetPctWV}% Sucrose Cushion/Gradient`, "Value"],
    rows: [
      ["Sucrose Mass (w/v)", `${String(Number(sucroseMassG.toPrecision(4)))} g`],
      ["Final Volume (bring to)", `${String(Number(totalVolMl.toPrecision(4)))} mL`],
    ],
  };

  return finiteOk({ ok: true, sucroseMassG, totalVolMl, tableData });
}
