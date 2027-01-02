// T7 Endonuclease I (T7E1) digestion mix planner, densitometry indel % calculator, and WT background QC (Roadmap D4-436).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export interface T7e1DigestMixInput {
  sampleCount: number;
  ampliconNgPerRxn: number;
  rxnVolUl: number;
  t7e1UnitsPerRxn: number;
  overagePct: number;
}
export interface T7e1DigestMixResult {
  sampleCount: number;
  totalRxnVolUl: number;
  totalT7e1Units: number;
  verdict: string;
  tableData: TableData;
}
export function computeT7e1DigestMix(input: T7e1DigestMixInput): Result<T7e1DigestMixResult> {
  const { sampleCount, ampliconNgPerRxn, rxnVolUl, t7e1UnitsPerRxn, overagePct } = input;
  if (!Number.isInteger(sampleCount) || sampleCount < 1 || sampleCount > 384) return { ok: false, error: "sampleCount must be an integer 1-384." };
  if (!Number.isFinite(ampliconNgPerRxn) || ampliconNgPerRxn <= 0) return { ok: false, error: "ampliconNgPerRxn must be > 0." };
  if (!Number.isFinite(rxnVolUl) || rxnVolUl <= 0) return { ok: false, error: "rxnVolUl must be > 0." };
  if (!Number.isFinite(t7e1UnitsPerRxn) || t7e1UnitsPerRxn <= 0) return { ok: false, error: "t7e1UnitsPerRxn must be > 0." };
  if (!Number.isFinite(overagePct) || overagePct < 0 || overagePct > 50) return { ok: false, error: "overagePct must be 0-50." };
  const factor = sampleCount * (1 + overagePct / 100);
  const totalRxnVolUl = rxnVolUl * factor;
  const totalT7e1Units = t7e1UnitsPerRxn * factor;
  const verdict = ampliconNgPerRxn >= 150 && ampliconNgPerRxn <= 400 && t7e1UnitsPerRxn <= 10
    ? "PASS (150-400 ng heteroduplex & <=10 U T7E1 avoids non-specific smearing)"
    : "WARN (optimal T7E1 uses 200 ng DNA with 5-10 U enzyme for 15 min at 37 C)";
  return finiteOk({
    ok: true, sampleCount, totalRxnVolUl, totalT7e1Units, verdict,
    tableData: {
      columns: ["T7E1 Digest Mix Parameter", "Value", "Notes"],
      rows: [
        ["Reactions", String(sampleCount), `Overage ${overagePct.toFixed(1)}%`],
        ["Amplicon input / rxn (ng)", ampliconNgPerRxn.toFixed(1), "After 95->25 C heteroduplex re-annealing"],
        ["Total T7E1 enzyme (U)", totalT7e1Units.toFixed(1), `${t7e1UnitsPerRxn.toFixed(1)} U/rxn`],
        ["Total master mix (uL)", totalRxnVolUl.toFixed(1), verdict],
      ],
    },
  });
}

export interface T7e1IndelCalcInput {
  uncutBandIntensity: number;
  cutBand1Intensity: number;
  cutBand2Intensity: number;
}
export interface T7e1IndelCalcResult {
  fractionCleaved: number;
  estimatedIndelPct: number;
  note: string;
  tableData: TableData;
}
export function computeT7e1IndelCalc(input: T7e1IndelCalcInput): Result<T7e1IndelCalcResult> {
  const { uncutBandIntensity, cutBand1Intensity, cutBand2Intensity } = input;
  if (![uncutBandIntensity, cutBand1Intensity, cutBand2Intensity].every((v) => Number.isFinite(v) && v >= 0)) {
    return { ok: false, error: "All band intensities must be finite and >= 0." };
  }
  const scale = Math.max(uncutBandIntensity, cutBand1Intensity, cutBand2Intensity, 1);
  const a = uncutBandIntensity / scale;
  const b = cutBand1Intensity / scale;
  const c = cutBand2Intensity / scale;
  const total = a + b + c;
  if (total <= 0) return { ok: false, error: "Total band intensity (a + b + c) must be > 0." };
  const fractionCleaved = (b + c) / total;
  const estimatedIndelPct = 100 * (1 - Math.sqrt(Math.max(0, 1 - fractionCleaved)));
  const note = fractionCleaved > 0.75
    ? "High cleavage (>75%): T7E1 underestimates homozygous identical indels; confirm by amplicon NGS."
    : "Guschin et al. (2010): %indel = 100 * (1 - sqrt(1 - f_cut)).";
  return finiteOk({
    ok: true, fractionCleaved, estimatedIndelPct, note,
    tableData: {
      columns: ["T7E1 Densitometry Metric", "Value", "Notes"],
      rows: [
        ["Fraction cleaved (f_cut)", fractionCleaved.toFixed(4), "(b + c) / (a + b + c)"],
        ["Estimated indel (%)", estimatedIndelPct.toFixed(2), note],
      ],
    },
  });
}

export interface T7e1WtQcInput {
  wtBackgroundCleavedPct: number;
  ampliconBp: number;
  cutPosBp: number;
}
export interface T7e1WtQcResult {
  fragment1Bp: number;
  fragment2Bp: number;
  fragmentSizeDiffBp: number;
  verdict: string;
  tableData: TableData;
}
export function computeT7e1WtQc(input: T7e1WtQcInput): Result<T7e1WtQcResult> {
  const { wtBackgroundCleavedPct, ampliconBp, cutPosBp } = input;
  if (!Number.isFinite(wtBackgroundCleavedPct) || wtBackgroundCleavedPct < 0 || wtBackgroundCleavedPct > 100) {
    return { ok: false, error: "wtBackgroundCleavedPct must be 0-100." };
  }
  if (!Number.isInteger(ampliconBp) || ampliconBp < 100 || ampliconBp > 5000) return { ok: false, error: "ampliconBp must be an integer 100-5000 bp." };
  if (!Number.isInteger(cutPosBp) || cutPosBp <= 20 || cutPosBp >= ampliconBp - 20) {
    return { ok: false, error: "cutPosBp must be an integer strictly inside (20, ampliconBp - 20) so fragments sum to ampliconBp." };
  }
  const fragment1Bp = cutPosBp;
  const fragment2Bp = ampliconBp - cutPosBp;
  const fragmentSizeDiffBp = Math.abs(fragment1Bp - fragment2Bp);
  const verdict = wtBackgroundCleavedPct <= 5 && fragmentSizeDiffBp >= 80
    ? "PASS (low WT background <=5% & well-resolved asymmetric fragments)"
    : wtBackgroundCleavedPct > 5
      ? "FAIL (WT cleavage >5% suggests heterozygous SNP inside amplicon)"
      : "WARN (symmetric fragments <80 bp apart may co-migrate on agarose gel)";
  return finiteOk({
    ok: true, fragment1Bp, fragment2Bp, fragmentSizeDiffBp, verdict,
    tableData: {
      columns: ["T7E1 Assay Design & WT QC", "Value", "Notes"],
      rows: [
        ["Expected cleavage bands (bp)", `${String(fragment1Bp)} bp + ${String(fragment2Bp)} bp`, `Size separation: ${String(fragmentSizeDiffBp)} bp`],
        ["Untreated WT cleavage (%)", wtBackgroundCleavedPct.toFixed(2), verdict],
      ],
    },
  });
}
