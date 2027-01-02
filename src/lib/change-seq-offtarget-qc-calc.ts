// CHANGE-seq circularized gDNA mix planner, in-vitro cleavage specificity QC, and circle-junction duplication QC (Roadmap D4-426).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export interface ChgCircleMixInput {
  gdnaNgPerRxn: number;
  tn5UlPerRxn: number;
  ligaseMixUlPerRxn: number;
  replicates: number;
  overagePct: number;
}
export interface ChgCircleMixResult {
  totalGdnaNg: number;
  totalTn5Ul: number;
  totalLigaseMixUl: number;
  replicates: number;
  verdict: string;
  tableData: TableData;
}
export function computeChgCircleMix(input: ChgCircleMixInput): Result<ChgCircleMixResult> {
  const { gdnaNgPerRxn, tn5UlPerRxn, ligaseMixUlPerRxn, replicates, overagePct } = input;
  if (!Number.isFinite(gdnaNgPerRxn) || gdnaNgPerRxn <= 0 || gdnaNgPerRxn > 1000000) return { ok: false, error: "gdnaNgPerRxn must be > 0 and <= 1000000." };
  if (!Number.isFinite(tn5UlPerRxn) || tn5UlPerRxn <= 0 || tn5UlPerRxn > 10000) return { ok: false, error: "tn5UlPerRxn must be > 0 and <= 10000." };
  if (!Number.isFinite(ligaseMixUlPerRxn) || ligaseMixUlPerRxn <= 0 || ligaseMixUlPerRxn > 10000) return { ok: false, error: "ligaseMixUlPerRxn must be > 0 and <= 10000." };
  if (!Number.isInteger(replicates) || replicates < 1 || replicates > 384) return { ok: false, error: "replicates must be an integer 1-384." };
  if (!Number.isFinite(overagePct) || overagePct < 0 || overagePct > 50) return { ok: false, error: "overagePct must be 0-50." };
  const factor = replicates * (1 + overagePct / 100);
  const totalGdnaNg = gdnaNgPerRxn * factor;
  const totalTn5Ul = tn5UlPerRxn * factor;
  const totalLigaseMixUl = ligaseMixUlPerRxn * factor;
  const verdict = gdnaNgPerRxn >= 500
    ? "PASS (gDNA input >= 500 ng for high-complexity circularization)"
    : "WARN (gDNA < 500 ng may reduce circle library complexity)";
  return finiteOk({
    ok: true, totalGdnaNg, totalTn5Ul, totalLigaseMixUl, replicates, verdict,
    tableData: {
      columns: ["CHANGE-seq Circularization Parameter", "Value", "Notes"],
      rows: [
        ["Replicates", String(replicates), `Overage ${overagePct.toFixed(1)}%`],
        ["Total gDNA input (ng)", totalGdnaNg.toFixed(1), verdict],
        ["Total Tn5 transposome (uL)", totalTn5Ul.toFixed(2), `${tn5UlPerRxn.toFixed(2)} uL/rxn`],
        ["Total ligase/exo mix (uL)", totalLigaseMixUl.toFixed(2), `${ligaseMixUlPerRxn.toFixed(2)} uL/rxn`],
      ],
    },
  });
}

export interface ChgCleavageQcInput {
  onTargetReads: number;
  offTargetReads: number;
  detectedOffTargetSites: number;
  minSpecPct: number;
}
export interface ChgCleavageQcResult {
  totalCleavageReads: number;
  specificityPct: number;
  offTargetFractionPct: number;
  meanReadsPerOffTarget: number;
  detectedOffTargetSites: number;
  verdict: string;
  tableData: TableData;
}
export function computeChgCleavageQc(input: ChgCleavageQcInput): Result<ChgCleavageQcResult> {
  const { onTargetReads, offTargetReads, detectedOffTargetSites, minSpecPct } = input;
  if (!Number.isInteger(onTargetReads) || onTargetReads < 0) return { ok: false, error: "onTargetReads must be an integer >= 0." };
  if (!Number.isInteger(offTargetReads) || offTargetReads < 0) return { ok: false, error: "offTargetReads must be an integer >= 0." };
  if (!Number.isInteger(detectedOffTargetSites) || detectedOffTargetSites < 0) return { ok: false, error: "detectedOffTargetSites must be an integer >= 0." };
  if (detectedOffTargetSites === 0 && offTargetReads > 0) return { ok: false, error: "detectedOffTargetSites cannot be 0 when offTargetReads > 0." };
  if (!Number.isFinite(minSpecPct) || minSpecPct < 0 || minSpecPct > 100) return { ok: false, error: "minSpecPct must be 0-100." };
  const scale = Math.max(onTargetReads, offTargetReads, 1);
  const sumScaled = onTargetReads / scale + offTargetReads / scale;
  if (sumScaled <= 0) return { ok: false, error: "Total cleavage reads must be > 0." };
  const totalCleavageReads = Math.min(Number.MAX_VALUE, sumScaled * scale); // saturate auxiliary total; percentages stay exact
  const specificityPct = ((onTargetReads / scale) / sumScaled) * 100;
  const offTargetFractionPct = ((offTargetReads / scale) / sumScaled) * 100;
  const meanReadsPerOffTarget = detectedOffTargetSites === 0 ? 0 : offTargetReads / detectedOffTargetSites;
  const verdict = specificityPct >= minSpecPct ? "PASS (in-vitro specificity meets threshold)" : "FAIL (broad off-target cleavage)";
  return finiteOk({
    ok: true, totalCleavageReads, specificityPct, offTargetFractionPct, meanReadsPerOffTarget, detectedOffTargetSites, verdict,
    tableData: {
      columns: ["CHANGE-seq Cleavage QC Metric", "Value", "Notes"],
      rows: [
        ["Total cleavage reads", String(totalCleavageReads), "RNP-cleaved circle reads"],
        ["On-target specificity (%)", specificityPct.toFixed(2), verdict],
        ["Off-target fraction (%)", offTargetFractionPct.toFixed(2), "Off-target cleavage share"],
        ["Off-target sites", String(detectedOffTargetSites), `Mean ${meanReadsPerOffTarget.toFixed(1)} reads/site`],
      ],
    },
  });
}

export interface ChgJunctionQcInput {
  totalReads: number;
  alignedCleavageReads: number;
  uniqueCleavageReads: number;
  minAlignedPct: number;
}
export interface ChgJunctionQcResult {
  alignedPct: number;
  uniqueRetentionPct: number;
  duplicationFold: number;
  verdict: string;
  tableData: TableData;
}
export function computeChgJunctionQc(input: ChgJunctionQcInput): Result<ChgJunctionQcResult> {
  const { totalReads, alignedCleavageReads, uniqueCleavageReads, minAlignedPct } = input;
  if (!Number.isInteger(totalReads) || totalReads <= 0) return { ok: false, error: "totalReads must be an integer > 0." };
  if (!Number.isInteger(alignedCleavageReads) || alignedCleavageReads <= 0 || alignedCleavageReads > totalReads) {
    return { ok: false, error: "alignedCleavageReads must be an integer > 0 and <= totalReads." };
  }
  if (!Number.isInteger(uniqueCleavageReads) || uniqueCleavageReads <= 0 || uniqueCleavageReads > alignedCleavageReads) {
    return { ok: false, error: "uniqueCleavageReads must be an integer > 0 and <= alignedCleavageReads." };
  }
  if (!Number.isFinite(minAlignedPct) || minAlignedPct < 0 || minAlignedPct > 100) {
    return { ok: false, error: "minAlignedPct must be 0-100." };
  }
  const alignedPct = (alignedCleavageReads / totalReads) * 100;
  const uniqueRetentionPct = (uniqueCleavageReads / alignedCleavageReads) * 100;
  const duplicationFold = alignedCleavageReads / uniqueCleavageReads;
  const verdict = alignedPct >= minAlignedPct ? "PASS (cleavage-window alignment acceptable)" : "FAIL (low cleavage-window alignment)";
  return finiteOk({
    ok: true, alignedPct, uniqueRetentionPct, duplicationFold, verdict,
    tableData: {
      columns: ["CHANGE-seq Junction QC Metric", "Value", "Notes"],
      rows: [
        ["Aligned cleavage reads (%)", alignedPct.toFixed(2), verdict],
        ["Unique cleavage retention (%)", uniqueRetentionPct.toFixed(2), "Unique / aligned cleavage reads"],
        ["PCR duplication fold", duplicationFold.toFixed(2), "Aligned / unique cleavage reads"],
      ],
    },
  });
}
