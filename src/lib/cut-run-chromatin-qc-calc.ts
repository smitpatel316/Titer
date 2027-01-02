// CUT&RUN pAG-MNase digestion mix planner, TF/nucleosome fragment-size QC, and heterologous spike-in calibration QC (Roadmap D4-440).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210 display: never render a small real result as 0.0000.
const fmtSig = (v: number): string =>
  v !== 0 && Math.abs(v) < 0.00005 ? v.toExponential(3) : Math.abs(v) >= 1000000 ? v.toExponential(4) : v.toFixed(4);


export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export interface CutRunDigestMixInput {
  sampleCount: number;
  cellsPerRxn: number;
  pagMnaseUlPerRxn: number;
  cacl2VolUlPerRxn: number;
  overagePct: number;
}
export interface CutRunDigestMixResult {
  sampleCount: number;
  totalCells: number;
  totalPagMnaseUl: number;
  totalCaCl2Ul: number;
  verdict: string;
  tableData: TableData;
}
export function computeCutRunDigestMix(input: CutRunDigestMixInput): Result<CutRunDigestMixResult> {
  const { sampleCount, cellsPerRxn, pagMnaseUlPerRxn, cacl2VolUlPerRxn, overagePct } = input;
  if (!Number.isInteger(sampleCount) || sampleCount < 1 || sampleCount > 384) return { ok: false, error: "sampleCount must be an integer 1-384." };
  if (!Number.isInteger(cellsPerRxn) || cellsPerRxn < 100) return { ok: false, error: "cellsPerRxn must be an integer >= 100." };
  if (!Number.isFinite(pagMnaseUlPerRxn) || pagMnaseUlPerRxn <= 0) return { ok: false, error: "pagMnaseUlPerRxn must be > 0." };
  if (!Number.isFinite(cacl2VolUlPerRxn) || cacl2VolUlPerRxn <= 0) return { ok: false, error: "cacl2VolUlPerRxn must be > 0." };
  if (!Number.isFinite(overagePct) || overagePct < 0 || overagePct > 50) return { ok: false, error: "overagePct must be 0-50." };
  const factor = sampleCount * (1 + overagePct / 100);
  const totalCells = sampleCount * cellsPerRxn;
  const totalPagMnaseUl = pagMnaseUlPerRxn * factor;
  const totalCaCl2Ul = cacl2VolUlPerRxn * factor;
  const verdict = cellsPerRxn <= 500000
    ? "PASS (<=500k cells/rxn keeps Ca2+ 0 C pAG-MNase cleavage crisp)"
    : "WARN (>500k cells/rxn may need higher ConA bead & stop-buffer volume)";
  return finiteOk({
    ok: true, sampleCount, totalCells, totalPagMnaseUl, totalCaCl2Ul, verdict,
    tableData: {
      columns: ["CUT&RUN Digestion Parameter", "Value", "Notes"],
      rows: [
        ["Samples", String(sampleCount), `Overage ${overagePct.toFixed(1)}%`],
        ["Total cells / nuclei", String(totalCells), verdict],
        ["Total pAG-MNase (uL)", totalPagMnaseUl.toFixed(1), `${pagMnaseUlPerRxn.toFixed(2)} uL/rxn`],
        ["Total 100 mM CaCl2 trigger (uL)", totalCaCl2Ul.toFixed(1), "Chill on wet ice (0 C) for 30 min digestion"],
      ],
    },
  });
}

export interface CutRunFragQcInput {
  shortTfFragments: number;
  mononucleosomeFragments: number;
  longFragments: number;
  readsInPeaks: number;
  totalMappedReads: number;
}
export interface CutRunFragQcResult {
  shortTfSharePct: number;
  mononucleosomeSharePct: number;
  fripPct: number;
  verdict: string;
  tableData: TableData;
}
export function computeCutRunFragQc(input: CutRunFragQcInput): Result<CutRunFragQcResult> {
  const { shortTfFragments, mononucleosomeFragments, longFragments, readsInPeaks, totalMappedReads } = input;
  if (![shortTfFragments, mononucleosomeFragments, longFragments].every((v) => Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Fragment counts must be integers >= 0." };
  }
  if (!Number.isInteger(totalMappedReads) || totalMappedReads <= 0) return { ok: false, error: "totalMappedReads must be an integer > 0." };
  if (!Number.isInteger(readsInPeaks) || readsInPeaks < 0 || readsInPeaks > totalMappedReads) {
    return { ok: false, error: "readsInPeaks must be an integer in [0, totalMappedReads]." };
  }
  const scale = Math.max(shortTfFragments, mononucleosomeFragments, longFragments, 1);
  const fSum = shortTfFragments / scale + mononucleosomeFragments / scale + longFragments / scale;
  if (fSum <= 0) return { ok: false, error: "Total fragment count must be > 0." };
  const shortTfSharePct = ((shortTfFragments / scale) / fSum) * 100;
  const mononucleosomeSharePct = ((mononucleosomeFragments / scale) / fSum) * 100;
  const fripPct = (readsInPeaks / totalMappedReads) * 100;
  const verdict = fripPct >= 10
    ? "PASS (FRiP >= 10% with clear CUT&RUN footprint profile)"
    : "FAIL (low FRiP < 10% — verify antibody binding or over-digestion)";
  return finiteOk({
    ok: true, shortTfSharePct, mononucleosomeSharePct, fripPct, verdict,
    tableData: {
      columns: ["CUT&RUN Fragment/FRiP Metric", "Value", "Notes"],
      rows: [
        ["Sub-nucleosomal TF share (<120 bp) (%)", shortTfSharePct.toFixed(2), "Enriched for sequence-specific TFs"],
        ["Mononucleosome share (150-250 bp) (%)", mononucleosomeSharePct.toFixed(2), "Enriched for histone marks (H3K4me3/H3K27me3)"],
        ["FRiP (%)", fripPct.toFixed(2), verdict],
      ],
    },
  });
}

export interface CutRunSpikeQcInput {
  targetMappedReads: number;
  spikeInMappedReads: number;
  iggMappedReads: number;
  scaleConstant: number;
}
export interface CutRunSpikeQcResult {
  calibrationScaleFactor: number;
  targetToIggRatio: number;
  spikeInPct: number;
  verdict: string;
  tableData: TableData;
}
export function computeCutRunSpikeQc(input: CutRunSpikeQcInput): Result<CutRunSpikeQcResult> {
  const { targetMappedReads, spikeInMappedReads, iggMappedReads, scaleConstant } = input;
  if (!Number.isInteger(targetMappedReads) || targetMappedReads <= 0) return { ok: false, error: "targetMappedReads must be an integer > 0." };
  if (!Number.isInteger(spikeInMappedReads) || spikeInMappedReads <= 0) return { ok: false, error: "spikeInMappedReads must be an integer > 0." };
  if (!Number.isInteger(iggMappedReads) || iggMappedReads <= 0) return { ok: false, error: "iggMappedReads must be an integer > 0." };
  if (!Number.isFinite(scaleConstant) || scaleConstant <= 0) return { ok: false, error: "scaleConstant must be > 0." };
  const calibrationScaleFactor = scaleConstant / spikeInMappedReads;
  const targetToIggRatio = targetMappedReads / iggMappedReads;
  const sc = Math.max(targetMappedReads, spikeInMappedReads, 1);
  const spikeInPct = ((spikeInMappedReads / sc) / (targetMappedReads / sc + spikeInMappedReads / sc)) * 100;
  const verdict = spikeInMappedReads >= 500 && targetToIggRatio >= 3
    ? "PASS (robust spike-in count & >=3x yield over IgG control)"
    : "WARN (low spike-in depth <500 or elevated IgG background)";
  return finiteOk({
    ok: true, calibrationScaleFactor, targetToIggRatio, spikeInPct, verdict,
    tableData: {
      columns: ["CUT&RUN Spike-In & IgG QC", "Value", "Notes"],
      rows: [
        ["Calibration factor (C / spike-in)", fmtSig(calibrationScaleFactor), `C = ${String(scaleConstant)} (heterologous yeast/E. coli DNA)`],
        ["Target / IgG yield ratio", `${targetToIggRatio.toFixed(2)}x`, verdict],
        ["Spike-in fraction (%)", spikeInPct.toFixed(3), "Target ~0.1-5% for quantitative scaling"],
      ],
    },
  });
}
