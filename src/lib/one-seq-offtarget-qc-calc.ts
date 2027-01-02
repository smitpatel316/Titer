// ONE-seq synthetic oligo-library off-target cleavage mix, ONE-score QC, and library barcode uniformity QC (Roadmap D4-428).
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

export interface OneCleavageMixInput {
  oligoPoolNgPerRxn: number;
  rnpNmFinal: number;
  rxnVolUl: number;
  replicates: number;
  overagePct: number;
}
export interface OneCleavageMixResult {
  rnpFmolPerRxn: number;
  totalOligoNg: number;
  totalRxnVolUl: number;
  replicates: number;
  verdict: string;
  tableData: TableData;
}
export function computeOneCleavageMix(input: OneCleavageMixInput): Result<OneCleavageMixResult> {
  const { oligoPoolNgPerRxn, rnpNmFinal, rxnVolUl, replicates, overagePct } = input;
  if (!Number.isFinite(oligoPoolNgPerRxn) || oligoPoolNgPerRxn <= 0) return { ok: false, error: "oligoPoolNgPerRxn must be > 0." };
  if (!Number.isFinite(rnpNmFinal) || rnpNmFinal <= 0) return { ok: false, error: "rnpNmFinal must be > 0." };
  if (!Number.isFinite(rxnVolUl) || rxnVolUl <= 0) return { ok: false, error: "rxnVolUl must be > 0." };
  if (!Number.isInteger(replicates) || replicates < 1 || replicates > 384) return { ok: false, error: "replicates must be an integer 1-384." };
  if (!Number.isFinite(overagePct) || overagePct < 0 || overagePct > 50) return { ok: false, error: "overagePct must be 0-50." };
  // nM * uL = fmol
  const rnpFmolPerRxn = rnpNmFinal * rxnVolUl;
  const factor = replicates * (1 + overagePct / 100);
  const totalOligoNg = oligoPoolNgPerRxn * factor;
  const totalRxnVolUl = rxnVolUl * factor;
  const verdict = rnpNmFinal >= 100 && oligoPoolNgPerRxn >= 20
    ? "PASS (RNP >= 100 nM and oligo pool >= 20 ng/rxn)"
    : "WARN (check RNP >= 100 nM and oligo input >= 20 ng for ONE-seq saturation)";
  return finiteOk({
    ok: true, rnpFmolPerRxn, totalOligoNg, totalRxnVolUl, replicates, verdict,
    tableData: {
      columns: ["ONE-seq Cleavage Mix Parameter", "Value", "Notes"],
      rows: [
        ["RNP / reaction (fmol)", rnpFmolPerRxn.toFixed(1), `${rnpNmFinal.toFixed(1)} nM in ${rxnVolUl.toFixed(1)} uL`],
        ["Replicates", String(replicates), `Overage ${overagePct.toFixed(1)}%`],
        ["Total oligo pool (ng)", totalOligoNg.toFixed(1), `${oligoPoolNgPerRxn.toFixed(1)} ng/rxn`],
        ["Total reaction volume (uL)", totalRxnVolUl.toFixed(1), verdict],
      ],
    },
  });
}

export interface OneScoreQcInput {
  onTargetCleavedReads: number;
  topOffTargetCleavedReads: number;
  totalCleavedOffTargetsAbove001: number;
  maxTopOneScore: number;
}
export interface OneScoreQcResult {
  topOffTargetOneScore: number;
  sitesAbove001: number;
  verdict: string;
  tableData: TableData;
}
export function computeOneScoreQc(input: OneScoreQcInput): Result<OneScoreQcResult> {
  const { onTargetCleavedReads, topOffTargetCleavedReads, totalCleavedOffTargetsAbove001, maxTopOneScore } = input;
  if (!Number.isInteger(onTargetCleavedReads) || onTargetCleavedReads <= 0) return { ok: false, error: "onTargetCleavedReads must be an integer > 0." };
  if (!Number.isInteger(topOffTargetCleavedReads) || topOffTargetCleavedReads < 0) return { ok: false, error: "topOffTargetCleavedReads must be an integer >= 0." };
  if (!Number.isInteger(totalCleavedOffTargetsAbove001) || totalCleavedOffTargetsAbove001 < 0) {
    return { ok: false, error: "totalCleavedOffTargetsAbove001 must be an integer >= 0." };
  }
  if (!Number.isFinite(maxTopOneScore) || maxTopOneScore <= 0 || maxTopOneScore > 1) {
    return { ok: false, error: "maxTopOneScore must be in (0, 1]." };
  }
  const topOffTargetOneScore = topOffTargetCleavedReads / onTargetCleavedReads;
  const verdict = topOffTargetOneScore <= maxTopOneScore
    ? "PASS (top off-target ONE-score within threshold)"
    : "FAIL (high-activity off-target exceeds ONE-score threshold)";
  return finiteOk({
    ok: true, topOffTargetOneScore, sitesAbove001: totalCleavedOffTargetsAbove001, verdict,
    tableData: {
      columns: ["ONE-seq Score QC Metric", "Value", "Notes"],
      rows: [
        ["Top off-target ONE-score", fmtSig(topOffTargetOneScore), "topOffTarget / onTarget cleaved reads"],
        ["Sites with ONE-score >= 0.01", String(totalCleavedOffTargetsAbove001), "Candidate nominated sites"],
        ["QC Verdict", verdict, `Threshold <= ${fmtSig(maxTopOneScore)}`],
      ],
    },
  });
}

export interface OneLibraryQcInput {
  designedTargets: number;
  detectedTargets: number;
  p90Coverage: number;
  p10Coverage: number;
  maxFoldSkew: number;
}
export interface OneLibraryQcResult {
  targetRecoveryPct: number;
  p90ToP10Skew: number;
  detectedTargets: number;
  verdict: string;
  tableData: TableData;
}
export function computeOneLibraryQc(input: OneLibraryQcInput): Result<OneLibraryQcResult> {
  const { designedTargets, detectedTargets, p90Coverage, p10Coverage, maxFoldSkew } = input;
  if (!Number.isInteger(designedTargets) || designedTargets < 1) return { ok: false, error: "designedTargets must be an integer >= 1." };
  if (!Number.isInteger(detectedTargets) || detectedTargets < 0 || detectedTargets > designedTargets) {
    return { ok: false, error: "detectedTargets must be an integer in [0, designedTargets]." };
  }
  if (!Number.isFinite(p90Coverage) || p90Coverage <= 0 || !Number.isFinite(p10Coverage) || p10Coverage <= 0 || p90Coverage < p10Coverage) {
    return { ok: false, error: "p90Coverage and p10Coverage must be > 0 with p90 >= p10." };
  }
  if (!Number.isFinite(maxFoldSkew) || maxFoldSkew < 1) return { ok: false, error: "maxFoldSkew must be >= 1." };
  const targetRecoveryPct = (detectedTargets / designedTargets) * 100;
  const p90ToP10Skew = p90Coverage / p10Coverage;
  const verdict = targetRecoveryPct >= 95 && p90ToP10Skew <= maxFoldSkew
    ? "PASS (high oligo recovery & uniform representation)"
    : "FAIL (oligo dropout or representation skew)";
  return finiteOk({
    ok: true, targetRecoveryPct, p90ToP10Skew, detectedTargets, verdict,
    tableData: {
      columns: ["ONE-seq Library QC Metric", "Value", "Notes"],
      rows: [
        ["Detected / designed targets", `${String(detectedTargets)} / ${String(designedTargets)}`, `${targetRecoveryPct.toFixed(2)}% recovery`],
        ["P90 / P10 coverage skew", `${p90ToP10Skew.toFixed(2)}x`, verdict],
      ],
    },
  });
}
