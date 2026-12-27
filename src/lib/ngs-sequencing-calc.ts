// NGS Library Molarity, Sequencing Coverage & Pool Balance Calculator (Roadmap D4-31).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export interface LibraryMolaritySuccess {
  ok: true;
  stockNm: number;
  feasible: boolean;
  libraryVolUl: number | null;
  bufferVolUl: number | null;
  dilutionFactor: number;
  tableData: TableData;
}

export interface CalcError {
  ok: false;
  error: string;
}

export function computeLibraryMolarity(input: {
  concNgPerUl: number;
  fragmentBp: number;
  targetNm: number;
  targetVolUl: number;
}): LibraryMolaritySuccess | CalcError {
  const { concNgPerUl, fragmentBp, targetNm, targetVolUl } = input;
  if (
    !Number.isFinite(concNgPerUl) || concNgPerUl <= 0 ||
    !Number.isFinite(fragmentBp) || fragmentBp <= 0 ||
    !Number.isFinite(targetNm) || targetNm <= 0 ||
    !Number.isFinite(targetVolUl) || targetVolUl <= 0
  ) {
    return { ok: false, error: "Concentration, fragment size, target molarity, and volume must be positive finite numbers." };
  }

  const stockNm = (concNgPerUl / (660 * fragmentBp)) * 1e6;
  const feasible = stockNm >= targetNm;
  const libraryVolUl = feasible ? (targetNm * targetVolUl) / stockNm : null;
  const bufferVolUl = feasible && libraryVolUl !== null ? targetVolUl - libraryVolUl : null;
  const dilutionFactor = stockNm / targetNm;

  const tableData: TableData = {
    columns: ["Metric", "Value", "Units / Notes"],
    rows: [
      ["Library Concentration", concNgPerUl.toFixed(2), "ng/µL"],
      ["Mean Fragment Size", fragmentBp.toFixed(0), "bp (dsDNA, 660 g/mol·bp)"],
      ["Stock Molarity", stockNm.toFixed(2), "nM"],
      ["Target Molarity", targetNm.toFixed(2), "nM"],
      ["Dilution Factor", `${dilutionFactor.toFixed(2)}×`, feasible ? "Feasible" : "Stock below target"],
      ["Library Volume", libraryVolUl !== null ? libraryVolUl.toFixed(2) : "—", "µL"],
      ["Buffer / Water Volume", bufferVolUl !== null ? bufferVolUl.toFixed(2) : "—", "µL"],
      ["Total Final Volume", targetVolUl.toFixed(2), "µL"],
    ],
  };

  return {
    ok: true,
    stockNm,
    feasible,
    libraryVolUl,
    bufferVolUl,
    dilutionFactor,
    tableData,
  };
}

export interface SequencingCoverageSuccess {
  ok: true;
  effectiveGb: number;
  rawGb: number;
  bpPerCluster: number;
  clustersMillions: number;
  coveredFraction: number;
  uncoveredFraction: number;
  tableData: TableData;
}

export function computeSequencingCoverage(input: {
  genomeMb: number;
  targetDepth: number;
  readLengthBp: number;
  pairedEnd: boolean;
  overheadPct: number;
}): SequencingCoverageSuccess | CalcError {
  const { genomeMb, targetDepth, readLengthBp, pairedEnd, overheadPct } = input;
  if (
    !Number.isFinite(genomeMb) || genomeMb <= 0 ||
    !Number.isFinite(targetDepth) || targetDepth <= 0 ||
    !Number.isFinite(readLengthBp) || readLengthBp <= 0
  ) {
    return { ok: false, error: "Genome size, target depth, and read length must be positive numbers." };
  }
  if (!Number.isFinite(overheadPct) || overheadPct < 0 || overheadPct >= 100) {
    return { ok: false, error: "Overhead percentage must be between 0 (inclusive) and 100 (exclusive)." };
  }

  const effectiveGb = (genomeMb * targetDepth) / 1000;
  const rawGb = effectiveGb / (1 - overheadPct / 100);
  const bpPerCluster = readLengthBp * (pairedEnd ? 2 : 1);
  const clustersMillions = (rawGb * 1000) / bpPerCluster;
  const uncoveredFraction = Math.exp(-targetDepth);
  const coveredFraction = 1 - uncoveredFraction;

  const tableData: TableData = {
    columns: ["Metric", "Value", "Units / Notes"],
    rows: [
      ["Genome / Target Size", genomeMb.toFixed(1), "Mb"],
      ["Target Mean Depth", `${targetDepth.toFixed(1)}×`, pairedEnd ? `Paired-end (${readLengthBp} bp × 2)` : `Single-end (${readLengthBp} bp)`],
      ["Effective Yield Required", effectiveGb.toFixed(2), "Gb (unique/aligned)"],
      ["Raw Yield (with overhead)", rawGb.toFixed(2), `Gb (+${overheadPct.toFixed(1)}% overhead)`],
      ["Clusters / Reads Needed", clustersMillions.toFixed(2), "M clusters"],
      ["Lander–Waterman Coverage", `${(coveredFraction * 100).toFixed(2)}%`, "1 − exp(−depth)"],
      ["Uncovered Fraction", `${(uncoveredFraction * 100).toFixed(4)}%`, "exp(−depth)"],
    ],
  };

  return {
    ok: true,
    effectiveGb,
    rawGb,
    bpPerCluster,
    clustersMillions,
    coveredFraction,
    uncoveredFraction,
    tableData,
  };
}

export interface PoolBalanceSuccess {
  ok: true;
  phixClustersM: number;
  usableClustersM: number;
  clustersPerSampleM: number;
  sampleSharePct: number;
  pass: boolean;
  tableData: TableData;
}

export function computePoolBalance(input: {
  totalClustersM: number;
  phixPct: number;
  nSamples: number;
  minClustersPerSampleM: number;
}): PoolBalanceSuccess | CalcError {
  const { totalClustersM, phixPct, nSamples, minClustersPerSampleM } = input;
  if (!Number.isFinite(totalClustersM) || totalClustersM <= 0) {
    return { ok: false, error: "Total flow-cell clusters must be a positive number." };
  }
  if (!Number.isFinite(phixPct) || phixPct < 0 || phixPct >= 100) {
    return { ok: false, error: "PhiX spike-in percentage must be between 0 (inclusive) and 100 (exclusive)." };
  }
  if (!Number.isInteger(nSamples) || nSamples < 1) {
    return { ok: false, error: "Number of pooled samples must be a positive integer." };
  }
  if (!Number.isFinite(minClustersPerSampleM) || minClustersPerSampleM <= 0) {
    return { ok: false, error: "Minimum clusters per sample must be positive." };
  }

  const phixClustersM = totalClustersM * (phixPct / 100);
  const usableClustersM = totalClustersM - phixClustersM;
  const clustersPerSampleM = usableClustersM / nSamples;
  const sampleSharePct = (100 - phixPct) / nSamples;
  const pass = clustersPerSampleM >= minClustersPerSampleM;

  const tableData: TableData = {
    columns: ["Metric", "Value", "Units / Notes"],
    rows: [
      ["Total Flow-Cell Yield", totalClustersM.toFixed(2), "M clusters"],
      ["PhiX Spike-In", phixClustersM.toFixed(2), `M clusters (${phixPct.toFixed(1)}%)`],
      ["Usable Sample Yield", usableClustersM.toFixed(2), "M clusters"],
      ["Pooled Samples", String(nSamples), `${sampleSharePct.toFixed(2)}% pool share each`],
      ["Yield per Sample", clustersPerSampleM.toFixed(2), "M clusters"],
      ["Target Minimum", minClustersPerSampleM.toFixed(2), "M clusters"],
      ["Status", pass ? "Pass" : "Below Target", pass ? "Meets depth target" : "Increase lane yield or split pool"],
    ],
  };

  return {
    ok: true,
    phixClustersM,
    usableClustersM,
    clustersPerSampleM,
    sampleSharePct,
    pass,
    tableData,
  };
}
