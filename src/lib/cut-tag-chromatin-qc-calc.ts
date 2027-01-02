// CUT&Tag pA-Tn5 tagmentation mix planner, FRiP/IgG enrichment QC, and E. coli spike-in normalization QC (Roadmap D4-438).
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

export interface CutTagMixInput {
  sampleCount: number;
  cellsPerRxn: number;
  conABeadsUlPerRxn: number;
  paTn5MixUlPerRxn: number;
  overagePct: number;
}
export interface CutTagMixResult {
  sampleCount: number;
  totalCells: number;
  totalConABeadsUl: number;
  totalPaTn5MixUl: number;
  verdict: string;
  tableData: TableData;
}
export function computeCutTagMix(input: CutTagMixInput): Result<CutTagMixResult> {
  const { sampleCount, cellsPerRxn, conABeadsUlPerRxn, paTn5MixUlPerRxn, overagePct } = input;
  if (!Number.isInteger(sampleCount) || sampleCount < 1 || sampleCount > 384) return { ok: false, error: "sampleCount must be an integer 1-384." };
  if (!Number.isInteger(cellsPerRxn) || cellsPerRxn < 100) return { ok: false, error: "cellsPerRxn must be an integer >= 100." };
  if (!Number.isFinite(conABeadsUlPerRxn) || conABeadsUlPerRxn <= 0) return { ok: false, error: "conABeadsUlPerRxn must be > 0." };
  if (!Number.isFinite(paTn5MixUlPerRxn) || paTn5MixUlPerRxn <= 0) return { ok: false, error: "paTn5MixUlPerRxn must be > 0." };
  if (!Number.isFinite(overagePct) || overagePct < 0 || overagePct > 50) return { ok: false, error: "overagePct must be 0-50." };
  const factor = sampleCount * (1 + overagePct / 100);
  const totalCells = sampleCount * cellsPerRxn;
  const totalConABeadsUl = conABeadsUlPerRxn * factor;
  const totalPaTn5MixUl = paTn5MixUlPerRxn * factor;
  const verdict = cellsPerRxn <= 500000
    ? "PASS (<=500k cells/rxn maintains high ConA bead binding & low background)"
    : "WARN (>500k cells/rxn can saturate ConA beads and raise non-specific tagmentation)";
  return finiteOk({
    ok: true, sampleCount, totalCells, totalConABeadsUl, totalPaTn5MixUl, verdict,
    tableData: {
      columns: ["CUT&Tag Tagmentation Parameter", "Value", "Notes"],
      rows: [
        ["Samples", String(sampleCount), `Overage ${overagePct.toFixed(1)}%`],
        ["Total cells / nuclei", String(totalCells), verdict],
        ["Total ConA beads (uL)", totalConABeadsUl.toFixed(1), `${conABeadsUlPerRxn.toFixed(1)} uL/rxn`],
        ["Total pA-Tn5 300-wash mix (uL)", totalPaTn5MixUl.toFixed(1), `${paTn5MixUlPerRxn.toFixed(1)} uL/rxn`],
      ],
    },
  });
}

export interface CutTagFripQcInput {
  readsInPeaks: number;
  mappedReads: number;
  targetPeakSignal: number;
  iggControlSignal: number;
  minFripPct: number;
}
export interface CutTagFripQcResult {
  fripPct: number;
  iggFoldEnrichment: number;
  verdict: string;
  tableData: TableData;
}
export function computeCutTagFripQc(input: CutTagFripQcInput): Result<CutTagFripQcResult> {
  const { readsInPeaks, mappedReads, targetPeakSignal, iggControlSignal, minFripPct } = input;
  if (!Number.isInteger(mappedReads) || mappedReads <= 0) return { ok: false, error: "mappedReads must be an integer > 0." };
  if (!Number.isInteger(readsInPeaks) || readsInPeaks < 0 || readsInPeaks > mappedReads) {
    return { ok: false, error: "readsInPeaks must be an integer in [0, mappedReads]." };
  }
  if (!Number.isFinite(targetPeakSignal) || targetPeakSignal < 0) return { ok: false, error: "targetPeakSignal must be >= 0." };
  if (!Number.isFinite(iggControlSignal) || iggControlSignal <= 0) return { ok: false, error: "iggControlSignal must be > 0." };
  if (!Number.isFinite(minFripPct) || minFripPct < 0 || minFripPct > 100) return { ok: false, error: "minFripPct must be 0-100." };
  const fripPct = (readsInPeaks / mappedReads) * 100;
  const iggFoldEnrichment = targetPeakSignal / iggControlSignal;
  const verdict = fripPct >= minFripPct && iggFoldEnrichment >= 5
    ? "PASS (high FRiP & >=5x signal over IgG negative control)"
    : "FAIL (low FRiP or weak antibody enrichment over IgG)";
  return finiteOk({
    ok: true, fripPct, iggFoldEnrichment, verdict,
    tableData: {
      columns: ["CUT&Tag FRiP/IgG Metric", "Value", "Notes"],
      rows: [
        ["FRiP (%)", fripPct.toFixed(2), `Threshold >= ${minFripPct.toFixed(1)}%`],
        ["Target / IgG enrichment", `${iggFoldEnrichment.toFixed(2)}x`, verdict],
      ],
    },
  });
}

export interface CutTagSpikeQcInput {
  targetAlignedReads: number;
  ecoliSpikeInReads: number;
  scaleConstant: number;
  duplicateReadsPct: number;
}
export interface CutTagSpikeQcResult {
  spikeInScaleFactor: number;
  spikeInFractionPct: number;
  duplicateReadsPct: number;
  verdict: string;
  tableData: TableData;
}
export function computeCutTagSpikeQc(input: CutTagSpikeQcInput): Result<CutTagSpikeQcResult> {
  const { targetAlignedReads, ecoliSpikeInReads, scaleConstant, duplicateReadsPct } = input;
  if (!Number.isInteger(targetAlignedReads) || targetAlignedReads <= 0) return { ok: false, error: "targetAlignedReads must be an integer > 0." };
  if (!Number.isInteger(ecoliSpikeInReads) || ecoliSpikeInReads <= 0) return { ok: false, error: "ecoliSpikeInReads must be an integer > 0." };
  if (!Number.isFinite(scaleConstant) || scaleConstant <= 0) return { ok: false, error: "scaleConstant must be > 0." };
  if (!Number.isFinite(duplicateReadsPct) || duplicateReadsPct < 0 || duplicateReadsPct > 100) {
    return { ok: false, error: "duplicateReadsPct must be 0-100." };
  }
  const spikeInScaleFactor = scaleConstant / ecoliSpikeInReads;
  const scale = Math.max(targetAlignedReads, ecoliSpikeInReads, 1);
  const spikeInFractionPct = ((ecoliSpikeInReads / scale) / (targetAlignedReads / scale + ecoliSpikeInReads / scale)) * 100;
  const verdict = duplicateReadsPct <= 40 && ecoliSpikeInReads >= 1000
    ? "PASS (adequate E. coli carry-over reads & acceptable duplication)"
    : ecoliSpikeInReads < 1000
      ? "WARN (<1000 E. coli spike-in reads gives noisy normalization)"
      : "WARN (high PCR duplication >40%; verify tagmentation/PCR cycles)";
  return finiteOk({
    ok: true, spikeInScaleFactor, spikeInFractionPct, duplicateReadsPct, verdict,
    tableData: {
      columns: ["CUT&Tag Spike-In Normalization", "Value", "Notes"],
      rows: [
        ["Spike-in scale factor (C / E. coli)", fmtSig(spikeInScaleFactor), `C = ${String(scaleConstant)} (bedtools genomecov -scale)`],
        ["E. coli carry-over share (%)", spikeInFractionPct.toFixed(3), "Carry-over DNA from pA-Tn5 prep"],
        ["PCR duplication (%)", duplicateReadsPct.toFixed(1), verdict],
      ],
    },
  });
}
