// TAG-seq dsODN/RNP nucleofection planner, off-target specificity QC, and strand/orientation balance QC (Roadmap D4-424).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export interface TagNucleofectionInput {
  cas9Pmol: number;
  sgrnaToCas9Ratio: number;
  dsodnPmol: number;
  replicates: number;
  overagePct: number;
}
export interface TagNucleofectionResult {
  sgrnaPerRxnPmol: number;
  totalCas9Pmol: number;
  totalSgrnaPmol: number;
  totalDsodnPmol: number;
  dsodnToRnpRatio: number;
  replicates: number;
  verdict: string;
  tableData: TableData;
}
export function computeTagNucleofection(input: TagNucleofectionInput): Result<TagNucleofectionResult> {
  const { cas9Pmol, sgrnaToCas9Ratio, dsodnPmol, replicates, overagePct } = input;
  if (!Number.isFinite(cas9Pmol) || cas9Pmol <= 0 || cas9Pmol > 10000) return { ok: false, error: "cas9Pmol must be > 0 and <= 10000." };
  if (!Number.isFinite(sgrnaToCas9Ratio) || sgrnaToCas9Ratio <= 0 || sgrnaToCas9Ratio > 1000) return { ok: false, error: "sgrnaToCas9Ratio must be > 0 and <= 1000." };
  if (!Number.isFinite(dsodnPmol) || dsodnPmol <= 0 || dsodnPmol > 10000) return { ok: false, error: "dsodnPmol must be > 0 and <= 10000." };
  if (!Number.isInteger(replicates) || replicates < 1 || replicates > 384) return { ok: false, error: "replicates must be an integer 1-384." };
  if (!Number.isFinite(overagePct) || overagePct < 0 || overagePct > 50) return { ok: false, error: "overagePct must be 0-50." };

  const sgrnaPerRxnPmol = cas9Pmol * sgrnaToCas9Ratio;
  const factor = replicates * (1 + overagePct / 100);
  const totalCas9Pmol = cas9Pmol * factor;
  const totalSgrnaPmol = sgrnaPerRxnPmol * factor;
  const totalDsodnPmol = dsodnPmol * factor;
  const dsodnToRnpRatio = dsodnPmol / cas9Pmol;
  const verdict = sgrnaToCas9Ratio >= 1.2 && dsodnPmol >= 5
    ? "PASS (sgRNA:Cas9 >= 1.2 & dsODN >= 5 pmol)"
    : "WARN (verify sgRNA molar excess >= 1.2x and dsODN >= 5 pmol)";
  return finiteOk({
    ok: true, sgrnaPerRxnPmol, totalCas9Pmol, totalSgrnaPmol, totalDsodnPmol, dsodnToRnpRatio, replicates, verdict,
    tableData: {
      columns: ["TAG-seq Nucleofection Parameter", "Value", "Notes"],
      rows: [
        ["Cas9 / reaction (pmol)", cas9Pmol.toFixed(2), "RNP nuclease core"],
        ["sgRNA / reaction (pmol)", sgrnaPerRxnPmol.toFixed(2), `Ratio ${sgrnaToCas9Ratio.toFixed(2)}:1`],
        ["dsODN tag / reaction (pmol)", dsodnPmol.toFixed(2), `dsODN:RNP = ${dsodnToRnpRatio.toFixed(2)}`],
        ["Replicates", String(replicates), `Overage ${overagePct.toFixed(1)}%`],
        ["Total Cas9 / sgRNA / dsODN (pmol)", `${totalCas9Pmol.toFixed(1)} / ${totalSgrnaPmol.toFixed(1)} / ${totalDsodnPmol.toFixed(1)}`, verdict],
      ],
    },
  });
}

export interface TagSpecQcInput {
  onTargetReads: number;
  offTargetReads: number;
  offTargetSites: number;
  minSpecPct: number;
}
export interface TagSpecQcResult {
  totalTaggedReads: number;
  specificityIndexPct: number;
  offTargetBurdenPct: number;
  meanReadsPerOffTarget: number;
  offTargetSites: number;
  verdict: string;
  tableData: TableData;
}
export function computeTagSpecQc(input: TagSpecQcInput): Result<TagSpecQcResult> {
  const { onTargetReads, offTargetReads, offTargetSites, minSpecPct } = input;
  if (!Number.isInteger(onTargetReads) || onTargetReads < 0) return { ok: false, error: "onTargetReads must be an integer >= 0." };
  if (!Number.isInteger(offTargetReads) || offTargetReads < 0) return { ok: false, error: "offTargetReads must be an integer >= 0." };
  if (!Number.isInteger(offTargetSites) || offTargetSites < 0) return { ok: false, error: "offTargetSites must be an integer >= 0." };
  if (offTargetSites === 0 && offTargetReads > 0) return { ok: false, error: "offTargetSites cannot be 0 when offTargetReads > 0." };
  if (!Number.isFinite(minSpecPct) || minSpecPct < 0 || minSpecPct > 100) return { ok: false, error: "minSpecPct must be 0-100." };
  const scale = Math.max(onTargetReads, offTargetReads, 1);
  const sumScaled = onTargetReads / scale + offTargetReads / scale;
  if (sumScaled <= 0) return { ok: false, error: "Total tagged reads must be > 0." };
  const totalTaggedReads = Math.min(Number.MAX_VALUE, sumScaled * scale); // saturate auxiliary total; percentages stay exact
  const specificityIndexPct = ((onTargetReads / scale) / sumScaled) * 100;
  const offTargetBurdenPct = ((offTargetReads / scale) / sumScaled) * 100;
  const meanReadsPerOffTarget = offTargetSites === 0 ? 0 : offTargetReads / offTargetSites;
  const verdict = specificityIndexPct >= minSpecPct ? "PASS (meets specificity index)" : "FAIL (below specificity index)";
  return finiteOk({
    ok: true, totalTaggedReads, specificityIndexPct, offTargetBurdenPct, meanReadsPerOffTarget, offTargetSites, verdict,
    tableData: {
      columns: ["TAG-seq Specificity Metric", "Value", "Notes"],
      rows: [
        ["Total tagged reads", String(totalTaggedReads), "On + off-target dsODN tags"],
        ["Specificity index (%)", specificityIndexPct.toFixed(2), verdict],
        ["Off-target burden (%)", offTargetBurdenPct.toFixed(2), "Off-target tagged fraction"],
        ["Off-target sites", String(offTargetSites), `Mean ${meanReadsPerOffTarget.toFixed(1)} reads/site`],
      ],
    },
  });
}

export interface TagStrandQcInput {
  plusStrandReads: number;
  minusStrandReads: number;
  forwardTagReads: number;
  reverseTagReads: number;
  maxDeviationPct: number;
}
export interface TagStrandQcResult {
  plusStrandPct: number;
  forwardTagPct: number;
  maxDeviationFrom50Pct: number;
  verdict: string;
  tableData: TableData;
}
export function computeTagStrandQc(input: TagStrandQcInput): Result<TagStrandQcResult> {
  const { plusStrandReads, minusStrandReads, forwardTagReads, reverseTagReads, maxDeviationPct } = input;
  if (![plusStrandReads, minusStrandReads, forwardTagReads, reverseTagReads].every((v) => Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Strand and tag-orientation read counts must be integers >= 0." };
  }
  if (!Number.isFinite(maxDeviationPct) || maxDeviationPct < 0 || maxDeviationPct > 50) {
    return { ok: false, error: "maxDeviationPct must be in [0, 50]." };
  }
  const sScale = Math.max(plusStrandReads, minusStrandReads, 1);
  const sSum = plusStrandReads / sScale + minusStrandReads / sScale;
  if (sSum <= 0) return { ok: false, error: "Total strand reads must be > 0." };
  const tScale = Math.max(forwardTagReads, reverseTagReads, 1);
  const tSum = forwardTagReads / tScale + reverseTagReads / tScale;
  if (tSum <= 0) return { ok: false, error: "Total tag-orientation reads must be > 0." };

  const plusStrandPct = ((plusStrandReads / sScale) / sSum) * 100;
  const forwardTagPct = ((forwardTagReads / tScale) / tSum) * 100;
  const maxDeviationFrom50Pct = Math.max(Math.abs(plusStrandPct - 50), Math.abs(forwardTagPct - 50));
  const verdict = maxDeviationFrom50Pct <= maxDeviationPct ? "PASS (balanced bidirectional integration)" : "FAIL (strand or orientation bias)";
  return finiteOk({
    ok: true, plusStrandPct, forwardTagPct, maxDeviationFrom50Pct, verdict,
    tableData: {
      columns: ["TAG-seq Strand/Orientation QC", "Value", "Notes"],
      rows: [
        ["Plus strand share (%)", plusStrandPct.toFixed(2), "Target ~50%"],
        ["Forward tag share (%)", forwardTagPct.toFixed(2), "Target ~50%"],
        ["Max deviation from 50% (pp)", maxDeviationFrom50Pct.toFixed(2), verdict],
      ],
    },
  });
}
