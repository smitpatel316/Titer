// DNase I footprinting specific activity, dilution & protection % (Roadmap D4-254).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface FootprintingActivityResult {
  cpmPerFmol: number;
  cpmPerPmol: number;
  tableData: TableData;
}

export function computeFootprintingSpecificActivity(input: {
  countsCpm: number;
  probeFmol: number;
}): Result<FootprintingActivityResult> {
  const { countsCpm, probeFmol } = input ?? {};
  if (!Number.isFinite(countsCpm) || countsCpm < 0 || !Number.isFinite(probeFmol) || probeFmol <= 0) {
    return { ok: false, error: "Require counts >= 0 CPM and probe amount > 0 fmol." };
  }
  const cpmPerFmol = countsCpm / probeFmol;
  const cpmPerPmol = cpmPerFmol * 1000;
  const tableData: TableData = {
    columns: ["DNase Footprinting Probe Activity", "Value"],
    rows: [
      ["Counts / Probe Amount", `${countsCpm.toExponential(2)} CPM / ${probeFmol} fmol`],
      ["Specific Activity (CPM/fmol)", cpmPerFmol.toExponential(2)],
      ["Specific Activity (CPM/pmol)", cpmPerPmol.toExponential(2)],
    ],
  };
  return finiteOk({ ok: true, cpmPerFmol, cpmPerPmol, tableData });
}

export interface FootprintingDilutionResult {
  dilutionFactor: number;
  workingUnitsPerUl: number;
  tableData: TableData;
}

export function computeDnaseTitrationDilution(input: {
  stockUnitsPerUl: number;
  targetUnitsPerRxn: number;
  addVolUl?: number;
}): Result<FootprintingDilutionResult> {
  const stockUnitsPerUl = input?.stockUnitsPerUl;
  const targetUnitsPerRxn = input?.targetUnitsPerRxn;
  const addVolUl = input?.addVolUl ?? 2;
  if (
    !Number.isFinite(stockUnitsPerUl) || stockUnitsPerUl <= 0 ||
    !Number.isFinite(targetUnitsPerRxn) || targetUnitsPerRxn <= 0 ||
    !Number.isFinite(addVolUl) || addVolUl <= 0
  ) {
    return { ok: false, error: "Require stock U/µL, target U/rxn, and addition volume > 0." };
  }
  const workingUnitsPerUl = targetUnitsPerRxn / addVolUl;
  const dilutionFactor = stockUnitsPerUl / workingUnitsPerUl;
  if (dilutionFactor < 1) {
    // Sweep195: a stock weaker than the working concentration cannot
    // be diluted up; the old code reported e.g. "0.0x" as a plan.
    return {
      ok: false,
      error: "Stock is weaker than the required working concentration; a dilution factor below 1 is impossible. Use a stronger stock or a larger addition volume.",
    };
  }
  const tableData: TableData = {
    columns: ["DNase I Titration Dilution", "Value"],
    rows: [
      ["Working Conc.", `${workingUnitsPerUl.toExponential(2)} U/µL (${addVolUl} µL/rxn)`],
      ["Required Dilution Factor", `${dilutionFactor.toFixed(1)}×`],
    ],
  };
  return finiteOk({ ok: true, dilutionFactor, workingUnitsPerUl, tableData });
}

export interface FootprintProtectionResult {
  protectionPct: number;
  fractionalOccupancy: number;
  tableData: TableData;
}

export function computeFootprintProtection(input: {
  unboundBand: number;
  boundBand: number;
}): Result<FootprintProtectionResult> {
  const { unboundBand, boundBand } = input ?? {};
  if (!Number.isFinite(unboundBand) || unboundBand <= 0 || !Number.isFinite(boundBand) || boundBand < 0) {
    return { ok: false, error: "Require unbound band > 0 and bound band >= 0." };
  }
  if (boundBand > unboundBand) {
    return { ok: false, error: "Bound band intensity cannot exceed unbound control band." };
  }
  const fractionalOccupancy = (unboundBand - boundBand) / unboundBand;
  const protectionPct = fractionalOccupancy * 100;
  const tableData: TableData = {
    columns: ["Footprint Protection Quantification", "Value"],
    rows: [
      ["Unbound / Bound Intensity", `${unboundBand} / ${boundBand}`],
      ["Protection (%)", `${protectionPct.toFixed(1)}%`],
      ["Fractional Occupancy (θ)", fractionalOccupancy.toFixed(3)],
    ],
  };
  return finiteOk({ ok: true, protectionPct, fractionalOccupancy, tableData });
}
