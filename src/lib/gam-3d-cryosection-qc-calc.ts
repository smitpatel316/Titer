// Genome Architecture Mapping (GAM) Cryosection NP Planner & SLICE/Co-Segregation QC (Roadmap D4-454).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export interface GamNpPlanInput {
  npCount: number;
  sliceThicknessNm: number;
  nuclearDiameterUm: number;
  readsPerNpThousands: number;
}
export interface GamNpPlanResult {
  npCount: number;
  sliceVolumeFracPct: number;
  sliceFractionClamped: boolean;
  totalReadsMillions: number;
  verdict: string;
  tableData: TableData;
}
export function computeGamNpPlan(input: GamNpPlanInput): Result<GamNpPlanResult> {
  const { npCount, sliceThicknessNm, nuclearDiameterUm, readsPerNpThousands } = input;
  if (!Number.isFinite(npCount) || !Number.isInteger(npCount) || npCount < 50 || npCount > 10000) {
    return { ok: false, error: "npCount must be an integer 50-10000." };
  }
  if (!Number.isFinite(sliceThicknessNm) || sliceThicknessNm < 50 || sliceThicknessNm > 1000) {
    return { ok: false, error: "sliceThicknessNm must be 50-1000 nm." };
  }
  if (!Number.isFinite(nuclearDiameterUm) || nuclearDiameterUm <= 1 || nuclearDiameterUm > 30) {
    return { ok: false, error: "nuclearDiameterUm must be > 1 and <= 30 um." };
  }
  if (!Number.isFinite(readsPerNpThousands) || readsPerNpThousands <= 0 || readsPerNpThousands > 10000) {
    return { ok: false, error: "readsPerNpThousands must be > 0 and <= 10000." };
  }
  // Mean slice thickness h / sphere diameter D ~ approximate fraction of nuclear volume per random equatorial slice (Beagrie et al. 2017 Nature)
  const sliceUm = sliceThicknessNm / 1000;
  const sliceRawPct = (sliceUm / nuclearDiameterUm) * 100 * 1.5;
  // Sweep210: flag when the geometric estimate exceeds 100% and is
  // clamped, instead of silently presenting 100% as the estimate.
  const sliceFractionClamped = sliceRawPct > 100;
  const sliceVolumeFracPct = Math.min(100, sliceRawPct);
  const totalReadsMillions = (npCount * readsPerNpThousands) / 1000;
  const verdict = npCount >= 400 && sliceThicknessNm <= 250
    ? "PASS (standard GAM >= 400 NPs & <= 250 nm cryosections for 30-50 kb resolution)"
    : "NOTE (fewer than 400 NPs or thick cryosections reduce genomic contact resolution)";
  return finiteOk({
    ok: true, npCount, sliceVolumeFracPct, sliceFractionClamped, totalReadsMillions, verdict,
    tableData: {
      columns: ["GAM Cryosection Plan", "Value", "Notes"],
      rows: [
        ["Nuclear profiles (NPs)", String(npCount), "Standard single-NP GAM target >= 400 NPs (or 3NP multiplex)"],
        ["Cryosection thickness / nuclear diam", `${sliceThicknessNm.toFixed(0)} nm / ${nuclearDiameterUm.toFixed(1)} um`, sliceFractionClamped ? `Est. slice fraction clamped at 100% (raw estimate ${sliceRawPct.toFixed(1)}% exceeds the nucleus)` : `Est. equatorial slice fraction ~${sliceVolumeFracPct.toFixed(1)}%`],
        ["Total sequencing reads (M)", totalReadsMillions.toFixed(1), verdict],
      ],
    },
  });
}

export interface GamWindowQcInput {
  totalNps: number;
  passingNps: number;
  meanWindowDetectionPct: number;
  orphanWindowPct: number;
}
export interface GamWindowQcResult {
  npPassRatePct: number;
  meanWindowDetectionPct: number;
  orphanWindowPct: number;
  verdict: string;
  tableData: TableData;
}
export function computeGamWindowQc(input: GamWindowQcInput): Result<GamWindowQcResult> {
  const { totalNps, passingNps, meanWindowDetectionPct, orphanWindowPct } = input;
  if (!Number.isFinite(totalNps) || !Number.isInteger(totalNps) || totalNps < 1) return { ok: false, error: "totalNps must be a positive integer." };
  if (!Number.isFinite(passingNps) || !Number.isInteger(passingNps) || passingNps < 0 || passingNps > totalNps) {
    return { ok: false, error: "passingNps must be an integer 0..totalNps." };
  }
  if (!Number.isFinite(meanWindowDetectionPct) || meanWindowDetectionPct < 0 || meanWindowDetectionPct > 100) {
    return { ok: false, error: "meanWindowDetectionPct must be 0-100." };
  }
  if (!Number.isFinite(orphanWindowPct) || orphanWindowPct < 0 || orphanWindowPct > 100) {
    return { ok: false, error: "orphanWindowPct must be 0-100." };
  }
  const npPassRatePct = (passingNps / totalNps) * 100;
  const verdict = npPassRatePct >= 75 && meanWindowDetectionPct >= 5 && meanWindowDetectionPct <= 20 && orphanWindowPct <= 40
    ? "PASS (high single-NP recovery & expected window detection/orphan profile)"
    : "WARN (check WGA dropout, double-NP contamination >20% windows, or high orphan-window rate)";
  return finiteOk({
    ok: true, npPassRatePct, meanWindowDetectionPct, orphanWindowPct, verdict,
    tableData: {
      columns: ["GAM Nuclear Profile QC", "Value", "Notes"],
      rows: [
        ["Passing NPs (%)", `${npPassRatePct.toFixed(1)}% (${String(passingNps)}/${String(totalNps)})`, "Target >= 75% pass rate"],
        ["Mean genomic windows detected / NP (%)", meanWindowDetectionPct.toFixed(2), "Typical single-NP range ~5-15%"],
        ["Orphan window rate (%)", orphanWindowPct.toFixed(1), verdict],
      ],
    },
  });
}

export interface GamLdQcInput {
  coSegFreq: number;
  locusAFreq: number;
  locusBFreq: number;
}
export interface GamLdQcResult {
  rawD: number;
  dPrime: number;
  verdict: string;
  tableData: TableData;
}
export function computeGamLdQc(input: GamLdQcInput): Result<GamLdQcResult> {
  const { coSegFreq, locusAFreq, locusBFreq } = input;
  // Sweep210: coSegFreq = 0 is a valid observation (complete depletion,
  // D = -f_A*f_B); only the marginals must be strictly inside (0, 1).
  if (!Number.isFinite(coSegFreq) || coSegFreq < 0 || coSegFreq >= 1 ||
      ![locusAFreq, locusBFreq].every((v) => Number.isFinite(v) && v > 0 && v < 1)) {
    return { ok: false, error: "coSegFreq must be in [0, 1) and locusAFreq/locusBFreq strictly between 0 and 1." };
  }
  if (coSegFreq > Math.min(locusAFreq, locusBFreq) + 1e-12) {
    return { ok: false, error: "coSegFreq cannot exceed min(locusAFreq, locusBFreq)." };
  }
  // Frechet lower bound: f_AB >= f_A + f_B - 1. Without it, impossible
  // inputs (f_AB=0.1, f_A=f_B=0.9) were clamped to D'=-1 DEPLETED.
  if (coSegFreq < locusAFreq + locusBFreq - 1 - 1e-12) {
    return { ok: false, error: "Inconsistent frequencies: coSegFreq is below the Frechet lower bound locusAFreq + locusBFreq - 1." };
  }
  const rawD = coSegFreq - locusAFreq * locusBFreq;
  const dMax = rawD >= 0
    ? Math.min(locusAFreq * (1 - locusBFreq), (1 - locusAFreq) * locusBFreq)
    : Math.min(locusAFreq * locusBFreq, (1 - locusAFreq) * (1 - locusBFreq));
  if (dMax <= 0) return { ok: false, error: "Degenerate marginals; normalized D' undefined." };
  const dPrime = Math.max(-1, Math.min(1, rawD / dMax));
  const verdict = dPrime >= 0.3
    ? "ENRICHED CO-SEGREGATION (D' >= 0.30; candidate 3D proximity interaction)"
    : dPrime <= -0.3
      ? "DEPLETED / SEGREGATED (D' <= -0.30)"
      : "BACKGROUND CO-SEGREGATION (|D'| < 0.30)";
  return finiteOk({
    ok: true, rawD, dPrime, verdict,
    tableData: {
      columns: ["GAM Co-Segregation Linkage (D')", "Value", "Notes"],
      rows: [
        ["Raw co-segregation excess (D = f_AB - f_A*f_B)", rawD.toFixed(6), `f_AB=${coSegFreq.toFixed(4)}, f_A=${locusAFreq.toFixed(4)}, f_B=${locusBFreq.toFixed(4)}`],
        ["Normalized linkage (D')", dPrime.toFixed(6), verdict],
      ],
    },
  });
}
