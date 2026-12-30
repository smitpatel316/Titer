// GRO-seq nascent RNA planner (Roadmap D4-278).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface GroPausingResult {
  pausingIndex: number;
  pausedTier: "Strongly Paused (>=4)" | "Paused (2-4)" | "Unpaused (<2)";
  tableData: TableData;
}

export function computeGroPausingIndex(input: {
  promoterRpkm: number;
  bodyRpkm: number;
}): Result<GroPausingResult> {
  const { promoterRpkm, bodyRpkm } = input ?? {};
  if (![promoterRpkm, bodyRpkm].every(Number.isFinite) || promoterRpkm < 0 || bodyRpkm <= 0) {
    return { ok: false, error: "Require promoterRpkm >= 0 and bodyRpkm > 0." };
  }
  const pausingIndex = promoterRpkm / bodyRpkm;
  const pausedTier: GroPausingResult["pausedTier"] =
    pausingIndex >= 4 ? "Strongly Paused (>=4)"
      : pausingIndex >= 2 ? "Paused (2-4)"
      : "Unpaused (<2)";

  const tableData: TableData = {
    columns: ["GRO-seq Pausing Metric", "Value"],
    rows: [
      ["Pausing Index (PI)", pausingIndex.toFixed(2)],
      ["Tier", pausedTier],
    ],
  };
  return finiteOk({ ok: true, pausingIndex, pausedTier, tableData });
}

export interface GroRunonResult {
  nroBufferUl: number;
  brUtpUl: number;
  totalVolumeUl: number;
  tableData: TableData;
}

export function computeGroRunonRxn(input: {
  nReactions: number;
  rxnVolumeUl?: number;
}): Result<GroRunonResult> {
  const nReactions = input?.nReactions;
  const rxnVolumeUl = input?.rxnVolumeUl ?? 100;
  if (![nReactions, rxnVolumeUl].every(Number.isFinite) || !Number.isInteger(nReactions) || nReactions < 1 || rxnVolumeUl <= 0) {
    return { ok: false, error: "Require positive integer nReactions and rxnVolumeUl > 0." };
  }
  const overage = 1.1;
  const totalVolumeUl = nReactions * rxnVolumeUl * overage;
  const nroBufferUl = totalVolumeUl * 0.5;
  const brUtpUl = nReactions * 2.5 * (rxnVolumeUl / 100) * overage; // sweep196: 2.5 uL is per 100 uL reaction; scale with rxnVolumeUl

  const tableData: TableData = {
    columns: ["GRO-seq Run-On Mix (1.1x)", "Volume"],
    rows: [
      ["2x NRO Buffer", `${nroBufferUl.toFixed(1)} µL`],
      ["Br-UTP (10 mM)", `${brUtpUl.toFixed(1)} µL`],
      ["Total Mix", `${totalVolumeUl.toFixed(1)} µL`],
    ],
  };
  return finiteOk({ ok: true, nroBufferUl, brUtpUl, totalVolumeUl, tableData });
}

export interface GroAntisenseResult {
  senseAntisenseRatio: number;
  asymmetryIndex: number;
  tableData: TableData;
}

export function computeGroAntisenseRatio(input: {
  senseCounts: number;
  antisenseCounts: number;
}): Result<GroAntisenseResult> {
  const { senseCounts, antisenseCounts } = input ?? {};
  if (![senseCounts, antisenseCounts].every(Number.isFinite) || senseCounts < 0 || antisenseCounts <= 0 || !Number.isInteger(senseCounts) || !Number.isInteger(antisenseCounts)) {
    return { ok: false, error: "Require senseCounts >= 0 and antisenseCounts > 0." };
  }
  const senseAntisenseRatio = senseCounts / antisenseCounts;
  const asymmetryIndex = (senseCounts - antisenseCounts) / (senseCounts + antisenseCounts);

  const tableData: TableData = {
    columns: ["GRO-seq Divergence Metric", "Value"],
    rows: [
      ["Sense / Antisense Ratio", senseAntisenseRatio.toFixed(2)],
      ["Asymmetry Index", asymmetryIndex.toFixed(3)],
    ],
  };
  return finiteOk({ ok: true, senseAntisenseRatio, asymmetryIndex, tableData });
}
