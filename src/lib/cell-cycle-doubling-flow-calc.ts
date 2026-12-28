// CFSE Proliferation Indices (Roederer 2011), Begg S-Phase Transit & Passage Scheduling (Roadmap D4-96).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type GenCountParseResult =
  | { ok: true; genCounts: number[] }
  | { ok: false; error: string };

export function parseGenerationCountsText(text: string): GenCountParseResult {
  const tokens = text.split(/[\s,;]+/).map((t) => t.trim()).filter(Boolean);
  if (tokens.length < 2) return { ok: false, error: "Enter at least 2 generation cell counts (G0, G1, ...)." };
  const genCounts: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const v = parseStrictFinite(tokens[i]);
    if (v === null || v < 0) {
      return { ok: false, error: `Generation ${i} token ("${tokens[i]}") must be finite and >= 0.` };
    }
    genCounts.push(v);
  }
  return { ok: true, genCounts };
}

export type CfseResult =
  | {
      ok: true;
      totalCells: number;
      originalCells: number;
      divisionIndex: number;
      proliferationIndex: number;
      pctDivided: number;
      expansionIndex: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeCfseProliferation(input: { genCounts: number[] }): CfseResult {
  const { genCounts } = input;
  if (!Array.isArray(genCounts) || genCounts.length < 2 || !genCounts.every((v) => Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Provide >= 2 non-negative integer generation counts (G0, G1, ...)." };
  }
  const totalCells = genCounts.reduce((a, b) => a + b, 0);
  if (!(totalCells > 0)) return { ok: false, error: "Total cell count must be > 0." };

  let originalCells = 0;
  let totalDivisions = 0;
  for (let i = 0; i < genCounts.length; i++) {
    const denom = 2 ** i;
    const origI = genCounts[i] / denom;
    originalCells += origI;
    totalDivisions += i * origI;
  }
  const origDivided = originalCells - genCounts[0];
  const divisionIndex = totalDivisions / originalCells;
  const proliferationIndex = origDivided > 0 ? totalDivisions / origDivided : 0;
  const pctDivided = (100 * origDivided) / originalCells;
  const expansionIndex = totalCells / originalCells;

  return {
    ok: true,
    totalCells,
    originalCells,
    divisionIndex,
    proliferationIndex,
    pctDivided,
    expansionIndex,
    tableData: {
      columns: ["Metric", "Value", "Note"],
      rows: [
        ["Original Cells (N₀)", originalCells.toFixed(1), "Back-calculated"],
        ["Division Index (DI)", divisionIndex.toFixed(3), "Divisions / original cell"],
        ["Proliferation Index (PI)", proliferationIndex.toFixed(3), "Divisions / divided cell"],
        ["Percent Divided", `${pctDivided.toFixed(1)}%`, "Moved past G0"],
        ["Expansion Index (EI)", expansionIndex.toFixed(3), "Fold expansion"],
      ],
    },
  };
}

export type SPhaseResult =
  | { ok: true; sPhaseHr: number; tPotHr: number; tableData: TableData }
  | { ok: false; error: string };

export function computeSPhaseTransit(input: {
  relativeMovement: number;
  labelingTimeHr: number;
  labelingIndex: number;
  lambdaFactor?: number;
}): SPhaseResult {
  const { relativeMovement, labelingTimeHr, labelingIndex, lambdaFactor = 0.8 } = input;
  if (![relativeMovement, labelingTimeHr, labelingIndex, lambdaFactor].every(Number.isFinite)) {
    return { ok: false, error: "All S-phase inputs must be finite." };
  }
  if (relativeMovement <= 0.5 || relativeMovement > 1.5 || labelingTimeHr <= 0 || labelingIndex <= 0 || labelingIndex >= 1) {
    return { ok: false, error: "RM in (0.5, 1.5], labelingTime > 0, and LI in (0, 1) required." };
  }
  // Sweep 185: lambda was unvalidated; lambda <= 0 gave negative T_pot.
  if (!(lambdaFactor > 0) || lambdaFactor > 1) {
    return { ok: false, error: "lambdaFactor must lie in (0, 1] (Begg correction, typically 0.7-1.0)." };
  }
  const sPhaseHr = (0.5 * labelingTimeHr) / (relativeMovement - 0.5);
  const tPotHr = (lambdaFactor * sPhaseHr) / labelingIndex;

  return {
    ok: true,
    sPhaseHr,
    tPotHr,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["S-Phase Transit (T_s)", sPhaseHr.toFixed(2), "h"],
        ["Potential Doubling (T_pot)", tPotHr.toFixed(2), "h"],
      ],
    },
  };
}

export type PassageResult =
  | { ok: true; targetCells: number; doublings: number; hoursToPassage: number; tableData: TableData }
  | { ok: false; error: string };

export function computePassageSchedule(input: {
  seedCells: number;
  doublingTimeHr: number;
  maxCapacityCells: number;
  targetConfluencePct?: number;
}): PassageResult {
  const { seedCells, doublingTimeHr, maxCapacityCells, targetConfluencePct = 80 } = input;
  if (![seedCells, doublingTimeHr, maxCapacityCells, targetConfluencePct].every(Number.isFinite)) {
    return { ok: false, error: "All passage scheduling inputs must be finite." };
  }
  if (seedCells <= 0 || doublingTimeHr <= 0 || maxCapacityCells <= 0 || targetConfluencePct <= 0 || targetConfluencePct > 100) {
    return { ok: false, error: "Positive counts/time and confluence in (0, 100]% required." };
  }
  const targetCells = maxCapacityCells * (targetConfluencePct / 100);
  if (targetCells <= seedCells) {
    return { ok: false, error: "Seed count already meets or exceeds target confluence." };
  }
  const doublings = Math.log2(targetCells / seedCells);
  const hoursToPassage = doublings * doublingTimeHr;

  return {
    ok: true,
    targetCells,
    doublings,
    hoursToPassage,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Target Cells", Math.round(targetCells).toLocaleString(), `${targetConfluencePct}% confluence`],
        ["Doublings Required", doublings.toFixed(2), "generations"],
        ["Time to Passage", hoursToPassage.toFixed(1), `h (${(hoursToPassage / 24).toFixed(2)} d)`],
      ],
    },
  };
}
