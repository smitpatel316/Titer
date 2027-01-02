// rhAmpSeq multiplexed RNase H2 PCR planner, background-subtracted editing QC, and amplicon uniformity QC (Roadmap D4-432).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export interface RhampPcrMixInput {
  sampleCount: number;
  pcr1VolUl: number;
  gdnaNgPerSample: number;
  overagePct: number;
}
export interface RhampPcrMixResult {
  sampleCount: number;
  totalMasterMixUl: number;
  totalGdnaNg: number;
  verdict: string;
  tableData: TableData;
}
export function computeRhampPcrMix(input: RhampPcrMixInput): Result<RhampPcrMixResult> {
  const { sampleCount, pcr1VolUl, gdnaNgPerSample, overagePct } = input;
  if (!Number.isInteger(sampleCount) || sampleCount < 1 || sampleCount > 384) return { ok: false, error: "sampleCount must be an integer 1-384." };
  if (!Number.isFinite(pcr1VolUl) || pcr1VolUl <= 0) return { ok: false, error: "pcr1VolUl must be > 0." };
  if (!Number.isFinite(gdnaNgPerSample) || gdnaNgPerSample <= 0) return { ok: false, error: "gdnaNgPerSample must be > 0." };
  if (!Number.isFinite(overagePct) || overagePct < 0 || overagePct > 50) return { ok: false, error: "overagePct must be 0-50." };
  const factor = sampleCount * (1 + overagePct / 100);
  const totalMasterMixUl = pcr1VolUl * factor;
  const totalGdnaNg = gdnaNgPerSample * sampleCount;
  const verdict = gdnaNgPerSample >= 10
    ? "PASS (gDNA >= 10 ng/sample supports ~3000 haploid genome copies for 0.1% LOD)"
    : "WARN (gDNA < 10 ng/sample limits sub-1% off-target sensitivity)";
  return finiteOk({
    ok: true, sampleCount, totalMasterMixUl, totalGdnaNg, verdict,
    tableData: {
      columns: ["rhAmpSeq PCR1 Mix Parameter", "Value", "Notes"],
      rows: [
        ["Samples", String(sampleCount), `Overage ${overagePct.toFixed(1)}%`],
        ["Total PCR1 mix volume (uL)", totalMasterMixUl.toFixed(1), `${pcr1VolUl.toFixed(1)} uL/rxn`],
        ["Total gDNA input (ng)", totalGdnaNg.toFixed(1), verdict],
      ],
    },
  });
}

export interface RhampEditQcInput {
  treatedEditedReads: number;
  treatedTotalReads: number;
  controlEditedReads: number;
  controlTotalReads: number;
  minNetEditPct: number;
}
export interface RhampEditQcResult {
  treatedEditPct: number;
  controlBgPct: number;
  netEditPct: number;
  signalToBgRatio: number | null;
  verdict: string;
  tableData: TableData;
}
export function computeRhampEditQc(input: RhampEditQcInput): Result<RhampEditQcResult> {
  const { treatedEditedReads, treatedTotalReads, controlEditedReads, controlTotalReads, minNetEditPct } = input;
  if (!Number.isInteger(treatedTotalReads) || treatedTotalReads <= 0) return { ok: false, error: "treatedTotalReads must be an integer > 0." };
  if (!Number.isInteger(treatedEditedReads) || treatedEditedReads < 0 || treatedEditedReads > treatedTotalReads) {
    return { ok: false, error: "treatedEditedReads must be an integer in [0, treatedTotalReads]." };
  }
  if (!Number.isInteger(controlTotalReads) || controlTotalReads <= 0) return { ok: false, error: "controlTotalReads must be an integer > 0." };
  if (!Number.isInteger(controlEditedReads) || controlEditedReads < 0 || controlEditedReads > controlTotalReads) {
    return { ok: false, error: "controlEditedReads must be an integer in [0, controlTotalReads]." };
  }
  if (!Number.isFinite(minNetEditPct) || minNetEditPct < 0 || minNetEditPct > 100) {
    return { ok: false, error: "minNetEditPct must be 0-100." };
  }
  const treatedEditPct = (treatedEditedReads / treatedTotalReads) * 100;
  const controlBgPct = (controlEditedReads / controlTotalReads) * 100;
  const netEditPct = treatedEditPct - controlBgPct;
  // Sweep210: zero background makes the ratio undefined (not a fabricated
  // 1e6, and 0/0 is not 1); report null with an undefined label.
  const signalToBgRatio = controlBgPct > 0 ? treatedEditPct / controlBgPct : null;
  const verdict = netEditPct >= minNetEditPct && treatedTotalReads >= 5000
    ? "PASS (validated editing above background with >=5000x depth)"
    : netEditPct < minNetEditPct
      ? "FAIL (net editing below threshold)"
      : "WARN (depth < 5000x limits low-frequency indel precision)";
  return finiteOk({
    ok: true, treatedEditPct, controlBgPct, netEditPct, signalToBgRatio, verdict,
    tableData: {
      columns: ["rhAmpSeq Editing QC Metric", "Value", "Notes"],
      rows: [
        ["Treated editing (%)", treatedEditPct.toFixed(3), `${String(treatedEditedReads)} / ${String(treatedTotalReads)}`],
        ["Untreated background (%)", controlBgPct.toFixed(3), `${String(controlEditedReads)} / ${String(controlTotalReads)}`],
        ["Net subtracted editing (%)", netEditPct.toFixed(3), verdict],
        ["Signal / background ratio", signalToBgRatio === null ? "undefined (zero background)" : signalToBgRatio.toFixed(2), "Treated % / control %"],
      ],
    },
  });
}

export interface RhampUniformityQcInput {
  panelTargetCount: number;
  targetsAbove02xMedian: number;
  medianDepth: number;
  minUniformityPct: number;
}
export interface RhampUniformityQcResult {
  uniformityPct: number;
  dropoutTargets: number;
  thresholdDepth02x: number;
  verdict: string;
  tableData: TableData;
}
export function computeRhampUniformityQc(input: RhampUniformityQcInput): Result<RhampUniformityQcResult> {
  const { panelTargetCount, targetsAbove02xMedian, medianDepth, minUniformityPct } = input;
  if (!Number.isInteger(panelTargetCount) || panelTargetCount < 1) return { ok: false, error: "panelTargetCount must be an integer >= 1." };
  if (!Number.isInteger(targetsAbove02xMedian) || targetsAbove02xMedian < 0 || targetsAbove02xMedian > panelTargetCount) {
    return { ok: false, error: "targetsAbove02xMedian must be an integer in [0, panelTargetCount]." };
  }
  if (!Number.isFinite(medianDepth) || medianDepth <= 0) return { ok: false, error: "medianDepth must be > 0." };
  if (!Number.isFinite(minUniformityPct) || minUniformityPct < 0 || minUniformityPct > 100) return { ok: false, error: "minUniformityPct must be 0-100." };
  const uniformityPct = (targetsAbove02xMedian / panelTargetCount) * 100;
  const dropoutTargets = panelTargetCount - targetsAbove02xMedian;
  const thresholdDepth02x = 0.2 * medianDepth;
  const verdict = uniformityPct >= minUniformityPct ? "PASS (multiplex panel uniformity acceptable)" : "FAIL (excessive amplicon dropout)";
  return finiteOk({
    ok: true, uniformityPct, dropoutTargets, thresholdDepth02x, verdict,
    tableData: {
      columns: ["rhAmpSeq Uniformity QC Metric", "Value", "Notes"],
      rows: [
        ["Panel targets >= 0.2x median", `${String(targetsAbove02xMedian)} / ${String(panelTargetCount)}`, `${uniformityPct.toFixed(1)}% uniformity`],
        ["Low-depth dropout targets", String(dropoutTargets), `0.2x median cutoff = ${thresholdDepth02x.toFixed(0)}x`],
        ["QC Verdict", verdict, `Minimum ${minUniformityPct.toFixed(1)}%`],
      ],
    },
  });
}
