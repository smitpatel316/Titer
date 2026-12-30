// PRO-seq precision nuclear run-on calculator (Roadmap D4-282).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface ProseqMixResult {
  biotinNtpUlEach: number;
  nroBufferUl: number;
  totalVolumeUl: number;
  tableData: TableData;
}

export function computeProseqBiotinNtp(input: {
  nReactions: number;
  rxnVolumeUl?: number;
}): Result<ProseqMixResult> {
  const nReactions = input?.nReactions;
  const rxnVolumeUl = input?.rxnVolumeUl ?? 100;
  if (![nReactions, rxnVolumeUl].every(Number.isFinite) || !Number.isInteger(nReactions) || nReactions < 1 || rxnVolumeUl <= 0) {
    return { ok: false, error: "Require positive integer nReactions and rxnVolumeUl > 0." };
  }
  const overage = 1.1;
  const totalVolumeUl = nReactions * rxnVolumeUl * overage;
  const nroBufferUl = totalVolumeUl * 0.5;
  const biotinNtpUlEach = nReactions * 2.5 * (rxnVolumeUl / 100) * overage; // sweep196: scale per-100uL volume with rxnVolumeUl
  const tableData: TableData = {
    columns: ["PRO-seq 4-Biotin-NTP Mix (1.1x)", "Volume"],
    rows: [
      ["2x NRO Buffer", `${nroBufferUl.toFixed(1)} µL`],
      ["Each Biotin-NTP (1 mM)", `${biotinNtpUlEach.toFixed(1)} µL`],
      ["Total Mix", `${totalVolumeUl.toFixed(1)} µL`],
    ],
  };
  return finiteOk({ ok: true, biotinNtpUlEach, nroBufferUl, totalVolumeUl, tableData });
}

export interface ProseqSpikeResult {
  scaleFactor: number;
  tableData: TableData;
}

export function computeProseqSpikeinNorm(input: {
  refSpikeReads: number;
  sampleSpikeReads: number;
}): Result<ProseqSpikeResult> {
  const { refSpikeReads, sampleSpikeReads } = input ?? {};
  if (![refSpikeReads, sampleSpikeReads].every(Number.isFinite) || refSpikeReads <= 0 || sampleSpikeReads <= 0 || !Number.isInteger(refSpikeReads) || !Number.isInteger(sampleSpikeReads)) {
    return { ok: false, error: "Reference and sample spike-in reads must be finite and > 0." };
  }
  const scaleFactor = refSpikeReads / sampleSpikeReads;
  const tableData: TableData = {
    columns: ["PRO-seq Spike-In Norm", "Value"],
    rows: [
      ["Scale Factor (ref / sample)", scaleFactor.toFixed(4)],
    ],
  };
  return finiteOk({ ok: true, scaleFactor, tableData });
}

export interface ProseqPauseEscapeResult {
  ratio: number;
  log2Fc: number;
  tableData: TableData;
}

export function computeProseqPauseEscape(input: {
  pauseIndexTreated: number;
  pauseIndexControl: number;
}): Result<ProseqPauseEscapeResult> {
  const { pauseIndexTreated, pauseIndexControl } = input ?? {};
  if (![pauseIndexTreated, pauseIndexControl].every(Number.isFinite) || pauseIndexTreated <= 0 || pauseIndexControl <= 0) {
    return { ok: false, error: "Pause indices must be finite and > 0." };
  }
  const ratio = pauseIndexTreated / pauseIndexControl;
  const log2Fc = Math.log2(ratio);
  const tableData: TableData = {
    columns: ["PRO-seq Pause Escape", "Value"],
    rows: [
      ["PI Ratio (Treated / Control)", ratio.toFixed(3)],
      ["log2(Fold Change)", log2Fc.toFixed(3)],
    ],
  };
  return finiteOk({ ok: true, ratio, log2Fc, tableData });
}
