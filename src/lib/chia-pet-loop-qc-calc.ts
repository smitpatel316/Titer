// ChIA-PET Chromatin Interaction Analysis by Paired-End Tag Sequencing QC (Roadmap D4-446).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export interface ChiaPetMixInput {
  sampleCount: number;
  cellsPerRxnMillions: number;
  bridgeLinkerPmolPerRxn: number;
  antibodyUgPerRxn: number;
  overagePct: number;
}
export interface ChiaPetMixResult {
  sampleCount: number;
  totalCellsMillions: number;
  totalLinkerPmol: number;
  totalAntibodyUg: number;
  verdict: string;
  tableData: TableData;
}
export function computeChiaPetMix(input: ChiaPetMixInput): Result<ChiaPetMixResult> {
  const { sampleCount, cellsPerRxnMillions, bridgeLinkerPmolPerRxn, antibodyUgPerRxn, overagePct } = input;
  if (!Number.isFinite(sampleCount) || !Number.isInteger(sampleCount) || sampleCount < 1 || sampleCount > 96) {
    return { ok: false, error: "sampleCount must be an integer 1-96." };
  }
  if (!Number.isFinite(cellsPerRxnMillions) || cellsPerRxnMillions <= 0 || cellsPerRxnMillions > 500) {
    return { ok: false, error: "cellsPerRxnMillions must be > 0 and <= 500." };
  }
  if (!Number.isFinite(bridgeLinkerPmolPerRxn) || bridgeLinkerPmolPerRxn <= 0 || bridgeLinkerPmolPerRxn > 10000) {
    return { ok: false, error: "bridgeLinkerPmolPerRxn must be > 0 and <= 10000." };
  }
  if (!Number.isFinite(antibodyUgPerRxn) || antibodyUgPerRxn <= 0 || antibodyUgPerRxn > 500) {
    return { ok: false, error: "antibodyUgPerRxn must be > 0 and <= 500." };
  }
  if (!Number.isFinite(overagePct) || overagePct < 0 || overagePct > 50) {
    return { ok: false, error: "overagePct must be 0-50." };
  }
  const mult = sampleCount * (1 + overagePct / 100);
  const totalCellsMillions = sampleCount * cellsPerRxnMillions;
  const totalLinkerPmol = mult * bridgeLinkerPmolPerRxn;
  const totalAntibodyUg = mult * antibodyUgPerRxn;
  const verdict = cellsPerRxnMillions >= 10 && antibodyUgPerRxn >= 10
    ? "PASS (standard in-situ ChIA-PET dual-crosslink input)"
    : "WARN (low nuclei or ChIP antibody mass for long-read ChIA-PET)";
  return finiteOk({
    ok: true, sampleCount, totalCellsMillions, totalLinkerPmol, totalAntibodyUg, verdict,
    tableData: {
      columns: ["ChIA-PET Ligation & ChIP Mix", "Value", "Notes"],
      rows: [
        ["Reactions (n) / Overage (%)", `${String(sampleCount)} / ${overagePct.toFixed(1)}%`, "Dual FA + EGS crosslinked nuclei"],
        ["Total input cells (millions)", totalCellsMillions.toFixed(1), "Typically 10-50M cells per in-situ ChIA-PET reaction"],
        ["Total biotinylated bridge linker (pmol)", totalLinkerPmol.toFixed(1), "Includes reagent overage"],
        ["Total ChIP antibody (ug)", totalAntibodyUg.toFixed(1), verdict],
      ],
    },
  });
}

export interface ChiaPetPetQcInput {
  linkerValidPets: number;
  selfLigationPets: number;
  intraLongPetsGt8kb: number;
  interChromPets: number;
}
export interface ChiaPetPetQcResult {
  selfLigationPct: number;
  intraLongPct: number;
  interChromPct: number;
  intraToInterRatio: number;
  verdict: string;
  tableData: TableData;
}
export function computeChiaPetPetQc(input: ChiaPetPetQcInput): Result<ChiaPetPetQcResult> {
  const { linkerValidPets, selfLigationPets, intraLongPetsGt8kb, interChromPets } = input;
  if (![linkerValidPets, selfLigationPets, intraLongPetsGt8kb, interChromPets].every((v) => Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "All PET counts must be integers >= 0." };
  }
  if (linkerValidPets <= 0) return { ok: false, error: "linkerValidPets must be > 0." };
  // Sweep210: compare scaled ratios; the raw sum and linkerValidPets
  // both overflowed to Infinity, so impossible totals passed
  // (parts 1e308 each vs total 1.79e308 accepted at 167.6%).
  const partsRatio = selfLigationPets / linkerValidPets + intraLongPetsGt8kb / linkerValidPets + interChromPets / linkerValidPets;
  if (partsRatio > 1 + 1e-12) {
    return { ok: false, error: "Sum of self-ligation, intra-long, and inter-chromosomal PETs cannot exceed linkerValidPets." };
  }
  if (interChromPets <= 0) return { ok: false, error: "interChromPets must be > 0 to compute intra/inter signal ratio." };
  const selfLigationPct = (selfLigationPets / linkerValidPets) * 100;
  const intraLongPct = (intraLongPetsGt8kb / linkerValidPets) * 100;
  const interChromPct = (interChromPets / linkerValidPets) * 100;
  const intraToInterRatio = intraLongPetsGt8kb / interChromPets;
  const verdict = intraLongPct >= 15 && intraToInterRatio >= 2
    ? "PASS (strong cis-long chromatin loop enrichment over inter-chromosomal noise)"
    : "WARN (low intra-chromosomal long-range PETs or elevated inter-chromosomal background)";
  return finiteOk({
    ok: true, selfLigationPct, intraLongPct, interChromPct, intraToInterRatio, verdict,
    tableData: {
      columns: ["ChIA-PET Interaction QC", "Value", "Notes"],
      rows: [
        ["Self-ligation PETs (<8 kb, %)", selfLigationPct.toFixed(2), "Defines ChIP binding-peak anchor coverage"],
        ["Intra-chromosomal long-range (>8 kb, %)", intraLongPct.toFixed(2), "Target >= 15% of linker-valid PETs"],
        ["Inter-chromosomal PETs (%)", interChromPct.toFixed(2), "Proxy for random proximity-ligation noise"],
        ["Intra-long / Inter ratio", intraToInterRatio.toFixed(2), verdict],
      ],
    },
  });
}

export interface ChiaPetAnchorQcInput {
  anchorFripPct: number;
  pcrDupPct: number;
  pet2PlusClusters: number;
}
export interface ChiaPetAnchorQcResult {
  anchorFripPct: number;
  pcrDupPct: number;
  pet2PlusClusters: number;
  verdict: string;
  tableData: TableData;
}
export function computeChiaPetAnchorQc(input: ChiaPetAnchorQcInput): Result<ChiaPetAnchorQcResult> {
  const { anchorFripPct, pcrDupPct, pet2PlusClusters } = input;
  if (!Number.isFinite(anchorFripPct) || anchorFripPct < 0 || anchorFripPct > 100) return { ok: false, error: "anchorFripPct must be 0-100." };
  if (!Number.isFinite(pcrDupPct) || pcrDupPct < 0 || pcrDupPct > 100) return { ok: false, error: "pcrDupPct must be 0-100." };
  if (!Number.isFinite(pet2PlusClusters) || !Number.isInteger(pet2PlusClusters) || pet2PlusClusters < 0) {
    return { ok: false, error: "pet2PlusClusters must be a non-negative integer." };
  }
  const verdict = anchorFripPct >= 15 && pcrDupPct <= 35 && pet2PlusClusters >= 2000
    ? "PASS (high ChIP anchor specificity & loop cluster complexity)"
    : "WARN (check ChIP enrichment, PCR over-amplification, or loop cluster yield)";
  return finiteOk({
    ok: true, anchorFripPct, pcrDupPct, pet2PlusClusters, verdict,
    tableData: {
      columns: ["ChIA-PET Anchor & Complexity QC", "Value", "Notes"],
      rows: [
        ["ChIP anchor FRiP (%)", anchorFripPct.toFixed(1), "Target >= 15%"],
        ["PCR duplication (%)", pcrDupPct.toFixed(1), "Target <= 35%"],
        ["PET-2+ interaction clusters", String(pet2PlusClusters), verdict],
      ],
    },
  });
}
