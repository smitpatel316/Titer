// Flow cytometry antibody cocktail mix, FMO tube matrix, and compensation-bead acquisition (Roadmap D4-216).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface CocktailMixResult {
  effectiveSamples: number;
  antibodyVolUl: number;
  bufferTopUpUl: number;
  totalMixVolUl: number;
  tableData: TableData;
}

export function computeAntibodyCocktailMix(input: {
  samples: number;
  overagePct?: number;
  ulPerTest: number;
  stainingVolUl?: number;
}): Result<CocktailMixResult> {
  const samples = input?.samples;
  const overagePct = input?.overagePct ?? 15;
  const ulPerTest = input?.ulPerTest;
  const stainingVolUl = input?.stainingVolUl ?? 100;
  if (!Number.isInteger(samples) || samples < 1 || !Number.isFinite(overagePct) || overagePct < 0 || overagePct > 100 ||
      !Number.isFinite(ulPerTest) || ulPerTest <= 0 || !Number.isFinite(stainingVolUl) || stainingVolUl <= ulPerTest) {
    return { ok: false, error: "Require samples >= 1, overage 0–100%, and 0 < µL/test < staining volume." };
  }
  const effectiveSamples = samples * (1 + overagePct / 100);
  const antibodyVolUl = effectiveSamples * ulPerTest;
  const totalMixVolUl = effectiveSamples * stainingVolUl;
  const bufferTopUpUl = totalMixVolUl - antibodyVolUl;
  if (![effectiveSamples, antibodyVolUl, bufferTopUpUl, totalMixVolUl].every(Number.isFinite)) {
    return { ok: false, error: "Cocktail volumes overflowed (inputs too large to represent)." };
  }

  const tableData: TableData = {
    columns: ["Antibody Cocktail Mix", "Value"],
    rows: [
      ["Samples (incl. overage)", `${effectiveSamples.toFixed(2)} (${overagePct}% overage)`],
      ["Antibody Volume (µL)", `${antibodyVolUl.toFixed(2)} µL`],
      ["FACS Buffer Top-Up (µL)", `${bufferTopUpUl.toFixed(2)} µL`],
      ["Total Master Mix Volume", `${totalMixVolUl.toFixed(2)} µL`],
    ],
  };

  return finiteOk({ ok: true, effectiveSamples, antibodyVolUl, bufferTopUpUl, totalMixVolUl, tableData });
}

export interface FmoMatrixResult {
  nColors: number;
  fmoTubes: number;
  singleStainTubes: number;
  totalControls: number;
  tableData: TableData;
}

export function computeFmoTubeMatrix(input: {
  nColors: number;
  includeUnstained?: boolean;
  includeFullStain?: boolean;
}): Result<FmoMatrixResult> {
  const nColors = input?.nColors;
  const includeUnstained = input?.includeUnstained ?? true;
  const includeFullStain = input?.includeFullStain ?? true;
  if (!Number.isInteger(nColors) || nColors < 2 || nColors > 60) {
    return { ok: false, error: "Require integer panel size between 2 and 60 colors." };
  }
  const fmoTubes = nColors;
  const singleStainTubes = nColors;
  const extra = (includeUnstained ? 1 : 0) + (includeFullStain ? 1 : 0);
  const totalControls = fmoTubes + singleStainTubes + extra;

  const tableData: TableData = {
    columns: ["FMO Control Tube Plan", "Count"],
    rows: [
      ["Fluorochromes in Panel", `${nColors}`],
      ["FMO Omission Tubes (n−1 colors each)", `${fmoTubes}`],
      ["Single-Stain Compensation Tubes", `${singleStainTubes}`],
      ["Unstained + Full-Stain Controls", `${extra}`],
      ["Total Control Tubes", `${totalControls}`],
    ],
  };

  return finiteOk({ ok: true, nColors, fmoTubes, singleStainTubes, totalControls, tableData });
}

export interface BeadEventsResult {
  positiveEventsTarget: number;
  totalEventsNeeded: number;
  acquisitionTimeMin: number;
  tableData: TableData;
}

export function computeBeadEventsAcquisition(input: {
  positiveEventsTarget?: number;
  positiveFractionPct: number;
  flowRateEventsPerSec?: number;
}): Result<BeadEventsResult> {
  const positiveEventsTarget = input?.positiveEventsTarget ?? 10000;
  const positiveFractionPct = input?.positiveFractionPct;
  const flowRateEventsPerSec = input?.flowRateEventsPerSec ?? 1500;
  if (!Number.isInteger(positiveEventsTarget) || positiveEventsTarget < 100 ||
      !Number.isFinite(positiveFractionPct) || positiveFractionPct <= 0 || positiveFractionPct > 100 ||
      !Number.isFinite(flowRateEventsPerSec) || flowRateEventsPerSec <= 0) {
    return { ok: false, error: "Require target >= 100 events, positive fraction in (0, 100]%, and flow rate > 0." };
  }
  const totalEventsNeeded = Math.ceil(positiveEventsTarget / (positiveFractionPct / 100));
  const acquisitionTimeMin = totalEventsNeeded / flowRateEventsPerSec / 60;
  if (!Number.isFinite(totalEventsNeeded) || !Number.isFinite(acquisitionTimeMin)) {
    return { ok: false, error: "Acquisition size/time overflowed (fraction or flow rate too small to represent)." };
  }

  const tableData: TableData = {
    columns: ["Comp-Bead Acquisition", "Value"],
    rows: [
      ["Target Positive Events", `${positiveEventsTarget}`],
      ["Positive Bead Fraction", `${positiveFractionPct.toFixed(1)}%`],
      ["Total Events to Record", `${totalEventsNeeded}`],
      ["Est. Acquisition Time", `${acquisitionTimeMin.toFixed(2)} min (${flowRateEventsPerSec} evt/s)`],
    ],
  };

  return finiteOk({ ok: true, positiveEventsTarget, totalEventsNeeded, acquisitionTimeMin, tableData });
}
