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
  if (!Number.isInteger(input.seed)) {
    return { error: "Random seed must be an integer (it is used as an unsigned 32-bit value)." };
  }
  if (arms.length > 50) {
    return { error: "At most 50 treatment arms are supported." };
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
  if (new Set(rawStrata).size !== rawStrata.length) {
    // Silently deduping changed the total subject count vs the request (B17).
    return { error: "Stratum names must be unique (duplicates would change the total subject count)." };
  }
  if (rawStrata.length > 100) {
    return { error: "At most 100 strata are supported." };
  }
  const strata = rawStrata.length > 0 ? rawStrata : ["All"];
  const seedUsed = input.seed >>> 0;
  const rand = mulberry32(seedUsed);
  const prefix = input.blindPrefix?.trim() || "BLD";

  const totalPerStratum = input.nPerArm * arms.length;
  const totalSubjects = totalPerStratum * strata.length;
  // Cap total allocation (B10): the dialog recomputes per keystroke, so an
  // unbounded n froze the UI allocating millions of assignments.
  if (totalSubjects > 100_000) {
    return {
      error: `Plan would allocate ${totalSubjects} subjects; the cap is 100,000 (reduce n/arm, arms, or strata).`,
    };
  }

  // Shuffled unique blind IDs for allocation concealment
  const padWidth = Math.max(3, String(totalSubjects).length);
  const blindIds = shuffleInPlace(
    Array.from({ length: totalSubjects }, (_, i) => `${prefix}-${String(i + 1).padStart(padWidth, "0")}`),
    rand,
  );

  const assignments: RandomizationAssignment[] = [];
  // Maps keyed by user strings (B10): a plain object made an arm/stratum
  // named "__proto__" a prototype-setter no-op and hung the allocator.
  const balanceMap = new Map<string, Map<string, number>>();
  let subjectCounter = 1;
  let blindIdx = 0;

  for (const stratum of strata) {
    const stratumBalance = new Map<string, number>(arms.map((arm) => [arm, 0]));
    balanceMap.set(stratum, stratumBalance);

    const remaining = new Map<string, number>(arms.map((arm) => [arm, input.nPerArm]));

    let blockNum = 1;
    let allocated = 0;
    while (allocated < totalPerStratum) {
      const thisBlockTarget = Math.min(blockSize, totalPerStratum - allocated);
      const repsPerArm = thisBlockTarget / arms.length;
      const pool: string[] = [];
      for (const arm of arms) {
        const take = Math.min(repsPerArm, remaining.get(arm)!);
        for (let r = 0; r < take; r++) {
          pool.push(arm);
          remaining.set(arm, remaining.get(arm)! - 1);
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
        stratumBalance.set(arm, stratumBalance.get(arm)! + 1);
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

  const balance: Record<string, Record<string, number>> = Object.fromEntries(
    [...balanceMap].map(([stratum, m]) => [stratum, Object.fromEntries(m)]),
  );
  return {
    // The seed actually used (unsigned 32-bit), not the raw input (B17).
    seed: seedUsed,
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
