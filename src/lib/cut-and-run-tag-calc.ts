// CUT&RUN / CUT&Tag reaction mix, spike-in scaling & library nM (Roadmap D4-258).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface CutRunMixResult {
  effectiveSamples: number;
  totalBeadsUl: number;
  totalEnzymeUl: number;
  tableData: TableData;
}

export function computeCutRunReactionMix(input: {
  samples: number;
  overagePct?: number;
  beadsUlPerSample?: number;
  enzymeUlPerSample?: number;
}): Result<CutRunMixResult> {
  const samples = input?.samples;
  const overagePct = input?.overagePct ?? 10;
  const beadsUlPerSample = input?.beadsUlPerSample ?? 10;
  const enzymeUlPerSample = input?.enzymeUlPerSample ?? 2.5;
  if (
    !Number.isFinite(samples) || samples <= 0 || !Number.isInteger(samples) ||
    !Number.isFinite(overagePct) || overagePct < 0 ||
    !Number.isFinite(beadsUlPerSample) || beadsUlPerSample <= 0 ||
    !Number.isFinite(enzymeUlPerSample) || enzymeUlPerSample <= 0
  ) {
    return { ok: false, error: "Require a whole-number sample count, volumes > 0, and overage % >= 0." };
  }
  const effectiveSamples = samples * (1 + overagePct / 100);
  const totalBeadsUl = effectiveSamples * beadsUlPerSample;
  const totalEnzymeUl = effectiveSamples * enzymeUlPerSample;
  const tableData: TableData = {
    columns: ["CUT&RUN / CUT&Tag Master Mix", "Value"],
    rows: [
      ["Effective Reactions", `${effectiveSamples.toFixed(1)} (${samples} + ${overagePct}% overage)`],
      ["ConA Beads Total", `${totalBeadsUl.toFixed(1)} µL`],
      ["pAG-MNase / pAG-Tn5 Total", `${totalEnzymeUl.toFixed(1)} µL`],
    ],
  };
  return finiteOk({ ok: true, effectiveSamples, totalBeadsUl, totalEnzymeUl, tableData });
}

export interface CutRunSpikeResult {
  scaleFactor: number;
  spikePct: number;
  tableData: TableData;
}

export function computeCutRunSpikeInScale(input: {
  spikeInReads: number;
  totalReads: number;
  scaleConst?: number;
}): Result<CutRunSpikeResult> {
  const spikeInReads = input?.spikeInReads;
  const totalReads = input?.totalReads;
  const scaleConst = input?.scaleConst ?? 10000;
  if (
    !Number.isFinite(spikeInReads) || spikeInReads <= 0 || !Number.isInteger(spikeInReads) ||
    !Number.isFinite(totalReads) || totalReads <= 0 || !Number.isInteger(totalReads) ||
    !Number.isFinite(scaleConst) || scaleConst <= 0
  ) {
    return { ok: false, error: "Require whole-number spike-in/total reads and scale constant > 0." };
  }
  if (spikeInReads > totalReads) {
    // Sweep195: spike-in reads are a subset of total reads; the old
    // code reported spike fractions above 100% as a result.
    return { ok: false, error: "Spike-in reads cannot exceed total reads." };
  }
  const scaleFactor = scaleConst / spikeInReads;
  const spikePct = (spikeInReads / totalReads) * 100;
  const tableData: TableData = {
    columns: ["Spike-In Normalization Factor", "Value"],
    rows: [
      ["E. coli Spike-In Fraction", `${spikePct.toFixed(2)}%`],
      ["Scale Factor (C / spike reads)", scaleFactor.toFixed(4)],
    ],
  };
  return finiteOk({ ok: true, scaleFactor, spikePct, tableData });
}

export interface CutRunLibResult {
  molarityNm: number;
  volUlForTarget: number;
  tableData: TableData;
}

export function computeCutRunLibraryNm(input: {
  concNgUl: number;
  avgFragBp: number;
  targetFmoles?: number;
}): Result<CutRunLibResult> {
  const concNgUl = input?.concNgUl;
  const avgFragBp = input?.avgFragBp;
  const targetFmoles = input?.targetFmoles ?? 40;
  if (
    !Number.isFinite(concNgUl) || concNgUl <= 0 ||
    !Number.isFinite(avgFragBp) || avgFragBp <= 0 ||
    !Number.isFinite(targetFmoles) || targetFmoles <= 0
  ) {
    return { ok: false, error: "Require concentration, fragment bp, and target fmoles > 0." };
  }
  const molarityNm = (concNgUl * 1e6) / (660 * avgFragBp);
  const volUlForTarget = targetFmoles / molarityNm;
  const tableData: TableData = {
    columns: ["CUT&RUN / CUT&Tag Library Pool", "Value"],
    rows: [
      ["Library Molarity", `${molarityNm.toFixed(2)} nM`],
      [`Volume for ${targetFmoles} fmol`, `${volUlForTarget.toFixed(2)} µL`],
    ],
  };
  return finiteOk({ ok: true, molarityNm, volUlForTarget, tableData });
}
