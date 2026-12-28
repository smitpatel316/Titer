// Plasmid Copy Number & Ligation Ratio (Roadmap D4-70).
// copies = mass(g) * Avogadro / (length(bp) * 660 g/mol/bp) for
// double-stranded DNA. Ligation: insert ng = vector ng *
// (insert bp / vector bp) * molar ratio (e.g. 3 for 3:1 insert:vector).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

const AVOGADRO = 6.02214076e23;
const BP_MOLAR_MASS = 660; // g/mol per bp, dsDNA average

export type PlasmidCopyResult =
  | {
      ok: true; copies: number; copiesPerUl: number | null;
      molarMass: number; tableData: TableData;
    }
  | { ok: false; error: string };

export function computePlasmidCopy(input: {
  ng: number; lengthBp: number; volumeUl?: number;
}): PlasmidCopyResult {
  const { ng, lengthBp } = input;
  if (!Number.isFinite(ng) || !(ng > 0)) return { ok: false, error: "DNA mass (ng) must be finite and > 0." };
  if (!Number.isInteger(lengthBp) || !(lengthBp > 0)) return { ok: false, error: "Plasmid length (bp) must be an integer > 0." };
  if (input.volumeUl !== undefined && (!Number.isFinite(input.volumeUl) || !(input.volumeUl > 0)))
    return { ok: false, error: "Volume (uL) must be finite and > 0." };
  const molarMass = lengthBp * BP_MOLAR_MASS;
  const copies = (ng * 1e-9 * AVOGADRO) / molarMass;
  const copiesPerUl = input.volumeUl !== undefined ? copies / input.volumeUl : null;
  return {
    ok: true, copies, copiesPerUl, molarMass,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Copy number", copies.toExponential(4), `${ng} ng of ${lengthBp} bp dsDNA`],
        ...(copiesPerUl !== null
          ? [["Copies per uL", copiesPerUl.toExponential(4), `in ${input.volumeUl} uL`] as string[]]
          : []),
        ["Molar mass", `${molarMass.toExponential(3)} g/mol`, "660 g/mol per bp"],
      ],
    },
  };
}

export type LigationResult =
  | {
      ok: true; insertNg: number; vectorFmol: number; insertFmol: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeLigation(input: {
  vectorNg: number; vectorBp: number; insertBp: number; molarRatio?: number;
}): LigationResult {
  const ratio = input.molarRatio ?? 3;
  if (!Number.isFinite(input.vectorNg) || !(input.vectorNg > 0))
    return { ok: false, error: "Vector mass (ng) must be finite and > 0." };
  if (!Number.isInteger(input.vectorBp) || !(input.vectorBp > 0))
    return { ok: false, error: "Vector length (bp) must be an integer > 0." };
  if (!Number.isInteger(input.insertBp) || !(input.insertBp > 0))
    return { ok: false, error: "Insert length (bp) must be an integer > 0." };
  if (!Number.isFinite(ratio) || !(ratio > 0))
    return { ok: false, error: "Insert:vector molar ratio must be finite and > 0." };
  const insertNg = input.vectorNg * (input.insertBp / input.vectorBp) * ratio;
  const vectorFmol = (input.vectorNg * 1e-9) / (input.vectorBp * BP_MOLAR_MASS) * 1e15;
  const insertFmol = vectorFmol * ratio;
  return {
    ok: true, insertNg, vectorFmol, insertFmol,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Insert needed", `${insertNg.toPrecision(4)} ng`, `${ratio}:1 insert:vector molar ratio`],
        ["Vector amount", `${vectorFmol.toPrecision(4)} fmol`, `${input.vectorNg} ng, ${input.vectorBp} bp`],
        ["Insert amount", `${insertFmol.toPrecision(4)} fmol`, `${input.insertBp} bp insert`],
      ],
    },
  };
}
