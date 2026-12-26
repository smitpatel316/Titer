// Experimental Design: Seeded Block Randomization & Sample Blinding Codebook (Roadmap D4-16).
import type { TableData } from "../store/types";

export interface RandomizationAssignment {
  subject: number;
  blindId: string;
  stratum: string;
  block: number;
  arm: string;
}

export interface RandomizationPlanResult {
  seed: number;
  blockSize: number;
  totalSubjects: number;
  arms: string[];
  strata: string[];
  assignments: RandomizationAssignment[];
  balance: Record<string, Record<string, number>>;
  masterKeyTable: TableData;
  blindedSheetTable: TableData;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleInPlace<T>(arr: T[], rand: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

export function generateRandomizationPlan(input: {
  arms: readonly string[];
  nPerArm: number;
  blockSize?: number;
  strata?: readonly string[];
  seed: number;
  blindPrefix?: string;
}): RandomizationPlanResult | { error: string } {
  const arms = input.arms.map((a) => a.trim()).filter(Boolean);
  if (arms.length < 2) {
    return { error: "Provide at least 2 treatment arms." };
  }
  if (new Set(arms).size !== arms.length) {
    return { error: "Treatment arm names must be unique." };
  }
  if (!Number.isInteger(input.nPerArm) || input.nPerArm < 1) {
    return { error: "Subjects per arm per stratum must be a positive integer." };
  }
  if (!Number.isFinite(input.seed)) {
    return { error: "Random seed must be a finite number." };
  }

  const defaultBlock =
    (input.nPerArm * arms.length) % (arms.length * 2) === 0
      ? arms.length * 2
      : arms.length;
  const blockSize = input.blockSize ?? defaultBlock;
  if (!Number.isInteger(blockSize) || blockSize < arms.length || blockSize % arms.length !== 0) {
    return {
      error: `Block size (${blockSize}) must be a positive multiple of the number of arms (${arms.length}).`,
    };
  }

  const rawStrata = (input.strata ?? []).map((s) => s.trim()).filter(Boolean);
  const strata = rawStrata.length > 0 ? [...new Set(rawStrata)] : ["All"];
  const rand = mulberry32(Math.floor(input.seed));
  const prefix = input.blindPrefix?.trim() || "BLD";

  const totalPerStratum = input.nPerArm * arms.length;
  const totalSubjects = totalPerStratum * strata.length;

  // Shuffled unique blind IDs for allocation concealment
  const padWidth = Math.max(3, String(totalSubjects).length);
  const blindIds = shuffleInPlace(
    Array.from({ length: totalSubjects }, (_, i) => `${prefix}-${String(i + 1).padStart(padWidth, "0")}`),
    rand,
  );

  const assignments: RandomizationAssignment[] = [];
  const balance: Record<string, Record<string, number>> = {};
  let subjectCounter = 1;
  let blindIdx = 0;

  for (const stratum of strata) {
    const stratumBalance: Record<string, number> = {};
    for (const arm of arms) stratumBalance[arm] = 0;
    balance[stratum] = stratumBalance;

    const remaining: Record<string, number> = {};
    for (const arm of arms) remaining[arm] = input.nPerArm;

    let blockNum = 1;
    let allocated = 0;
    while (allocated < totalPerStratum) {
      const thisBlockTarget = Math.min(blockSize, totalPerStratum - allocated);
      const repsPerArm = thisBlockTarget / arms.length;
      const pool: string[] = [];
      for (const arm of arms) {
        const take = Math.min(repsPerArm, remaining[arm]!);
        for (let r = 0; r < take; r++) {
          pool.push(arm);
          remaining[arm] = remaining[arm]! - 1;
        }
      }
      shuffleInPlace(pool, rand);
      for (const arm of pool) {
        assignments.push({
          subject: subjectCounter++,
          blindId: blindIds[blindIdx++]!,
          stratum,
          block: blockNum,
          arm,
        });
        stratumBalance[arm] = stratumBalance[arm]! + 1;
        allocated++;
      }
      blockNum++;
    }
  }

  const masterKeyTable: TableData = {
    columns: ["Subject", "Blind ID", "Stratum", "Block", "Arm"],
    rows: assignments.map((a) => [
      String(a.subject),
      a.blindId,
      a.stratum,
      String(a.block),
      a.arm,
    ]),
  };

  const blindedRows = [...assignments]
    .sort((a, b) => a.blindId.localeCompare(b.blindId))
    .map((a) => [a.blindId, a.stratum, ""]);

  const blindedSheetTable: TableData = {
    columns: ["Blind ID", "Stratum", "Observation"],
    rows: blindedRows,
  };

  return {
    seed: Math.floor(input.seed),
    blockSize,
    totalSubjects,
    arms,
    strata,
    assignments,
    balance,
    masterKeyTable,
    blindedSheetTable,
  };
}
