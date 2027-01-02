// IDLV capture off-target assay co-transduction, CLIS enrichment, and LAM-PCR complexity QC (Roadmap D4-422).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export interface IdlvTransductionInput {
  cellCount: number;
  targetMoi: number;
  stockTiterTuPerMl: number;
  reactionVolUl: number;
  replicates: number;
  overagePct: number;
}
export interface IdlvTransductionResult {
  tuPerWell: number;
  vectorVolPerWellUl: number;
  mediaFillPerWellUl: number;
  totalVectorVolUl: number;
  totalMixVolUl: number;
  replicates: number;
  verdict: string;
  tableData: TableData;
}
export function computeIdlvTransduction(input: IdlvTransductionInput): Result<IdlvTransductionResult> {
  const { cellCount, targetMoi, stockTiterTuPerMl, reactionVolUl, replicates, overagePct } = input;
  if (!Number.isInteger(cellCount) || cellCount <= 0 || cellCount > 1000000000) return { ok: false, error: "cellCount must be an integer 1-1000000000." };
  if (!Number.isFinite(targetMoi) || targetMoi <= 0 || targetMoi > 1000) return { ok: false, error: "targetMoi must be > 0 and <= 1000." };
  if (!Number.isFinite(stockTiterTuPerMl) || stockTiterTuPerMl <= 0 || stockTiterTuPerMl > 1000000000000) return { ok: false, error: "stockTiterTuPerMl must be > 0 and <= 1000000000000." };
  if (!Number.isFinite(reactionVolUl) || reactionVolUl <= 0 || reactionVolUl > 100000) return { ok: false, error: "reactionVolUl must be > 0 and <= 100000." };
  if (!Number.isInteger(replicates) || replicates < 1 || replicates > 384) return { ok: false, error: "replicates must be an integer 1-384." };
  if (!Number.isFinite(overagePct) || overagePct < 0 || overagePct > 50) return { ok: false, error: "overagePct must be 0-50." };

  const tuPerWell = cellCount * targetMoi;
  const vectorVolPerWellUl = (tuPerWell / stockTiterTuPerMl) * 1000;
  if (vectorVolPerWellUl > reactionVolUl) return { ok: false, error: "Required IDLV stock volume exceeds reactionVolUl; concentrate vector or lower MOI." };
  const mediaFillPerWellUl = reactionVolUl - vectorVolPerWellUl;
  const factor = replicates * (1 + overagePct / 100);
  const totalVectorVolUl = vectorVolPerWellUl * factor;
  const totalMixVolUl = reactionVolUl * factor;
  const verdict = targetMoi >= 5 && vectorVolPerWellUl <= reactionVolUl * 0.5
    ? "PASS (MOI >= 5, vector <= 50% well volume)"
    : targetMoi < 5
      ? "WARN (MOI < 5 may reduce off-target DSB capture sensitivity)"
      : "WARN (vector volume > 50% of well volume)";
  return finiteOk({
    ok: true, tuPerWell, vectorVolPerWellUl, mediaFillPerWellUl, totalVectorVolUl, totalMixVolUl, replicates, verdict,
    tableData: {
      columns: ["IDLV Co-Transduction Parameter", "Value", "Notes"],
      rows: [
        ["TU per well", tuPerWell.toExponential(3), "cellCount * targetMoi"],
        ["IDLV stock / well (uL)", vectorVolPerWellUl.toFixed(2), "Transducing vector volume"],
        ["Media fill / well (uL)", mediaFillPerWellUl.toFixed(2), "Remainder to reactionVolUl"],
        ["Replicates", String(replicates), `Overage ${overagePct.toFixed(1)}%`],
        ["Total IDLV stock (uL)", totalVectorVolUl.toFixed(2), "Includes overage"],
        ["Total mix volume (uL)", totalMixVolUl.toFixed(2), verdict],
      ],
    },
  });
}

export interface IdlvClisQcInput {
  onTargetClisReads: number;
  offTargetClisReads: number;
  backgroundSingletons: number;
  clisLociCount: number;
  minSpecPct: number;
}
export interface IdlvClisQcResult {
  totalClisReads: number;
  onTargetSpecPct: number;
  offTargetCapturePct: number;
  clisToBackgroundRatio: number;
  meanReadsPerClis: number;
  clisLociCount: number;
  verdict: string;
  tableData: TableData;
}
export function computeIdlvClisQc(input: IdlvClisQcInput): Result<IdlvClisQcResult> {
  const { onTargetClisReads, offTargetClisReads, backgroundSingletons, clisLociCount, minSpecPct } = input;
  if (!Number.isInteger(onTargetClisReads) || onTargetClisReads < 0) return { ok: false, error: "onTargetClisReads must be an integer >= 0." };
  if (!Number.isInteger(offTargetClisReads) || offTargetClisReads < 0) return { ok: false, error: "offTargetClisReads must be an integer >= 0." };
  if (!Number.isInteger(backgroundSingletons) || backgroundSingletons <= 0) return { ok: false, error: "backgroundSingletons must be an integer > 0." };
  if (!Number.isInteger(clisLociCount) || clisLociCount < 1) return { ok: false, error: "clisLociCount must be an integer >= 1." };
  if (!Number.isFinite(minSpecPct) || minSpecPct < 0 || minSpecPct > 100) return { ok: false, error: "minSpecPct must be 0-100." };
  const scale = Math.max(onTargetClisReads, offTargetClisReads, backgroundSingletons, 1);
  const sumScaled = onTargetClisReads / scale + offTargetClisReads / scale;
  if (sumScaled <= 0) return { ok: false, error: "Total CLIS reads must be > 0." };
  const totalClisReads = Math.min(Number.MAX_VALUE, sumScaled * scale); // saturate auxiliary total; percentages stay exact
  const onTargetSpecPct = ((onTargetClisReads / scale) / sumScaled) * 100;
  const offTargetCapturePct = ((offTargetClisReads / scale) / sumScaled) * 100;
  const clisToBackgroundRatio = Math.min(Number.MAX_VALUE, sumScaled / (backgroundSingletons / scale));
  const meanReadsPerClis = totalClisReads / clisLociCount;
  const verdict = onTargetSpecPct >= minSpecPct ? "PASS (meets specificity threshold)" : "FAIL (below specificity threshold)";
  return finiteOk({
    ok: true, totalClisReads, onTargetSpecPct, offTargetCapturePct, clisToBackgroundRatio, meanReadsPerClis, clisLociCount, verdict,
    tableData: {
      columns: ["IDLV CLIS QC Metric", "Value", "Notes"],
      rows: [
        ["Total CLIS reads", String(totalClisReads), "Clustered integration site junctions"],
        ["On-target specificity (%)", onTargetSpecPct.toFixed(2), verdict],
        ["Off-target capture (%)", offTargetCapturePct.toFixed(2), "Off-target fraction"],
        ["CLIS / background ratio", clisToBackgroundRatio >= 1000000 ? clisToBackgroundRatio.toExponential(4) : clisToBackgroundRatio.toFixed(2), "Enrichment vs random singletons"],
        ["CLIS loci count", String(clisLociCount), "Distinct clustered loci"],
        ["Mean reads / CLIS", meanReadsPerClis >= 1000000 ? meanReadsPerClis.toExponential(4) : meanReadsPerClis.toFixed(1), "Reads per cluster"],
      ],
    },
  });
}

export interface IdlvLampcrQcInput {
  totalJunctionReads: number;
  mappedJunctionReads: number;
  uniqueShearSites: number;
  minComplexityPct: number;
}
export interface IdlvLampcrQcResult {
  mappingPct: number;
  shearComplexityPct: number;
  pcrDuplicationFold: number;
  uniqueShearSites: number;
  verdict: string;
  tableData: TableData;
}
export function computeIdlvLampcrQc(input: IdlvLampcrQcInput): Result<IdlvLampcrQcResult> {
  const { totalJunctionReads, mappedJunctionReads, uniqueShearSites, minComplexityPct } = input;
  if (!Number.isInteger(totalJunctionReads) || totalJunctionReads <= 0) return { ok: false, error: "totalJunctionReads must be an integer > 0." };
  if (!Number.isInteger(mappedJunctionReads) || mappedJunctionReads <= 0 || mappedJunctionReads > totalJunctionReads) {
    return { ok: false, error: "mappedJunctionReads must be an integer > 0 and <= totalJunctionReads." };
  }
  if (!Number.isInteger(uniqueShearSites) || uniqueShearSites < 1 || uniqueShearSites > mappedJunctionReads) {
    return { ok: false, error: "uniqueShearSites must be an integer >= 1 and <= mappedJunctionReads." };
  }
  if (!Number.isFinite(minComplexityPct) || minComplexityPct < 0 || minComplexityPct > 100) {
    return { ok: false, error: "minComplexityPct must be 0-100." };
  }
  const mappingPct = (mappedJunctionReads / totalJunctionReads) * 100;
  const shearComplexityPct = (uniqueShearSites / mappedJunctionReads) * 100;
  const pcrDuplicationFold = mappedJunctionReads / uniqueShearSites;
  const verdict = shearComplexityPct >= minComplexityPct ? "PASS (sufficient shear-site complexity)" : "FAIL (over-amplified LAM-PCR library)";
  return finiteOk({
    ok: true, mappingPct, shearComplexityPct, pcrDuplicationFold, uniqueShearSites, verdict,
    tableData: {
      columns: ["IDLV LAM-PCR Metric", "Value", "Notes"],
      rows: [
        ["Junction mapping (%)", mappingPct.toFixed(2), "Mapped / total junction reads"],
        ["Unique shear sites", String(uniqueShearSites), "Distinct fragment breakpoints"],
        ["Shear complexity (%)", shearComplexityPct.toFixed(2), verdict],
        ["PCR duplication fold", pcrDuplicationFold.toFixed(2), "Mapped / unique shear sites"],
      ],
    },
  });
}
