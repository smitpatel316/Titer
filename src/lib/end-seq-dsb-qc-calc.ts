// END-seq agarose-plug DSB blunting planner, resection-length enrichment QC, and strand-asymmetry QC (Roadmap D4-434).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export interface EndPlugMixInput {
  plugCount: number;
  cellsPerPlugMillions: number;
  plugVolUl: number;
  bluntingRxnUl: number;
  overagePct: number;
}
export interface EndPlugMixResult {
  plugCount: number;
  totalCellsMillions: number;
  totalAgaroseVolUl: number;
  totalBluntingMixUl: number;
  verdict: string;
  tableData: TableData;
}
export function computeEndPlugMix(input: EndPlugMixInput): Result<EndPlugMixResult> {
  const { plugCount, cellsPerPlugMillions, plugVolUl, bluntingRxnUl, overagePct } = input;
  if (!Number.isInteger(plugCount) || plugCount < 1 || plugCount > 96) return { ok: false, error: "plugCount must be an integer 1-96." };
  if (!Number.isFinite(cellsPerPlugMillions) || cellsPerPlugMillions <= 0) return { ok: false, error: "cellsPerPlugMillions must be > 0." };
  if (!Number.isFinite(plugVolUl) || plugVolUl <= 0) return { ok: false, error: "plugVolUl must be > 0." };
  if (!Number.isFinite(bluntingRxnUl) || bluntingRxnUl <= 0) return { ok: false, error: "bluntingRxnUl must be > 0." };
  if (!Number.isFinite(overagePct) || overagePct < 0 || overagePct > 50) return { ok: false, error: "overagePct must be 0-50." };
  const factor = plugCount * (1 + overagePct / 100);
  const totalCellsMillions = plugCount * cellsPerPlugMillions;
  const totalAgaroseVolUl = plugVolUl * factor;
  const totalBluntingMixUl = bluntingRxnUl * factor;
  const verdict = cellsPerPlugMillions >= 5 && cellsPerPlugMillions <= 20
    ? "PASS (5-20M cells/plug optimal for intact chromatin DSB capture)"
    : "WARN (standard END-seq embeds 5-20M cells per agarose plug)";
  return finiteOk({
    ok: true, plugCount, totalCellsMillions, totalAgaroseVolUl, totalBluntingMixUl, verdict,
    tableData: {
      columns: ["END-seq Plug Mix Parameter", "Value", "Notes"],
      rows: [
        ["Agarose plugs", String(plugCount), `${cellsPerPlugMillions.toFixed(1)}M cells/plug (total ${totalCellsMillions.toFixed(1)}M)`],
        ["Total LMP agarose mix (uL)", totalAgaroseVolUl.toFixed(1), `${plugVolUl.toFixed(1)} uL/plug + ${overagePct.toFixed(1)}% overage`],
        ["Total ExoVII/ExoT blunting mix (uL)", totalBluntingMixUl.toFixed(1), verdict],
      ],
    },
  });
}

export interface EndResectionQcInput {
  dsbPeakReads: number;
  backgroundReads: number;
  medianResectionBp: number;
  minFoldEnrichment: number;
}
export interface EndResectionQcResult {
  foldEnrichment: number;
  medianResectionBp: number;
  resectionClass: string;
  verdict: string;
  tableData: TableData;
}
export function computeEndResectionQc(input: EndResectionQcInput): Result<EndResectionQcResult> {
  const { dsbPeakReads, backgroundReads, medianResectionBp, minFoldEnrichment } = input;
  if (!Number.isInteger(dsbPeakReads) || dsbPeakReads < 0) return { ok: false, error: "dsbPeakReads must be an integer >= 0." };
  if (!Number.isInteger(backgroundReads) || backgroundReads <= 0) return { ok: false, error: "backgroundReads must be an integer > 0." };
  if (!Number.isFinite(medianResectionBp) || medianResectionBp < 0 || medianResectionBp > 100000) {
    return { ok: false, error: "medianResectionBp must be 0-100000." };
  }
  if (!Number.isFinite(minFoldEnrichment) || minFoldEnrichment <= 0) return { ok: false, error: "minFoldEnrichment must be > 0." };
  const foldEnrichment = dsbPeakReads / backgroundReads;
  const resectionClass = medianResectionBp >= 500
    ? "Extensive resection (HR-competent >=500 bp)"
    : medianResectionBp >= 50
      ? "Short-range resection (50-499 bp)"
      : "Unresected / blunt DSB (<50 bp)";
  const verdict = foldEnrichment >= minFoldEnrichment ? "PASS (strong DSB signal over background)" : "FAIL (weak DSB peak enrichment)";
  return finiteOk({
    ok: true, foldEnrichment, medianResectionBp, resectionClass, verdict,
    tableData: {
      columns: ["END-seq Resection QC Metric", "Value", "Notes"],
      rows: [
        ["DSB peak / background fold", `${foldEnrichment.toFixed(2)}x`, verdict],
        ["Median resection track (bp)", String(medianResectionBp), resectionClass],
      ],
    },
  });
}

export interface EndStrandQcInput {
  leftEndMinusReads: number;
  rightEndPlusReads: number;
  maxAsymmetryPct: number;
}
export interface EndStrandQcResult {
  leftEndPct: number;
  rightEndPct: number;
  asymmetryPp: number;
  verdict: string;
  tableData: TableData;
}
export function computeEndStrandQc(input: EndStrandQcInput): Result<EndStrandQcResult> {
  const { leftEndMinusReads, rightEndPlusReads, maxAsymmetryPct } = input;
  if (!Number.isInteger(leftEndMinusReads) || leftEndMinusReads < 0) return { ok: false, error: "leftEndMinusReads must be an integer >= 0." };
  if (!Number.isInteger(rightEndPlusReads) || rightEndPlusReads < 0) return { ok: false, error: "rightEndPlusReads must be an integer >= 0." };
  if (!Number.isFinite(maxAsymmetryPct) || maxAsymmetryPct <= 0 || maxAsymmetryPct > 50) return { ok: false, error: "maxAsymmetryPct must be in (0, 50]." };
  const scale = Math.max(leftEndMinusReads, rightEndPlusReads, 1);
  const sum = leftEndMinusReads / scale + rightEndPlusReads / scale;
  if (sum <= 0) return { ok: false, error: "Total DSB end reads must be > 0." };
  const leftEndPct = ((leftEndMinusReads / scale) / sum) * 100;
  const rightEndPct = ((rightEndPlusReads / scale) / sum) * 100;
  const asymmetryPp = Math.abs(leftEndPct - 50);
  const verdict = asymmetryPp <= maxAsymmetryPct ? "PASS (symmetric two-ended DSB capture)" : "WARN (one-ended break or directional bias)";
  return finiteOk({
    ok: true, leftEndPct, rightEndPct, asymmetryPp, verdict,
    tableData: {
      columns: ["END-seq Strand Symmetry Metric", "Value", "Notes"],
      rows: [
        ["Left-end (-) / Right-end (+) (%)", `${leftEndPct.toFixed(2)}% / ${rightEndPct.toFixed(2)}%`, "Canonical two-ended DSB yields ~50/50 split"],
        ["Deviation from 50% (pp)", asymmetryPp.toFixed(2), verdict],
      ],
    },
  });
}
