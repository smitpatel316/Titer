// HiChIP proximity-ligation & ChIP mix planner, long-range cis/FRiP QC, and biotin-pulldown artifact QC (Roadmap D4-444).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export interface HiChipMixInput {
  sampleCount: number;
  cellsPerRxnMillions: number;
  mboiUnitsPerRxn: number;
  antibodyUgPerRxn: number;
  overagePct: number;
}
export interface HiChipMixResult {
  sampleCount: number;
  totalCellsMillions: number;
  totalMboiUnits: number;
  totalAntibodyUg: number;
  verdict: string;
  tableData: TableData;
}
export function computeHiChipMix(input: HiChipMixInput): Result<HiChipMixResult> {
  const { sampleCount, cellsPerRxnMillions, mboiUnitsPerRxn, antibodyUgPerRxn, overagePct } = input;
  if (!Number.isInteger(sampleCount) || sampleCount < 1 || sampleCount > 96) return { ok: false, error: "sampleCount must be an integer 1-96." };
  if (!Number.isFinite(cellsPerRxnMillions) || cellsPerRxnMillions <= 0 || cellsPerRxnMillions > 500) return { ok: false, error: "cellsPerRxnMillions must be > 0 and <= 500." };
  if (!Number.isFinite(mboiUnitsPerRxn) || mboiUnitsPerRxn <= 0 || mboiUnitsPerRxn > 5000) return { ok: false, error: "mboiUnitsPerRxn must be > 0 and <= 5000." };
  if (!Number.isFinite(antibodyUgPerRxn) || antibodyUgPerRxn <= 0 || antibodyUgPerRxn > 500) return { ok: false, error: "antibodyUgPerRxn must be > 0 and <= 500." };
  if (!Number.isFinite(overagePct) || overagePct < 0 || overagePct > 50) return { ok: false, error: "overagePct must be 0-50." };
  const factor = sampleCount * (1 + overagePct / 100);
  const totalCellsMillions = sampleCount * cellsPerRxnMillions;
  const totalMboiUnits = mboiUnitsPerRxn * factor;
  const totalAntibodyUg = antibodyUgPerRxn * factor;
  const verdict = cellsPerRxnMillions >= 1 && mboiUnitsPerRxn >= 200
    ? "PASS (>=1M cells & >=200 U MboI/DpnII for efficient in-situ digestion)"
    : "WARN (verify MboI/DpnII >=200 U and antibody titration for cell input)";
  return finiteOk({
    ok: true, sampleCount, totalCellsMillions, totalMboiUnits, totalAntibodyUg, verdict,
    tableData: {
      columns: ["HiChIP Ligation/ChIP Parameter", "Value", "Notes"],
      rows: [
        ["Samples", String(sampleCount), `Total ${totalCellsMillions.toFixed(1)}M cells`],
        ["Total MboI/DpnII (U)", totalMboiUnits.toFixed(0), `${mboiUnitsPerRxn.toFixed(0)} U/rxn + ${overagePct.toFixed(1)}% overage`],
        ["Total ChIP antibody (ug)", totalAntibodyUg.toFixed(1), verdict],
      ],
    },
  });
}

export interface HiChipEnrichQcInput {
  validPairsTotal: number;
  cisLongPairsGt20kb: number;
  anchorFripPct: number;
  minCisLongPct: number;
}
export interface HiChipEnrichQcResult {
  cisLongPct: number;
  anchorFripPct: number;
  verdict: string;
  tableData: TableData;
}
export function computeHiChipEnrichQc(input: HiChipEnrichQcInput): Result<HiChipEnrichQcResult> {
  const { validPairsTotal, cisLongPairsGt20kb, anchorFripPct, minCisLongPct } = input;
  if (!Number.isInteger(validPairsTotal) || validPairsTotal <= 0) return { ok: false, error: "validPairsTotal must be an integer > 0." };
  if (!Number.isInteger(cisLongPairsGt20kb) || cisLongPairsGt20kb < 0 || cisLongPairsGt20kb > validPairsTotal) {
    return { ok: false, error: "cisLongPairsGt20kb must be an integer in [0, validPairsTotal]." };
  }
  if (!Number.isFinite(anchorFripPct) || anchorFripPct < 0 || anchorFripPct > 100) return { ok: false, error: "anchorFripPct must be 0-100." };
  if (!Number.isFinite(minCisLongPct) || minCisLongPct < 0 || minCisLongPct > 100) return { ok: false, error: "minCisLongPct must be 0-100." };
  const cisLongPct = (cisLongPairsGt20kb / validPairsTotal) * 100;
  const verdict = cisLongPct >= minCisLongPct && anchorFripPct >= 15
    ? "PASS (strong long-range cis loops & ChIP anchor enrichment >=15%)"
    : "FAIL (low long-range cis yield or weak ChIP anchor enrichment)";
  return finiteOk({
    ok: true, cisLongPct, anchorFripPct, verdict,
    tableData: {
      columns: ["HiChIP Loop Enrichment Metric", "Value", "Notes"],
      rows: [
        ["Long-range cis (>20 kb) (%)", cisLongPct.toFixed(2), `Threshold >= ${minCisLongPct.toFixed(1)}%`],
        ["ChIP anchor FRiP (%)", anchorFripPct.toFixed(2), verdict],
      ],
    },
  });
}

export interface HiChipArtifactQcInput {
  validPairs: number;
  danglingEndPairs: number;
  selfCirclePairs: number;
  pcrDupPct: number;
}
export interface HiChipArtifactQcResult {
  validPairPct: number;
  danglingEndPct: number;
  selfCirclePct: number;
  verdict: string;
  tableData: TableData;
}
export function computeHiChipArtifactQc(input: HiChipArtifactQcInput): Result<HiChipArtifactQcResult> {
  const { validPairs, danglingEndPairs, selfCirclePairs, pcrDupPct } = input;
  if (![validPairs, danglingEndPairs, selfCirclePairs].every((v) => Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Pair counts must be integers >= 0." };
  }
  if (!Number.isFinite(pcrDupPct) || pcrDupPct < 0 || pcrDupPct > 100) return { ok: false, error: "pcrDupPct must be 0-100." };
  const scale = Math.max(validPairs, danglingEndPairs, selfCirclePairs, 1);
  const sum = validPairs / scale + danglingEndPairs / scale + selfCirclePairs / scale;
  if (sum <= 0) return { ok: false, error: "Total mapped pairs must be > 0." };
  const validPairPct = ((validPairs / scale) / sum) * 100;
  const danglingEndPct = ((danglingEndPairs / scale) / sum) * 100;
  const selfCirclePct = ((selfCirclePairs / scale) / sum) * 100;
  const verdict = validPairPct >= 50 && danglingEndPct <= 25 && pcrDupPct <= 35
    ? "PASS (high valid-pair yield & low dangling-end/PCR artifacts)"
    : "WARN (elevated dangling ends, self-circles, or PCR duplication)";
  return finiteOk({
    ok: true, validPairPct, danglingEndPct, selfCirclePct, verdict,
    tableData: {
      columns: ["HiChIP Artifact QC Metric", "Value", "Notes"],
      rows: [
        ["Valid interaction pairs (%)", validPairPct.toFixed(2), "Target >= 50%"],
        ["Dangling-end / Self-circle (%)", `${danglingEndPct.toFixed(2)}% / ${selfCirclePct.toFixed(2)}%`, "Indicates ligation / biotin fill-in efficiency"],
        ["PCR duplication (%)", pcrDupPct.toFixed(1), verdict],
      ],
    },
  });
}
