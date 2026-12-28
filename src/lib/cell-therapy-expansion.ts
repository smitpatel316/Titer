// Cell Therapy & CAR-T Expansion / Release Dose Calculator (Roadmap D4-45).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type CellExpansionResult =
  | {
      ok: true;
      foldExpansion: number;
      populationDoublings: number;
      doublingTimeHours: number;
      growthRatePerDay: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeCellExpansion(input: {
  initialCells: number;
  finalCells: number;
  elapsedHours: number;
}): CellExpansionResult {
  const { initialCells, finalCells, elapsedHours } = input;
  if (!Number.isFinite(initialCells) || !Number.isFinite(finalCells) || !Number.isFinite(elapsedHours)) {
    return { ok: false, error: "Cell counts and elapsed hours must be finite numbers." };
  }
  if (initialCells <= 0 || finalCells <= initialCells || elapsedHours <= 0) {
    return { ok: false, error: "Final cells must exceed initial cells (> 0), and time > 0 h." };
  }

  const foldExpansion = finalCells / initialCells;
  const populationDoublings = Math.log2(foldExpansion);
  const doublingTimeHours = elapsedHours / populationDoublings;
  const growthRatePerDay = (Math.log(foldExpansion) / elapsedHours) * 24;
  if (![foldExpansion, populationDoublings, doublingTimeHours, growthRatePerDay].every(Number.isFinite)) {
    return { ok: false, error: "Expansion result is out of range (overflow); check magnitudes." };
  }

  return {
    ok: true,
    foldExpansion,
    populationDoublings,
    doublingTimeHours,
    growthRatePerDay,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Fold expansion", foldExpansion.toFixed(2), "×"],
        ["Population doublings", populationDoublings.toFixed(3), "PD"],
        ["Doubling time (Td)", doublingTimeHours.toFixed(2), "hours"],
        ["Specific growth rate (μ)", growthRatePerDay.toFixed(3), "day⁻¹"],
      ],
    },
  };
}

export type CarTDoseResult =
  | {
      ok: true;
      totalCarPositiveCells: number;
      requiredCarCells: number;
      dosesAvailable: number;
      meetsReleaseDose: boolean;
      cellsPerMlInBag: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeCarTDoseHarvest(input: {
  totalViableCells: number;
  carPositivePct: number;
  targetCarCellsPerKg: number;
  patientWeightKg: number;
  bagVolMl?: number;
}): CarTDoseResult {
  const {
    totalViableCells,
    carPositivePct,
    targetCarCellsPerKg,
    patientWeightKg,
    bagVolMl = 50,
  } = input;
  if (
    !Number.isFinite(totalViableCells) ||
    !Number.isFinite(carPositivePct) ||
    !Number.isFinite(targetCarCellsPerKg) ||
    !Number.isFinite(patientWeightKg) ||
    !Number.isFinite(bagVolMl)
  ) {
    return { ok: false, error: "All CAR-T harvest inputs must be finite numbers." };
  }
  if (
    totalViableCells <= 0 ||
    carPositivePct <= 0 ||
    carPositivePct > 100 ||
    targetCarCellsPerKg <= 0 ||
    patientWeightKg <= 0 ||
    bagVolMl <= 0
  ) {
    return { ok: false, error: "Counts/dose/weight/volume > 0 and CAR+ % in (0, 100] required." };
  }

  const totalCarPositiveCells = totalViableCells * (carPositivePct / 100);
  const requiredCarCells = targetCarCellsPerKg * patientWeightKg;
  const dosesAvailable = totalCarPositiveCells / requiredCarCells;
  const meetsReleaseDose = totalCarPositiveCells >= requiredCarCells;
  const cellsPerMlInBag = totalViableCells / bagVolMl;
  if (![totalCarPositiveCells, requiredCarCells, dosesAvailable, cellsPerMlInBag].every(Number.isFinite)) {
    return { ok: false, error: "CAR-T dose result is out of range (overflow); check magnitudes." };
  }

  return {
    ok: true,
    totalCarPositiveCells,
    requiredCarCells,
    dosesAvailable,
    meetsReleaseDose,
    cellsPerMlInBag,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Total CAR+ cells", totalCarPositiveCells.toExponential(2), `${carPositivePct}% transduced`],
        ["Target patient dose", requiredCarCells.toExponential(2), `${patientWeightKg} kg`],
        ["Doses available", dosesAvailable.toFixed(2), meetsReleaseDose ? "MEETS RELEASE" : "SHORTFALL"],
        ["Bag concentration", cellsPerMlInBag.toExponential(2), `cells/mL (${bagVolMl} mL)`],
      ],
    },
  };
}

export type EtCoCultureResult =
  | {
      ok: true;
      effectorsPerWell: number;
      totalEffectors: number;
      effectorVolPerWellUl: number;
      totalEffectorVolMl: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeEtCoCulture(input: {
  targetCellsPerWell: number;
  etRatio: number;
  wells: number;
  effectorConcPerMl: number;
}): EtCoCultureResult {
  const { targetCellsPerWell, etRatio, wells, effectorConcPerMl } = input;
  if (
    !Number.isFinite(targetCellsPerWell) ||
    !Number.isFinite(etRatio) ||
    !Number.isFinite(wells) ||
    !Number.isFinite(effectorConcPerMl)
  ) {
    return { ok: false, error: "All E:T co-culture inputs must be finite numbers." };
  }
  if (targetCellsPerWell <= 0 || etRatio <= 0 || !Number.isInteger(wells) || wells < 1 || effectorConcPerMl <= 0) {
    return { ok: false, error: "Target cells, E:T ratio, and concentration must be positive; wells a positive integer." };
  }

  const effectorsPerWell = targetCellsPerWell * etRatio;
  const totalEffectors = effectorsPerWell * wells;
  const effectorVolPerWellUl = (effectorsPerWell / effectorConcPerMl) * 1000;
  const totalEffectorVolMl = totalEffectors / effectorConcPerMl;
  if (![effectorsPerWell, totalEffectors, effectorVolPerWellUl, totalEffectorVolMl].every(Number.isFinite)) {
    return { ok: false, error: "E:T result is out of range (overflow); check magnitudes." };
  }

  return {
    ok: true,
    effectorsPerWell,
    totalEffectors,
    effectorVolPerWellUl,
    totalEffectorVolMl,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Effectors / well", effectorsPerWell.toExponential(2), `E:T = ${etRatio}:1`],
        ["Effector vol / well", effectorVolPerWellUl.toFixed(1), "µL"],
        [`Total effectors (${wells} wells)`, totalEffectors.toExponential(2), "cells"],
        ["Total stock volume", totalEffectorVolMl.toFixed(3), "mL"],
      ],
    },
  };
}
