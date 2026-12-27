// Pure Molecular Cloning Calculator: Ligation / Gibson Molar Ratio & Transformation Efficiency (Roadmap D4-14).
import type { TableData } from "../store/types";

export interface CloningInsertInput {
  name: string;
  lengthBp: number;
  molarRatio: number;
  concNgUl?: number;
}

export interface LigationPlanInput {
  vectorBp: number;
  vectorMassNg: number;
  vectorConcNgUl?: number;
  totalVolumeUl?: number;
  inserts: readonly CloningInsertInput[];
}

export interface LigationInsertResult {
  name: string;
  lengthBp: number;
  molarRatio: number;
  massNg: number;
  molesPmol: number;
  volumeUl: number | null;
}

export interface LigationPlanResult {
  vectorBp: number;
  vectorMassNg: number;
  vectorPmol: number;
  vectorVolumeUl: number | null;
  inserts: LigationInsertResult[];
  totalDnaVolumeUl: number | null;
  waterVolumeUl: number | null;
  totalVolumeUl: number | null;
  warnings: string[];
  table: TableData;
}

const DS_DNA_MW_PER_BP = 660;

export function computeLigationPlan(
  input: LigationPlanInput,
): LigationPlanResult | { error: string } {
  if (!(input.vectorBp > 0) || !Number.isInteger(input.vectorBp)) {
    return { error: "Vector length (bp) must be a positive integer." };
  }
  if (!(input.vectorMassNg > 0) || !Number.isFinite(input.vectorMassNg)) {
    return { error: "Vector mass (ng) must be greater than 0." };
  }
  if (input.vectorConcNgUl !== undefined && (!(input.vectorConcNgUl > 0) || !Number.isFinite(input.vectorConcNgUl))) {
    return { error: "Vector concentration (ng/µL) must be greater than 0." };
  }
  if (input.totalVolumeUl !== undefined && (!(input.totalVolumeUl > 0) || !Number.isFinite(input.totalVolumeUl))) {
    return { error: "Total reaction volume (µL) must be greater than 0." };
  }
  if (input.inserts.length === 0) {
    return { error: "Provide at least one insert fragment." };
  }

  for (const ins of input.inserts) {
    if (!(ins.lengthBp > 0) || !Number.isInteger(ins.lengthBp)) {
      return { error: `Insert "${ins.name}" length (bp) must be a positive integer.` };
    }
    if (!(ins.molarRatio > 0) || !Number.isFinite(ins.molarRatio)) {
      return { error: `Insert "${ins.name}" molar ratio must be greater than 0.` };
    }
    if (ins.concNgUl !== undefined && (!(ins.concNgUl > 0) || !Number.isFinite(ins.concNgUl))) {
      return { error: `Insert "${ins.name}" concentration (ng/µL) must be greater than 0.` };
    }
  }

  const vectorPmol = (input.vectorMassNg / (input.vectorBp * DS_DNA_MW_PER_BP)) * 1e3;
  const vectorVolumeUl =
    input.vectorConcNgUl !== undefined ? input.vectorMassNg / input.vectorConcNgUl : null;

  const inserts: LigationInsertResult[] = input.inserts.map((ins) => {
    const massNg = input.vectorMassNg * (ins.lengthBp / input.vectorBp) * ins.molarRatio;
    const molesPmol = vectorPmol * ins.molarRatio;
    const volumeUl = ins.concNgUl !== undefined ? massNg / ins.concNgUl : null;
    return {
      name: ins.name,
      lengthBp: ins.lengthBp,
      molarRatio: ins.molarRatio,
      massNg,
      molesPmol,
      volumeUl,
    };
  });

  const allHaveConc = vectorVolumeUl !== null && inserts.every((i) => i.volumeUl !== null);
  const totalDnaVolumeUl = allHaveConc
    ? vectorVolumeUl + inserts.reduce((acc, i) => acc + (i.volumeUl ?? 0), 0)
    : null;
  const totalVolumeUl = input.totalVolumeUl ?? null;
  const waterVolumeUl =
    totalDnaVolumeUl !== null && totalVolumeUl !== null
      ? totalVolumeUl - totalDnaVolumeUl
      : null;

  // C6: finite inputs can overflow (e.g. vectorMassNg=1e308, ratio 3).
  const headline = [
    vectorPmol,
    vectorVolumeUl,
    totalDnaVolumeUl,
    waterVolumeUl,
    ...inserts.flatMap((i) => [i.massNg, i.molesPmol, i.volumeUl]),
  ];
  if (headline.some((v) => v !== null && !Number.isFinite(v))) {
    return { error: "Ligation result is out of range (overflow); check input magnitudes." };
  }
  const warnings: string[] = [];
  if (waterVolumeUl !== null && waterVolumeUl < -1e-9) {
    warnings.push(
      `Combined DNA volume (${totalDnaVolumeUl!.toFixed(2)} µL) exceeds total reaction volume (${totalVolumeUl!.toFixed(2)} µL).`,
    );
  }
  if (inserts.some((i) => i.molarRatio > 10)) {
    warnings.push("Molar ratio > 10:1 may increase concatemer or background assembly.");
  }

  const table: TableData = {
    columns: ["Fragment", "Length (bp)", "Ratio", "Mass (ng)", "pmol", "Vol (µL)"],
    rows: [
      [
        "Vector",
        String(input.vectorBp),
        "1.0",
        input.vectorMassNg.toFixed(2),
        vectorPmol.toFixed(4),
        vectorVolumeUl !== null ? vectorVolumeUl.toFixed(2) : "",
      ],
      ...inserts.map((i) => [
        i.name,
        String(i.lengthBp),
        i.molarRatio.toFixed(2),
        i.massNg.toFixed(2),
        i.molesPmol.toFixed(4),
        i.volumeUl !== null ? i.volumeUl.toFixed(2) : "",
      ]),
    ],
  };

  return {
    vectorBp: input.vectorBp,
    vectorMassNg: input.vectorMassNg,
    vectorPmol,
    vectorVolumeUl,
    inserts,
    totalDnaVolumeUl,
    waterVolumeUl,
    totalVolumeUl,
    warnings,
    table,
  };
}

export interface TransformationInput {
  colonies: number;
  dnaNg: number;
  recoveryVolUl: number;
  platedVolUl: number;
  dilutionFactor?: number;
}

export interface TransformationResult {
  colonies: number;
  dnaPlatedUg: number;
  cfuPerUg: number;
  competenceTier: "low" | "moderate" | "high";
  summary: string;
}

export function computeTransformationEfficiency(
  input: TransformationInput,
): TransformationResult | { error: string } {
  if (!Number.isFinite(input.colonies) || !Number.isInteger(input.colonies) || input.colonies < 0) {
    return { error: "Colony count must be a non-negative integer." };
  }
  if (!(input.dnaNg > 0) || !Number.isFinite(input.dnaNg)) {
    return { error: "DNA mass (ng) must be greater than 0." };
  }
  if (!(input.recoveryVolUl > 0) || !Number.isFinite(input.recoveryVolUl)) {
    return { error: "Recovery volume (µL) must be greater than 0." };
  }
  if (!(input.platedVolUl > 0) || !Number.isFinite(input.platedVolUl)) {
    return { error: "Plated volume (µL) must be greater than 0." };
  }
  if (input.platedVolUl > input.recoveryVolUl) {
    return { error: "Plated volume cannot exceed total recovery volume." };
  }
  const dilution = input.dilutionFactor ?? 1;
  if (!(dilution >= 1) || !Number.isFinite(dilution)) {
    return { error: "Dilution factor must be at least 1." };
  }

  const dnaPlatedUg = ((input.dnaNg / 1000) * (input.platedVolUl / input.recoveryVolUl)) / dilution;
  const cfuPerUg = input.colonies / dnaPlatedUg;
  if (!Number.isFinite(dnaPlatedUg) || dnaPlatedUg <= 0 || !Number.isFinite(cfuPerUg)) {
    return { error: "Transformation result is out of range (overflow/underflow); check input magnitudes." };
  }
  const competenceTier: TransformationResult["competenceTier"] =
    cfuPerUg >= 1e8 ? "high" : cfuPerUg >= 1e6 ? "moderate" : "low";

  return {
    colonies: input.colonies,
    dnaPlatedUg,
    cfuPerUg,
    competenceTier,
    summary: `${cfuPerUg.toExponential(2)} CFU/µg (${competenceTier} competence).`,
  };
}
