// PLAC-Seq Proximity Ligation-Assisted ChIP-Seq QC & Reaction Planner (Roadmap D4-448).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export interface PlacMixInput {
  sampleCount: number;
  cellsPerRxnMillions: number;
  mboiUnitsPerRxn: number;
  antibodyUgPerRxn: number;
  overagePct: number;
}
export interface PlacMixResult {
  sampleCount: number;
  totalCellsMillions: number;
  totalMboiUnits: number;
  totalAntibodyUg: number;
  verdict: string;
  tableData: TableData;
}
export function computePlacMix(input: PlacMixInput): Result<PlacMixResult> {
  const { sampleCount, cellsPerRxnMillions, mboiUnitsPerRxn, antibodyUgPerRxn, overagePct } = input;
  if (!Number.isFinite(sampleCount) || !Number.isInteger(sampleCount) || sampleCount < 1 || sampleCount > 96) {
    return { ok: false, error: "sampleCount must be an integer 1-96." };
  }
  if (!Number.isFinite(cellsPerRxnMillions) || cellsPerRxnMillions <= 0 || cellsPerRxnMillions > 200) {
    return { ok: false, error: "cellsPerRxnMillions must be > 0 and <= 200." };
  }
  if (!Number.isFinite(mboiUnitsPerRxn) || mboiUnitsPerRxn <= 0 || mboiUnitsPerRxn > 5000) {
    return { ok: false, error: "mboiUnitsPerRxn must be > 0 and <= 5000." };
  }
  if (!Number.isFinite(antibodyUgPerRxn) || antibodyUgPerRxn <= 0 || antibodyUgPerRxn > 200) {
    return { ok: false, error: "antibodyUgPerRxn must be > 0 and <= 200." };
  }
  if (!Number.isFinite(overagePct) || overagePct < 0 || overagePct > 50) {
    return { ok: false, error: "overagePct must be 0-50." };
  }
  const mult = sampleCount * (1 + overagePct / 100);
  const totalCellsMillions = sampleCount * cellsPerRxnMillions;
  const totalMboiUnits = mult * mboiUnitsPerRxn;
  const totalAntibodyUg = mult * antibodyUgPerRxn;
  const verdict = cellsPerRxnMillions >= 0.5 && cellsPerRxnMillions <= 5
    ? "PASS (standard PLAC-Seq low-input nuclei range 0.5-5M)"
    : "NOTE (verify sonication & antibody scaling for non-standard cell count)";
  return finiteOk({
    ok: true, sampleCount, totalCellsMillions, totalMboiUnits, totalAntibodyUg, verdict,
    tableData: {
      columns: ["PLAC-Seq Mix Parameter", "Value", "Notes"],
      rows: [
        ["Reactions (n) / Overage (%)", `${String(sampleCount)} / ${overagePct.toFixed(1)}%`, "In-situ proximity ligation prior to chromatin shearing & ChIP"],
        ["Total input cells (millions)", totalCellsMillions.toFixed(2), "Typical PLAC-Seq uses 0.5-5M cells per reaction"],
        ["Total MboI/DpnII (U)", totalMboiUnits.toFixed(0), "Includes reagent overage"],
        ["Total ChIP antibody (ug)", totalAntibodyUg.toFixed(1), verdict],
      ],
    },
  });
}

export interface PlacCisQcInput {
  validPairsTotal: number;
  cisLongGt10kb: number;
  transPairs: number;
  anchorFripPct: number;
}
export interface PlacCisQcResult {
  cisLongPct: number;
  transPct: number;
  cisLongToTransRatio: number;
  anchorFripPct: number;
  verdict: string;
  tableData: TableData;
}
export function computePlacCisQc(input: PlacCisQcInput): Result<PlacCisQcResult> {
  const { validPairsTotal, cisLongGt10kb, transPairs, anchorFripPct } = input;
  if (![validPairsTotal, cisLongGt10kb, transPairs].every((v) => Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Pair counts must be integers >= 0." };
  }
  if (validPairsTotal <= 0) return { ok: false, error: "validPairsTotal must be > 0." };
  // Sweep210: scaled-ratio comparison (raw sums overflowed to Infinity
  // on both sides and impossible totals passed); 1e-12 tolerance.
  if (cisLongGt10kb / validPairsTotal + transPairs / validPairsTotal > 1 + 1e-12) {
    return { ok: false, error: "cisLongGt10kb + transPairs cannot exceed validPairsTotal." };
  }
  if (transPairs <= 0) return { ok: false, error: "transPairs must be > 0 to compute cis-long/trans ratio." };
  if (!Number.isFinite(anchorFripPct) || anchorFripPct < 0 || anchorFripPct > 100) {
    return { ok: false, error: "anchorFripPct must be 0-100." };
  }
  const cisLongPct = (cisLongGt10kb / validPairsTotal) * 100;
  const transPct = (transPairs / validPairsTotal) * 100;
  const cisLongToTransRatio = cisLongGt10kb / transPairs;
  const verdict = cisLongPct >= 30 && cisLongToTransRatio >= 2 && anchorFripPct >= 15
    ? "PASS (high cis-long contact specificity & ChIP anchor enrichment)"
    : "WARN (check proximity ligation noise, trans fraction, or ChIP FRiP)";
  return finiteOk({
    ok: true, cisLongPct, transPct, cisLongToTransRatio, anchorFripPct, verdict,
    tableData: {
      columns: ["PLAC-Seq Cis/Anchor QC", "Value", "Notes"],
      rows: [
        ["Cis-long (>10 kb) pairs (%)", cisLongPct.toFixed(2), "Target >= 30%"],
        ["Trans pairs (%)", transPct.toFixed(2), "Lower trans % reflects intact nuclei during ligation"],
        ["Cis-long / Trans ratio", cisLongToTransRatio.toFixed(2), "Target >= 2.0x"],
        ["ChIP anchor FRiP (%)", anchorFripPct.toFixed(1), verdict],
      ],
    },
  });
}

export interface PlacDupQcInput {
  pcrDupPct: number;
  danglingEndPct: number;
  usableReadsMillions: number;
  minUsableMillions: number;
}
export interface PlacDupQcResult {
  pcrDupPct: number;
  danglingEndPct: number;
  usableReadsMillions: number;
  depthPass: boolean;
  verdict: string;
  tableData: TableData;
}
export function computePlacDupQc(input: PlacDupQcInput): Result<PlacDupQcResult> {
  const { pcrDupPct, danglingEndPct, usableReadsMillions, minUsableMillions } = input;
  if (!Number.isFinite(pcrDupPct) || pcrDupPct < 0 || pcrDupPct > 100) return { ok: false, error: "pcrDupPct must be 0-100." };
  if (!Number.isFinite(danglingEndPct) || danglingEndPct < 0 || danglingEndPct > 100) return { ok: false, error: "danglingEndPct must be 0-100." };
  if (!Number.isFinite(usableReadsMillions) || usableReadsMillions < 0 || usableReadsMillions > 100000) return { ok: false, error: "usableReadsMillions must be 0-100000." };
  if (!Number.isFinite(minUsableMillions) || minUsableMillions <= 0 || minUsableMillions > 100000) return { ok: false, error: "minUsableMillions must be > 0 and <= 100000." };
  const depthPass = usableReadsMillions >= minUsableMillions;
  const verdict = depthPass && pcrDupPct <= 35 && danglingEndPct <= 25
    ? "PASS (sufficient usable depth with low PCR duplication & dangling ends)"
    : "WARN (increase sequencing depth or reduce PCR cycles / improve biotin removal)";
  return finiteOk({
    ok: true, pcrDupPct, danglingEndPct, usableReadsMillions, depthPass, verdict,
    tableData: {
      columns: ["PLAC-Seq Depth & Artifact QC", "Value", "Notes"],
      rows: [
        ["Usable unique pairs (M)", usableReadsMillions.toFixed(1), `Threshold >= ${minUsableMillions.toFixed(1)}M`],
        ["PCR duplication (%)", pcrDupPct.toFixed(1), "Target <= 35%"],
        ["Dangling-end pairs (%)", danglingEndPct.toFixed(1), verdict],
      ],
    },
  });
}
