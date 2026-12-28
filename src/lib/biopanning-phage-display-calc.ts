// Phage Display Biopanning Diversity, Enrichment & A269 Virions (Roadmap D4-138).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface LibraryDiversityResult {
  totalInputPhage: number;
  foldCoverage: number;
  clarkeCarbonProbPct: number;
  tableData: TableData;
}

export function computeLibraryDiversityCov(input: {
  libraryDiversity: number;
  inputTiterCfuMl: number;
  volumeMl: number;
}): Result<LibraryDiversityResult> {
  const { libraryDiversity, inputTiterCfuMl, volumeMl } = input ?? {};
  if ([libraryDiversity, inputTiterCfuMl, volumeMl].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Diversity, titer, and volume must be positive finite numbers." };
  }
  const totalInputPhage = inputTiterCfuMl * volumeMl;
  const foldCoverage = totalInputPhage / libraryDiversity;
  const clarkeCarbonProbPct = (1 - Math.exp(-foldCoverage)) * 100;
  const tableData: TableData = {
    columns: ["Library Metric", "Value"],
    rows: [
      ["Total input phage", totalInputPhage.toExponential(2)],
      ["Fold coverage", `${foldCoverage.toFixed(1)}×`],
      ["Clarke-Carbon P(clone seen)", `${clarkeCarbonProbPct.toFixed(2)}%`],
    ],
  };
  return { ok: true, totalInputPhage, foldCoverage, clarkeCarbonProbPct, tableData };
}

export interface PanningEnrichmentResult {
  recoveryPct: number;
  enrichmentFactor: number;
  tableData: TableData;
}

export function computePanningEnrichment(input: {
  inputPfu: number;
  outputTargetPfu: number;
  outputControlPfu: number;
}): Result<PanningEnrichmentResult> {
  const { inputPfu, outputTargetPfu, outputControlPfu } = input ?? {};
  if ([inputPfu, outputTargetPfu, outputControlPfu].some((v) => !Number.isFinite(v)) || inputPfu <= 0 || outputTargetPfu < 0 || outputControlPfu <= 0) {
    return { ok: false, error: "Require inputPfu > 0, outputTargetPfu >= 0, outputControlPfu > 0." };
  }
  const recoveryPct = (outputTargetPfu / inputPfu) * 100;
  const enrichmentFactor = outputTargetPfu / outputControlPfu;
  const tableData: TableData = {
    columns: ["Panning Metric", "Value"],
    rows: [
      ["Output / Input recovery", `${recoveryPct.toExponential(2)}%`],
      ["Target / Control enrichment", `${enrichmentFactor.toFixed(1)}×`],
    ],
  };
  return { ok: true, recoveryPct, enrichmentFactor, tableData };
}

export interface PhageA269Result {
  virionsPerMl: number;
  tableData: TableData;
}

export function computePhageA269Virions(input: {
  a269: number;
  a320: number;
  dilutionFactor?: number;
  genomeLengthNt?: number;
}): Result<PhageA269Result> {
  const { a269, a320 } = input ?? {};
  const dil = input?.dilutionFactor ?? 1;
  const nt = input?.genomeLengthNt ?? 7222;
  if ([a269, a320, dil, nt].some((v) => !Number.isFinite(v)) || a269 <= a320 || dil <= 0 || nt <= 0) {
    return { ok: false, error: "Require A269 > A320 and positive dilution/genome length." };
  }
  const virionsPerMl = (((a269 - a320) * 6e16) / nt) * dil;
  const tableData: TableData = {
    columns: ["Quantification", "Value"],
    rows: [
      ["Net A269 − A320", (a269 - a320).toFixed(4)],
      ["Virions / mL (Day & Smith)", virionsPerMl.toExponential(3)],
    ],
  };
  return { ok: true, virionsPerMl, tableData };
}
