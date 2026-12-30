// Yeast two-hybrid (Y2H) mating efficiency, library coverage & 3-AT titration (Roadmap D4-232).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface Y2hMatingResult {
  matingEfficiencyPct: number;
  diploidsPerMl: number;
  limitingHaploidPerMl: number;
  tableData: TableData;
}

export function computeY2hMatingEfficiency(input: {
  diploidsPerMl: number;
  baitPerMl: number;
  preyPerMl: number;
}): Result<Y2hMatingResult> {
  const { diploidsPerMl, baitPerMl, preyPerMl } = input ?? {};
  if ([diploidsPerMl, baitPerMl, preyPerMl].some((v) => !Number.isFinite(v)) ||
      diploidsPerMl < 0 || baitPerMl <= 0 || preyPerMl <= 0) {
    return { ok: false, error: "Require diploids >= 0 and haploid titers > 0 CFU/mL." };
  }
  const limitingHaploidPerMl = Math.min(baitPerMl, preyPerMl);
  const matingEfficiencyPct = (diploidsPerMl / limitingHaploidPerMl) * 100;

  const tableData: TableData = {
    columns: ["Y2H Mating Efficiency", "Value"],
    rows: [
      ["Limiting Haploid Titer", `${limitingHaploidPerMl.toExponential(2)} CFU/mL`],
      ["Diploid Titer", `${diploidsPerMl.toExponential(2)} CFU/mL`],
      ["Mating Efficiency (%)", `${matingEfficiencyPct.toFixed(2)}%`],
    ],
  };

  return finiteOk({ ok: true, matingEfficiencyPct, diploidsPerMl, limitingHaploidPerMl, tableData });
}

export interface LibraryCoverageResult {
  foldCoverage: number;
  probPresentPct: number;
  tableData: TableData;
}

export function computeLibraryScreenCoverage(input: {
  totalDiploidsScreened: number;
  libraryComplexity: number;
}): Result<LibraryCoverageResult> {
  const { totalDiploidsScreened, libraryComplexity } = input ?? {};
  if (!Number.isFinite(totalDiploidsScreened) || !Number.isFinite(libraryComplexity) ||
      totalDiploidsScreened < 0 || libraryComplexity <= 0) {
    return { ok: false, error: "Require diploids screened >= 0 and library complexity > 0." };
  }
  const foldCoverage = totalDiploidsScreened / libraryComplexity;
  const probPresentPct = (1 - Math.exp(-foldCoverage)) * 100;

  const tableData: TableData = {
    columns: ["Y2H Library Screen Coverage", "Value"],
    rows: [
      ["Fold Library Coverage", `${foldCoverage.toFixed(2)}×`],
      ["Clarke-Carbon Clone Probability", `${probPresentPct.toFixed(2)}%`],
    ],
  };

  return finiteOk({ ok: true, foldCoverage, probPresentPct, tableData });
}

export interface ThreeAtResult {
  stockVolUl: number;
  mediaTopUpUl: number;
  tableData: TableData;
}

export function computeThreeAtTitration(input: {
  targetMm: number;
  stockMm?: number;
  plateVolMl?: number;
}): Result<ThreeAtResult> {
  const targetMm = input?.targetMm;
  const stockMm = input?.stockMm ?? 1000; // 1 M 3-AT
  const plateVolMl = input?.plateVolMl ?? 25;
  if ([targetMm, stockMm, plateVolMl].some((v) => !Number.isFinite(v)) ||
      targetMm < 0 || stockMm <= 0 || plateVolMl <= 0 || targetMm > stockMm) {
    return { ok: false, error: "Require 0 <= target <= stock mM and plate volume > 0 mL." };
  }
  const stockVolUl = ((targetMm * plateVolMl) / stockMm) * 1000;
  const mediaTopUpUl = plateVolMl * 1000 - stockVolUl;

  const tableData: TableData = {
    columns: ["3-AT Autoactivation Plate Prep", "Value"],
    rows: [
      [`${targetMm} mM 3-AT Stock (${stockMm} mM)`, `${stockVolUl.toFixed(1)} µL`],
      ["Molten SD-Agar Volume", `${(mediaTopUpUl / 1000).toFixed(2)} mL`],
    ],
  };

  return finiteOk({ ok: true, stockVolUl, mediaTopUpUl, tableData });
}
