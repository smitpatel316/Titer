// Capture-C Targeted Oligo Hybridization 3C Assay QC & Planner (Roadmap D4-450).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t) return null;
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
  reportersPerViewpoint: number | null;
  verdict: string;
  tableData: TableData;
}
export function computeCaptureCOnTarget(input: CaptureCOnTargetInput): Result<CaptureCOnTargetResult> {
  const { mappedPairsTotal, onTargetCapturePairs, cisReporterPairs, transReporterPairs, viewpointCount } = input;
  if (![mappedPairsTotal, onTargetCapturePairs, cisReporterPairs, transReporterPairs].every((v) => Number.isFinite(v) && v >= 0)) {
    return { ok: false, error: "Read pair counts must be finite and >= 0." };
  }
  if (mappedPairsTotal <= 0) return { ok: false, error: "mappedPairsTotal must be > 0." };
  if (onTargetCapturePairs > mappedPairsTotal) return { ok: false, error: "onTargetCapturePairs cannot exceed mappedPairsTotal." };
  // Sweep210: align the viewpoint cap with the oligo-mix planner (2000).
  if (!Number.isFinite(viewpointCount) || !Number.isInteger(viewpointCount) || viewpointCount < 1 || viewpointCount > 2000) {
    return { ok: false, error: "viewpointCount must be an integer 1-2000." };
  }
  if (cisReporterPairs + transReporterPairs <= 0) return { ok: false, error: "cisReporterPairs + transReporterPairs must be > 0." };
  // Note: no cis+trans <= onTarget invariant is imposed; reporter pairs
  // are not established as a subset of on-target capture pairs in these
  // fields, and such a guard would make large-count cases unreachable.
  const onTargetPct = (onTargetCapturePairs / mappedPairsTotal) * 100;
  // Scaled cis fraction: raw cis+trans overflowed at 9.5e307 each.
  const repScale = Math.max(cisReporterPairs, transReporterPairs);
  const cisFractionPct = ((cisReporterPairs / repScale) / (cisReporterPairs / repScale + transReporterPairs / repScale)) * 100;
  const reportersRaw = cisReporterPairs / viewpointCount + transReporterPairs / viewpointCount;
  const reportersPerViewpoint = Number.isFinite(reportersRaw) ? reportersRaw : null;
  const verdict = onTargetPct >= 15 && cisFractionPct >= 70 && (reportersPerViewpoint === null || reportersPerViewpoint >= 5000)
    ? "PASS (high on-target capture & cis-reporter depth per viewpoint)"
    : "WARN (consider double-capture round or deeper sequencing per viewpoint)";
  return finiteOk({
    ok: true, onTargetPct, cisFractionPct, reportersPerViewpoint, verdict,
    tableData: {
      columns: ["Capture-C On-Target QC", "Value", "Notes"],
      rows: [
        ["On-target capture efficiency (%)", onTargetPct.toFixed(2), "Double-capture typically yields 30-70%"],
        ["Cis reporter fraction (%)", cisFractionPct.toFixed(2), "Target >= 70% cis reporters"],
        ["Unique reporters / viewpoint", reportersPerViewpoint === null ? "undefined (overflow)" : reportersPerViewpoint.toFixed(0), verdict],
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
  // Sweep210: foldEnrichment = 0 is a real (failed-capture) observation;
  // it computes and yields WARN rather than an input error.
  if (!Number.isFinite(foldEnrichment) || foldEnrichment < 0 || foldEnrichment > 1000000) return { ok: false, error: "foldEnrichment must be >= 0 and <= 1000000." };
  if (!Number.isFinite(minFoldEnrichment) || minFoldEnrichment <= 0 || minFoldEnrichment > 1000000) return { ok: false, error: "minFoldEnrichment must be > 0 and <= 1000000." };
  const verdict = foldEnrichment >= minFoldEnrichment && pcrDupPct <= 60 && uninformativePct <= 30
    ? "PASS (strong target fold-enrichment & acceptable PCR complexity)"
    : "WARN (low capture enrichment or excessive PCR duplication / undigested reads)";
  return finiteOk({
    ok: true, pcrDupPct, uninformativePct, foldEnrichment, verdict,
    tableData: {
      columns: ["Capture-C Enrichment & Dup QC", "Value", "Notes"],
      rows: [
        ["Target fold-enrichment", `${foldEnrichment.toFixed(2)}x`, `Threshold >= ${minFoldEnrichment.toFixed(2)}x`],
        ["PCR duplication (%)", pcrDupPct.toFixed(1), "Double-capture target <= 60%"],
        ["Uninformative / self-ligation (%)", uninformativePct.toFixed(1), verdict],
      ],
    },
  });
}
