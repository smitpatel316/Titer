// MNase-seq nucleosome digestion & repeat-length calculator (Roadmap D4-276).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface MnaseMonoResult {
  monoFractionPct: number;
  digestionTier: "Under-digested (<60%)" | "Optimal (60-85%)" | "Over-digested (>85%)";
  tableData: TableData;
}

export function computeMnaseMonoFraction(input: {
  monoReads: number;
  totalReads: number;
}): Result<MnaseMonoResult> {
  const { monoReads, totalReads } = input ?? {};
  if (![monoReads, totalReads].every(Number.isFinite) || monoReads < 0 || totalReads <= 0 || monoReads > totalReads || !Number.isInteger(monoReads) || !Number.isInteger(totalReads)) {
    return { ok: false, error: "Require 0 <= monoReads <= totalReads and totalReads > 0." };
  }
  const monoFractionPct = (monoReads / totalReads) * 100;
  const digestionTier: MnaseMonoResult["digestionTier"] =
    monoFractionPct < 60 ? "Under-digested (<60%)"
      : monoFractionPct <= 85 ? "Optimal (60-85%)"
      : "Over-digested (>85%)";

  const tableData: TableData = {
    columns: ["MNase Digestion QC", "Value"],
    rows: [
      ["Mononucleosome (147 bp) %", `${monoFractionPct.toFixed(1)}%`],
      ["Digestion Tier", digestionTier],
    ],
  };
  return finiteOk({ ok: true, monoFractionPct, digestionTier, tableData });
}

export interface MnaseNrlResult {
  nrlBp: number;
  linkerBp: number;
  peaksUsed: number;
  tableData: TableData;
}

export function computeMnaseNrlSpacing(input: {
  peakSizesBp: number[];
}): Result<MnaseNrlResult> {
  const peaks = input?.peakSizesBp;
  if (!Array.isArray(peaks) || peaks.length < 2 || peaks.some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Provide at least 2 positive finite nucleosome peak sizes (bp)." };
  }
  const k = peaks.length;
  const mx = (k + 1) / 2;
  let my = 0;
  for (const y of peaks) my += y;
  my /= k;
  let sxy = 0, sxx = 0;
  for (let i = 0; i < k; i++) {
    const dx = i + 1 - mx;
    sxy += dx * (peaks[i] - my);
    sxx += dx * dx;
  }
  const nrlBp = sxy / sxx;
  if (nrlBp <= 0) {
    return { ok: false, error: "Nucleosome peaks must increase with ladder rank." };
  }
  const linkerBp = nrlBp - 147;

  const tableData: TableData = {
    columns: ["MNase Repeat Length", "Value"],
    rows: [
      ["Peaks Fitted", String(k)],
      ["NRL (Slope)", `${nrlBp.toFixed(1)} bp`],
      ["Estimated Linker (NRL - 147)", `${linkerBp.toFixed(1)} bp`],
    ],
  };
  return finiteOk({ ok: true, nrlBp, linkerBp, peaksUsed: k, tableData });
}

export interface MnaseEnzymeResult {
  totalUnits: number;
  enzymeVolumeUl: number;
  tableData: TableData;
}

export function computeMnaseEnzymeTitration(input: {
  chromatinUg: number;
  unitsPerUg: number;
  stockUnitsPerUl: number;
}): Result<MnaseEnzymeResult> {
  const { chromatinUg, unitsPerUg, stockUnitsPerUl } = input ?? {};
  if (![chromatinUg, unitsPerUg, stockUnitsPerUl].every(Number.isFinite) || chromatinUg <= 0 || unitsPerUg <= 0 || stockUnitsPerUl <= 0) {
    return { ok: false, error: "Chromatin mass, units/ug, and stock concentration must be finite and > 0." };
  }
  const totalUnits = chromatinUg * unitsPerUg;
  const enzymeVolumeUl = totalUnits / stockUnitsPerUl;

  const tableData: TableData = {
    columns: ["MNase Enzyme Titration", "Value"],
    rows: [
      ["Total MNase Units", `${totalUnits.toFixed(2)} U`],
      ["Stock Volume Required", `${enzymeVolumeUl.toFixed(2)} µL`],
    ],
  };
  return finiteOk({ ok: true, totalUnits, enzymeVolumeUl, tableData });
}
