// Southern/Northern blot probe Tm, specific activity & SSC wash calc (Roadmap D4-236).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface ProbeTmResult {
  tmC: number;
  hybridizationTempC: number;
  tableData: TableData;
}

export function computeProbeMeltingTemp(input: {
  gcPct: number;
  naMolar?: number;
  lengthBp: number;
  formamidePct?: number;
}): Result<ProbeTmResult> {
  const gcPct = input?.gcPct;
  const naMolar = input?.naMolar ?? 0.9; // ~6x SSC
  const lengthBp = input?.lengthBp;
  const formamidePct = input?.formamidePct ?? 0;
  if (
    !Number.isFinite(gcPct) || gcPct < 0 || gcPct > 100 ||
    !Number.isFinite(naMolar) || naMolar <= 0 || naMolar > 10 ||
    !Number.isFinite(lengthBp) || lengthBp < 10 || !Number.isInteger(lengthBp) ||
    !Number.isFinite(formamidePct) || formamidePct < 0 || formamidePct > 100
  ) {
    return { ok: false, error: "Require GC% in [0,100], [Na+] in (0, 10] M, integer length >= 10 bp, formamide in [0,100]%." };
  }
  // Meinkoth-Wahl / Howley formula for DNA/DNA duplexes
  const tmC = 81.5 + 16.6 * Math.log10(naMolar) + 0.41 * gcPct - 500 / lengthBp - 0.61 * formamidePct;
  const hybridizationTempC = tmC - 25;

  const tableData: TableData = {
    columns: ["Blot Probe Tm (Meinkoth-Wahl)", "Value"],
    rows: [
      ["Estimated Duplex Tm", `${tmC.toFixed(1)} °C`],
      ["Suggested Hybridization Temp (Tm − 25)", `${hybridizationTempC.toFixed(1)} °C`],
    ],
  };

  return finiteOk({ ok: true, tmC, hybridizationTempC, tableData });
}

export interface SpecificActivityResult {
  dpmPerUg: number;
  tableData: TableData;
}

export function computeProbeSpecificActivity(input: {
  cpm: number;
  countingEfficiency?: number;
  probeMassNg: number;
}): Result<SpecificActivityResult> {
  const cpm = input?.cpm;
  const eff = input?.countingEfficiency ?? 0.95;
  const probeMassNg = input?.probeMassNg;
  if (
    !Number.isFinite(cpm) || cpm < 0 ||
    !Number.isFinite(eff) || eff <= 0 || eff > 1 ||
    !Number.isFinite(probeMassNg) || probeMassNg <= 0
  ) {
    return { ok: false, error: "Require CPM >= 0, efficiency in (0, 1], and probe mass > 0 ng." };
  }
  const dpm = cpm / eff;
  const dpmPerUg = (dpm / probeMassNg) * 1000;
  if (!Number.isFinite(dpm) || !Number.isFinite(dpmPerUg)) {
    return { ok: false, error: "Inputs are too extreme to represent specific activity (overflow)." };
  }

  const tableData: TableData = {
    columns: ["Probe Specific Activity", "Value"],
    rows: [
      ["Corrected DPM", dpm.toExponential(2)],
      ["Specific Activity (dpm/µg)", dpmPerUg.toExponential(2)],
    ],
  };

  return finiteOk({ ok: true, dpmPerUg, tableData });
}

export interface SscWashResult {
  ssc20xMl: number;
  sds10PctMl: number;
  waterMl: number;
  tableData: TableData;
}

export function computeHybridizationWashSsc(input: {
  targetSscX: number;
  targetSdsPct?: number;
  totalVolMl: number;
}): Result<SscWashResult> {
  const targetSscX = input?.targetSscX;
  const targetSdsPct = input?.targetSdsPct ?? 0.1;
  const totalVolMl = input?.totalVolMl;
  if (
    !Number.isFinite(targetSscX) || targetSscX <= 0 || targetSscX > 20 ||
    !Number.isFinite(targetSdsPct) || targetSdsPct < 0 || targetSdsPct > 10 ||
    !Number.isFinite(totalVolMl) || totalVolMl <= 0
  ) {
    return { ok: false, error: "Require 0 < SSC <= 20×, 0 <= SDS <= 10%, volume > 0 mL." };
  }
  const ssc20xMl = (targetSscX / 20) * totalVolMl;
  const sds10PctMl = (targetSdsPct / 10) * totalVolMl;
  const waterMl = totalVolMl - ssc20xMl - sds10PctMl;
  if (![ssc20xMl, sds10PctMl, waterMl].every(Number.isFinite)) {
    return { ok: false, error: "Volume is too extreme to represent the wash recipe (overflow)." };
  }
  if (waterMl < 0) {
    return { ok: false, error: "Stock volumes exceed total requested wash buffer volume." };
  }

  const tableData: TableData = {
    columns: ["SSC Wash Buffer Recipe", "Volume (mL)"],
    rows: [
      ["20× SSC Stock", ssc20xMl.toFixed(2)],
      ["10% SDS Stock", sds10PctMl.toFixed(2)],
      ["Ultrapure Water", waterMl.toFixed(2)],
    ],
  };

  return finiteOk({ ok: true, ssc20xMl, sds10PctMl, waterMl, tableData });
}
