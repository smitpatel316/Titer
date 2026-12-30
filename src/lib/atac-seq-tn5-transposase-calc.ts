// ATAC-seq nuclei count scaling, Tn5 tagmentation mix & PCR cycles (Roadmap D4-226).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface NucleiScaleResult {
  stockVolUl: number;
  bufferVolUl: number;
  totalNuclei: number;
  tableData: TableData;
}

export function computeNucleiCountScale(input: {
  targetNuclei?: number;
  stockNucleiPerUl: number;
  finalVolUl?: number;
  replicates?: number;
}): Result<NucleiScaleResult> {
  const targetNuclei = input?.targetNuclei ?? 50000;
  const stockNucleiPerUl = input?.stockNucleiPerUl;
  const finalVolUl = input?.finalVolUl ?? 50;
  const replicates = input?.replicates ?? 1;
  if ([targetNuclei, stockNucleiPerUl, finalVolUl, replicates].some((v) => !Number.isFinite(v) || v <= 0) ||
      !Number.isInteger(replicates)) {
    return { ok: false, error: "Target nuclei, stock density, and final volume must be > 0; replicates must be a positive integer." };
  }
  const stockVolUl = targetNuclei / stockNucleiPerUl;
  if (stockVolUl > finalVolUl) {
    return { ok: false, error: `Required stock (${stockVolUl.toFixed(1)} µL) exceeds reaction volume (${finalVolUl} µL).` };
  }
  const bufferVolUl = finalVolUl - stockVolUl;
  const totalNuclei = targetNuclei * replicates;
  if (!Number.isFinite(stockVolUl) || !Number.isFinite(totalNuclei)) {
    return { ok: false, error: "Nuclei scaling is not finite (overflow)." };
  }

  const tableData: TableData = {
    columns: ["ATAC-seq Nuclei Input", "Value"],
    rows: [
      ["Nuclei per Reaction", `${targetNuclei.toFixed(0)} (${totalNuclei.toFixed(0)} total)`],
      ["Nuclei Stock Volume / Rxn", `${stockVolUl.toFixed(2)} µL`],
      ["Resuspension Buffer / Rxn", `${bufferVolUl.toFixed(2)} µL`],
    ],
  };

  return finiteOk({ ok: true, stockVolUl, bufferVolUl, totalNuclei, tableData });
}

export interface Tn5MixResult {
  effectiveSamples: number;
  tdBufferUl: number;
  tn5EnzymeUl: number;
  nucleaseFreeWaterUl: number;
  totalMixUl: number;
  tableData: TableData;
}

export function computeTn5TagmentationMix(input: {
  samples: number;
  overagePct?: number;
  rxnVolUl?: number;
  tn5PerRxnUl?: number;
}): Result<Tn5MixResult> {
  const samples = input?.samples;
  const overagePct = input?.overagePct ?? 10;
  const rxnVolUl = input?.rxnVolUl ?? 50;
  const tn5PerRxnUl = input?.tn5PerRxnUl ?? 2.5;
  if (!Number.isInteger(samples) || samples < 1 || !Number.isFinite(overagePct) || overagePct < 0 || overagePct > 100 ||
      !Number.isFinite(rxnVolUl) || rxnVolUl <= 0 || !Number.isFinite(tn5PerRxnUl) || tn5PerRxnUl <= 0 || tn5PerRxnUl >= rxnVolUl / 2) {
    return { ok: false, error: "Require samples >= 1, overage 0–100%, and valid Tn5/reaction volumes." };
  }
  const effectiveSamples = samples * (1 + overagePct / 100);
  const tdBufferUl = effectiveSamples * (rxnVolUl / 2); // 2x TD buffer
  const tn5EnzymeUl = effectiveSamples * tn5PerRxnUl;
  const totalMixUl = effectiveSamples * rxnVolUl;
  const nucleaseFreeWaterUl = totalMixUl - tdBufferUl - tn5EnzymeUl;
  if (![effectiveSamples, tdBufferUl, tn5EnzymeUl, nucleaseFreeWaterUl, totalMixUl].every(Number.isFinite)) {
    return { ok: false, error: "Tn5 mix is not finite (overflow)." };
  }

  const tableData: TableData = {
    columns: ["Tn5 Tagmentation Master Mix", "Value"],
    rows: [
      ["Effective Samples", `${effectiveSamples.toFixed(2)} (${overagePct}% overage)`],
      ["2× TD Buffer", `${tdBufferUl.toFixed(1)} µL`],
      ["Tn5 Transposase", `${tn5EnzymeUl.toFixed(2)} µL`],
      ["Water / Additive Top-Up", `${nucleaseFreeWaterUl.toFixed(1)} µL`],
    ],
  };

  return finiteOk({ ok: true, effectiveSamples, tdBufferUl, tn5EnzymeUl, nucleaseFreeWaterUl, totalMixUl, tableData });
}

export interface AtacPcrResult {
  recommendedCycles: number;
  tableData: TableData;
}

export function computeAtacPcrCycles(input: {
  initialCycles?: number;
  qpcrExtraCycles: number;
  maxTotalCycles?: number;
}): Result<AtacPcrResult> {
  const initialCycles = input?.initialCycles ?? 5;
  const qpcrExtraCycles = input?.qpcrExtraCycles;
  const maxTotalCycles = input?.maxTotalCycles ?? 15;
  if (!Number.isInteger(initialCycles) || initialCycles < 1 || !Number.isFinite(qpcrExtraCycles) ||
      qpcrExtraCycles < 0 || !Number.isInteger(maxTotalCycles) || maxTotalCycles < initialCycles) {
    return { ok: false, error: "Require initial >= 1, extra cycles >= 0, and max >= initial." };
  }
  const recommendedCycles = Math.min(maxTotalCycles, Math.round(initialCycles + qpcrExtraCycles));

  const tableData: TableData = {
    columns: ["ATAC-seq Library PCR Plan", "Value"],
    rows: [
      ["Initial Pre-Amp Cycles", `${initialCycles}`],
      ["qPCR Side-Reaction Extra Cycles", `${qpcrExtraCycles}`],
      ["Recommended Total Cycles", `${recommendedCycles} (cap ${maxTotalCycles})`],
    ],
  };

  return finiteOk({ ok: true, recommendedCycles, tableData });
}
