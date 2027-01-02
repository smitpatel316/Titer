// Capture-C Targeted Oligo Hybridization 3C Assay QC & Planner (Roadmap D4-450).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210 display: a 0.4x fold must not render as 0x.
const fmtFold = (v: number): string => (v !== 0 && v < 0.005 ? v.toExponential(3) : v < 10 ? v.toFixed(2) : v.toFixed(1));


export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export interface CaptureCOligoMixInput {
  viewpointCount: number;
  probesPerViewpoint: number;
  libraryCount: number;
  libUgPerHyb: number;
  overagePct: number;
}
export interface CaptureCOligoMixResult {
  viewpointCount: number;
  totalProbes: number;
  totalLibraryUg: number;
  probePoolFmolPerHyb: number;
  verdict: string;
  tableData: TableData;
}
export function computeCaptureCOligoMix(input: CaptureCOligoMixInput): Result<CaptureCOligoMixResult> {
  const { viewpointCount, probesPerViewpoint, libraryCount, libUgPerHyb, overagePct } = input;
  if (!Number.isFinite(viewpointCount) || !Number.isInteger(viewpointCount) || viewpointCount < 1 || viewpointCount > 2000) {
    return { ok: false, error: "viewpointCount must be an integer 1-2000." };
  }
  if (!Number.isFinite(probesPerViewpoint) || !Number.isInteger(probesPerViewpoint) || probesPerViewpoint < 1 || probesPerViewpoint > 20) {
    return { ok: false, error: "probesPerViewpoint must be an integer 1-20." };
  }
  if (!Number.isFinite(libraryCount) || !Number.isInteger(libraryCount) || libraryCount < 1 || libraryCount > 96) {
    return { ok: false, error: "libraryCount must be an integer 1-96." };
  }
  if (!Number.isFinite(libUgPerHyb) || libUgPerHyb <= 0 || libUgPerHyb > 20) {
    return { ok: false, error: "libUgPerHyb must be > 0 and <= 20." };
  }
  if (!Number.isFinite(overagePct) || overagePct < 0 || overagePct > 50) {
    return { ok: false, error: "overagePct must be 0-50." };
  }
  const totalProbes = viewpointCount * probesPerViewpoint;
  const totalLibraryUg = libraryCount * libUgPerHyb * (1 + overagePct / 100);
  // Standard NG Capture-C: ~2.9 fmol per biotinylated 120-mer probe per hybridization
  const probePoolFmolPerHyb = totalProbes * 2.9;
  const verdict = probesPerViewpoint >= 2 && libUgPerHyb >= 1.5
    ? "PASS (dual-end viewpoint probes & sufficient 3C library mass)"
    : "WARN (use >= 2 probes per DpnII fragment & >= 1.5 ug 3C library per hyb)";
  return finiteOk({
    ok: true, viewpointCount, totalProbes, totalLibraryUg, probePoolFmolPerHyb, verdict,
    tableData: {
      columns: ["Capture-C Oligo Hyb Mix", "Value", "Notes"],
      rows: [
        ["Viewpoints / Total probes", `${String(viewpointCount)} / ${String(totalProbes)}`, `${String(probesPerViewpoint)} probes per viewpoint`],
        ["Biotinylated probe pool / hyb (fmol)", probePoolFmolPerHyb.toFixed(1), "2.9 fmol/oligo standard NG Capture-C stoichiometry"],
        ["Total 3C library mass (ug)", totalLibraryUg.toFixed(2), `${String(libraryCount)} libs + ${overagePct.toFixed(1)}% overage (${verdict})`],
      ],
    },
  });
}

export interface CaptureCOnTargetInput {
  mappedPairsTotal: number;
  onTargetCapturePairs: number;
  cisReporterPairs: number;
  transReporterPairs: number;
  viewpointCount: number;
}
export interface CaptureCOnTargetResult {
  onTargetPct: number;
  cisFractionPct: number;
  reportersPerViewpoint: number;
  verdict: string;
  tableData: TableData;
}
export function computeCaptureCOnTarget(input: CaptureCOnTargetInput): Result<CaptureCOnTargetResult> {
  const { mappedPairsTotal, onTargetCapturePairs, cisReporterPairs, transReporterPairs, viewpointCount } = input;
  if (![mappedPairsTotal, onTargetCapturePairs, cisReporterPairs, transReporterPairs].every((v) => Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Read pair counts must be integers >= 0." };
  }
  if (mappedPairsTotal <= 0) return { ok: false, error: "mappedPairsTotal must be > 0." };
  if (onTargetCapturePairs > mappedPairsTotal) return { ok: false, error: "onTargetCapturePairs cannot exceed mappedPairsTotal." };
  if (!Number.isFinite(viewpointCount) || !Number.isInteger(viewpointCount) || viewpointCount < 1) {
    return { ok: false, error: "viewpointCount must be a positive integer." };
  }
  const repTotal = cisReporterPairs + transReporterPairs;
  if (repTotal <= 0) return { ok: false, error: "cisReporterPairs + transReporterPairs must be > 0." };
  const onTargetPct = (onTargetCapturePairs / mappedPairsTotal) * 100;
  const cisFractionPct = (cisReporterPairs / repTotal) * 100;
  const reportersPerViewpoint = repTotal / viewpointCount;
  const verdict = onTargetPct >= 15 && cisFractionPct >= 70 && reportersPerViewpoint >= 5000
    ? "PASS (high on-target capture & cis-reporter depth per viewpoint)"
    : "WARN (consider double-capture round or deeper sequencing per viewpoint)";
  return finiteOk({
    ok: true, onTargetPct, cisFractionPct, reportersPerViewpoint, verdict,
    tableData: {
      columns: ["Capture-C On-Target QC", "Value", "Notes"],
      rows: [
        ["On-target capture efficiency (%)", onTargetPct.toFixed(2), "Double-capture typically yields 30-70%"],
        ["Cis reporter fraction (%)", cisFractionPct.toFixed(2), "Target >= 70% cis reporters"],
        ["Unique reporters / viewpoint", reportersPerViewpoint.toFixed(0), verdict],
      ],
    },
  });
}

export interface CaptureCDupQcInput {
  pcrDupPct: number;
  uninformativePct: number;
  foldEnrichment: number;
  minFoldEnrichment: number;
}
export interface CaptureCDupQcResult {
  pcrDupPct: number;
  uninformativePct: number;
  foldEnrichment: number;
  verdict: string;
  tableData: TableData;
}
export function computeCaptureCDupQc(input: CaptureCDupQcInput): Result<CaptureCDupQcResult> {
  const { pcrDupPct, uninformativePct, foldEnrichment, minFoldEnrichment } = input;
  if (!Number.isFinite(pcrDupPct) || pcrDupPct < 0 || pcrDupPct > 100) return { ok: false, error: "pcrDupPct must be 0-100." };
  if (!Number.isFinite(uninformativePct) || uninformativePct < 0 || uninformativePct > 100) return { ok: false, error: "uninformativePct must be 0-100." };
  if (!Number.isFinite(foldEnrichment) || foldEnrichment <= 0 || foldEnrichment > 1000000) return { ok: false, error: "foldEnrichment must be > 0 and <= 1000000." };
  if (!Number.isFinite(minFoldEnrichment) || minFoldEnrichment <= 0 || minFoldEnrichment > 1000000) return { ok: false, error: "minFoldEnrichment must be > 0 and <= 1000000." };
  const verdict = foldEnrichment >= minFoldEnrichment && pcrDupPct <= 60 && uninformativePct <= 30
    ? "PASS (strong target fold-enrichment & acceptable PCR complexity)"
    : "WARN (low capture enrichment or excessive PCR duplication / undigested reads)";
  return finiteOk({
    ok: true, pcrDupPct, uninformativePct, foldEnrichment, verdict,
    tableData: {
      columns: ["Capture-C Enrichment & Dup QC", "Value", "Notes"],
      rows: [
        ["Target fold-enrichment", `${fmtFold(foldEnrichment)}x`, `Threshold >= ${fmtFold(minFoldEnrichment)}x`],
        ["PCR duplication (%)", pcrDupPct.toFixed(1), "Double-capture target <= 60%"],
        ["Uninformative / self-ligation (%)", uninformativePct.toFixed(1), verdict],
      ],
    },
  });
}
