// Micro-C dual-crosslinking/MNase mix planner, cis-long/trans contact QC, and dinucleosome ligation QC (Roadmap D4-442).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export interface MicroCMixInput {
  sampleCount: number;
  cellsPerSampleMillions: number;
  dsgFinalMm: number;
  rxnVolMl: number;
  overagePct: number;
}
export interface MicroCMixResult {
  sampleCount: number;
  totalCellsMillions: number;
  dsgStock300MmUlTotal: number;
  totalRxnVolMl: number;
  verdict: string;
  tableData: TableData;
}
export function computeMicroCMix(input: MicroCMixInput): Result<MicroCMixResult> {
  const { sampleCount, cellsPerSampleMillions, dsgFinalMm, rxnVolMl, overagePct } = input;
  if (!Number.isInteger(sampleCount) || sampleCount < 1 || sampleCount > 96) return { ok: false, error: "sampleCount must be an integer 1-96." };
  if (!Number.isFinite(cellsPerSampleMillions) || cellsPerSampleMillions <= 0 || cellsPerSampleMillions > 500) return { ok: false, error: "cellsPerSampleMillions must be > 0 and <= 500." };
  if (!Number.isFinite(dsgFinalMm) || dsgFinalMm <= 0 || dsgFinalMm > 30) return { ok: false, error: "dsgFinalMm must be in (0, 30] mM." };
  if (!Number.isFinite(rxnVolMl) || rxnVolMl <= 0 || rxnVolMl > 1000) return { ok: false, error: "rxnVolMl must be > 0 and <= 1000." };
  if (!Number.isFinite(overagePct) || overagePct < 0 || overagePct > 50) return { ok: false, error: "overagePct must be 0-50." };
  const factor = sampleCount * (1 + overagePct / 100);
  const totalCellsMillions = sampleCount * cellsPerSampleMillions;
  const totalRxnVolMl = rxnVolMl * factor;
  // 300 mM DSG stock in DMSO: V_stock(uL) = (dsgFinalMm / 300) * totalRxnVolMl * 1000
  const dsgStock300MmUlTotal = (dsgFinalMm / 300) * totalRxnVolMl * 1000;
  const verdict = dsgFinalMm >= 2 && dsgFinalMm <= 5
    ? "PASS (standard 3 mM DSG + 1% FA dual-crosslinking preserves nucleosome contacts)"
    : "WARN (standard Micro-C uses 3 mM DSG dual-crosslinking after 1% formaldehyde)";
  return finiteOk({
    ok: true, sampleCount, totalCellsMillions, dsgStock300MmUlTotal, totalRxnVolMl, verdict,
    tableData: {
      columns: ["Micro-C Crosslinking Parameter", "Value", "Notes"],
      rows: [
        ["Samples", String(sampleCount), `Total ${totalCellsMillions.toFixed(1)}M cells`],
        ["300 mM DSG stock needed (uL)", dsgStock300MmUlTotal.toFixed(1), `Target ${dsgFinalMm.toFixed(1)} mM in ${totalRxnVolMl.toFixed(2)} mL`],
        ["Status", verdict, "Titrate MNase to ~80% mononucleosomes before proximity ligation"],
      ],
    },
  });
}

export interface MicroCContactQcInput {
  cisLongReads: number;
  cisShortReads: number;
  transReads: number;
  minCisLongPct: number;
}
export interface MicroCContactQcResult {
  cisLongPct: number;
  cisTotalPct: number;
  cisToTransRatio: number;
  verdict: string;
  tableData: TableData;
}
export function computeMicroCContactQc(input: MicroCContactQcInput): Result<MicroCContactQcResult> {
  const { cisLongReads, cisShortReads, transReads, minCisLongPct } = input;
  if (![cisLongReads, cisShortReads, transReads].every((v) => Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Contact read counts must be integers >= 0." };
  }
  if (transReads <= 0) return { ok: false, error: "transReads must be > 0 to compute cis:trans ratio." };
  if (!Number.isFinite(minCisLongPct) || minCisLongPct < 0 || minCisLongPct > 100) return { ok: false, error: "minCisLongPct must be 0-100." };
  const scale = Math.max(cisLongReads, cisShortReads, transReads, 1);
  // Sweep210: add the scaled cis parts, never the raw counts
  // (cisLong + cisShort overflowed at 1e308 each).
  const cisLongS = cisLongReads / scale;
  const cisTotalS = cisLongS + cisShortReads / scale;
  const transS = transReads / scale;
  const sum = cisTotalS + transS;
  const cisLongPct = (cisLongS / sum) * 100;
  const cisTotalPct = (cisTotalS / sum) * 100;
  const cisToTransRatio = cisTotalS / transS;
  const verdict = cisLongPct >= minCisLongPct && cisToTransRatio >= 3
    ? "PASS (high long-range cis contacts & strong cis:trans ratio >= 3x)"
    : "FAIL (excessive trans background or insufficient long-range cis pairs)";
  return finiteOk({
    ok: true, cisLongPct, cisTotalPct, cisToTransRatio, verdict,
    tableData: {
      columns: ["Micro-C Contact QC Metric", "Value", "Notes"],
      rows: [
        ["Cis-long (>20 kb) (%)", cisLongPct.toFixed(2), `Threshold >= ${minCisLongPct.toFixed(1)}%`],
        ["Total cis (%)", cisTotalPct.toFixed(2), "Cis-long + cis-short"],
        ["Cis : Trans ratio", `${cisToTransRatio.toFixed(2)}x`, verdict],
      ],
    },
  });
}

export interface MicroCDinucQcInput {
  dinucleosomeBandPct: number;
  pcrDuplicatePct: number;
  maxDupPct: number;
}
export interface MicroCDinucQcResult {
  dinucleosomeBandPct: number;
  pcrDuplicatePct: number;
  verdict: string;
  tableData: TableData;
}
export function computeMicroCDinucQc(input: MicroCDinucQcInput): Result<MicroCDinucQcResult> {
  const { dinucleosomeBandPct, pcrDuplicatePct, maxDupPct } = input;
  if (!Number.isFinite(dinucleosomeBandPct) || dinucleosomeBandPct < 0 || dinucleosomeBandPct > 100) {
    return { ok: false, error: "dinucleosomeBandPct must be 0-100." };
  }
  if (!Number.isFinite(pcrDuplicatePct) || pcrDuplicatePct < 0 || pcrDuplicatePct > 100) {
    return { ok: false, error: "pcrDuplicatePct must be 0-100." };
  }
  if (!Number.isFinite(maxDupPct) || maxDupPct < 0 || maxDupPct > 100) {
    return { ok: false, error: "maxDupPct must be 0-100." };
  }
  const verdict = dinucleosomeBandPct >= 20 && pcrDuplicatePct <= maxDupPct
    ? "PASS (strong ~300 bp dinucleosome ligation & acceptable PCR duplication)"
    : dinucleosomeBandPct < 20
      ? "FAIL (weak dinucleosome ligation <20% — check T4 ligase / biotin end-repair)"
      : "FAIL (PCR duplication exceeds threshold — library complexity saturated)";
  return finiteOk({
    ok: true, dinucleosomeBandPct, pcrDuplicatePct, verdict,
    tableData: {
      columns: ["Micro-C Dinucleosome/Library QC", "Value", "Notes"],
      rows: [
        ["Dinucleosome (~300 bp) share (%)", dinucleosomeBandPct.toFixed(1), "Target >= 20% after proximity ligation"],
        ["PCR duplication (%)", pcrDuplicatePct.toFixed(1), verdict],
      ],
    },
  });
}
