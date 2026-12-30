// Gel filtration / PD-10 / Zeba spin desalting calculator (Roadmap D4-222).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface DesaltLoadResult {
  sampleVolMl: number;
  maxLoadMl: number;
  pctCapacityUsed: number;
  chaseBufferMl: number;
  withinSpec: boolean;
  tableData: TableData;
}

export function computeDesaltSampleLoad(input: {
  sampleVolMl: number;
  columnBedVolMl?: number;
  maxLoadPct?: number;
}): Result<DesaltLoadResult> {
  const sampleVolMl = input?.sampleVolMl;
  const columnBedVolMl = input?.columnBedVolMl ?? 8.3; // PD-10 standard
  const maxLoadPct = input?.maxLoadPct ?? 30;
  if (!Number.isFinite(sampleVolMl) || sampleVolMl <= 0 || !Number.isFinite(columnBedVolMl) || columnBedVolMl <= 0 ||
      !Number.isFinite(maxLoadPct) || maxLoadPct <= 0 || maxLoadPct > 50) {
    return { ok: false, error: "Require sample/bed volumes > 0 mL and max load in (0, 50]%." };
  }
  const maxLoadMl = columnBedVolMl * (maxLoadPct / 100);
  const pctCapacityUsed = (sampleVolMl / columnBedVolMl) * 100;
  const withinSpec = sampleVolMl <= maxLoadMl;
  const chaseBufferMl = Math.max(0, maxLoadMl - sampleVolMl);
  if (![maxLoadMl, pctCapacityUsed, chaseBufferMl].every(Number.isFinite)) {
    return { ok: false, error: "Load quantities overflowed (volumes too disparate to represent)." };
  }

  const tableData: TableData = {
    columns: ["Desalting Sample Load", "Value"],
    rows: [
      ["Bed Volume / Max Load", `${columnBedVolMl.toFixed(1)} mL / ${maxLoadMl.toFixed(2)} mL (${maxLoadPct}%)`],
      ["Sample Load (% of Bed)", `${pctCapacityUsed.toFixed(1)}% (${withinSpec ? "OK" : "OVERLOAD"})`],
      ["Stacker / Chase Buffer", `${chaseBufferMl.toFixed(2)} mL`],
    ],
  };

  return finiteOk({ ok: true, sampleVolMl, maxLoadMl, pctCapacityUsed, chaseBufferMl, withinSpec, tableData });
}

export interface DilutionRecoveryResult {
  dilutionFactor: number;
  finalConcMgMl: number;
  tableData: TableData;
}

export function computeDilutionRecoveryFactor(input: {
  sampleVolMl: number;
  elutionVolMl: number;
  initialConcMgMl: number;
  recoveryPct?: number;
}): Result<DilutionRecoveryResult> {
  const sampleVolMl = input?.sampleVolMl;
  const elutionVolMl = input?.elutionVolMl;
  const initialConcMgMl = input?.initialConcMgMl;
  const recoveryPct = input?.recoveryPct ?? 95;
  if ([sampleVolMl, elutionVolMl, initialConcMgMl, recoveryPct].some((v) => !Number.isFinite(v)) ||
      sampleVolMl <= 0 || elutionVolMl <= 0 || initialConcMgMl <= 0 || recoveryPct <= 0 || recoveryPct > 100) {
    return { ok: false, error: "Require positive volumes/concentration and recovery in (0, 100]%." };
  }
  const dilutionFactor = elutionVolMl / sampleVolMl;
  const finalConcMgMl = initialConcMgMl * (recoveryPct / 100) * (sampleVolMl / elutionVolMl);
  if (!Number.isFinite(dilutionFactor) || !Number.isFinite(finalConcMgMl)) {
    return { ok: false, error: "Dilution quantities overflowed (volumes too disparate to represent)." };
  }

  const tableData: TableData = {
    columns: ["Elution Dilution & Recovery", "Value"],
    rows: [
      ["Dilution Factor (V_elute / V_in)", `${dilutionFactor.toFixed(2)}×`],
      ["Expected Eluate Concentration", `${finalConcMgMl.toFixed(3)} mg/mL (${recoveryPct}% rec.)`],
    ],
  };

  return finiteOk({ ok: true, dilutionFactor, finalConcMgMl, tableData });
}

export interface SaltRemovalResult {
  finalSaltMm: number;
  saltRemovedPct: number;
  logReduction: number;
  tableData: TableData;
}

export function computeBufferSaltRemoval(input: {
  initialSaltMm: number;
  saltRemovalPct?: number;
  passes?: number;
}): Result<SaltRemovalResult> {
  const initialSaltMm = input?.initialSaltMm;
  const saltRemovalPct = input?.saltRemovalPct ?? 95;
  const passes = input?.passes ?? 1;
  if (!Number.isFinite(initialSaltMm) || initialSaltMm <= 0 || !Number.isFinite(saltRemovalPct) ||
      saltRemovalPct <= 0 || saltRemovalPct >= 100 || !Number.isInteger(passes) || passes < 1 || passes > 10) {
    return { ok: false, error: "Require initial salt > 0 mM, removal % in (0, 100), and integer passes 1–10." };
  }
  const fracRemain = Math.pow(1 - saltRemovalPct / 100, passes);
  const finalSaltMm = initialSaltMm * fracRemain;
  const saltRemovedPct = (1 - fracRemain) * 100;
  // Log form: fracRemain underflows to 0 at high removal x passes,
  // which fabricated logReduction = Infinity.
  const logReduction = -passes * Math.log10(1 - saltRemovalPct / 100);
  if (!Number.isFinite(logReduction)) {
    return { ok: false, error: "Log reduction overflowed (removal too close to 100% to represent)." };
  }

  const tableData: TableData = {
    columns: ["Salt Removal", "Value"],
    rows: [
      ["Passes", `${passes} (${saltRemovalPct}%/pass)`],
      ["Residual Salt Concentration", `${finalSaltMm.toFixed(3)} mM`],
      ["Cumulative Salt Removed", `${saltRemovedPct.toFixed(3)}% (${logReduction.toFixed(2)} log₁₀)`],
    ],
  };

  return finiteOk({ ok: true, finalSaltMm, saltRemovedPct, logReduction, tableData });
}
