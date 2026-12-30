// MWCO spin ultrafiltration concentration, diafiltration exchange & cutoff sizing (Roadmap D4-218).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface FoldConcResult {
  foldFactor: number;
  finalConcMgMl: number;
  recoveredMassMg: number;
  tableData: TableData;
}

export function computeFoldConcentration(input: {
  initialVolMl: number;
  finalVolMl: number;
  initialConcMgMl: number;
  recoveryPct?: number;
}): Result<FoldConcResult> {
  const initialVolMl = input?.initialVolMl;
  const finalVolMl = input?.finalVolMl;
  const initialConcMgMl = input?.initialConcMgMl;
  const recoveryPct = input?.recoveryPct ?? 90;
  if ([initialVolMl, finalVolMl, initialConcMgMl, recoveryPct].some((v) => !Number.isFinite(v)) ||
      initialVolMl <= 0 || finalVolMl <= 0 || finalVolMl > initialVolMl || initialConcMgMl <= 0 ||
      recoveryPct <= 0 || recoveryPct > 100) {
    return { ok: false, error: "Require 0 < V_final <= V_init, C_init > 0, and recovery in (0, 100]%." };
  }
  const foldFactor = initialVolMl / finalVolMl;
  const recoveredMassMg = initialVolMl * initialConcMgMl * (recoveryPct / 100);
  const finalConcMgMl = recoveredMassMg / finalVolMl;
  if (![foldFactor, recoveredMassMg, finalConcMgMl].every(Number.isFinite)) {
    return { ok: false, error: "Concentration quantities overflowed (inputs too disparate to represent)." };
  }

  const tableData: TableData = {
    columns: ["MWCO Concentration", "Value"],
    rows: [
      ["Fold Concentration Factor", `${foldFactor.toFixed(2)}×`],
      ["Recovered Protein Mass", `${recoveredMassMg.toFixed(3)} mg (${recoveryPct.toFixed(0)}%)`],
      ["Predicted Final Concentration", `${finalConcMgMl.toFixed(3)} mg/mL`],
    ],
  };

  return finiteOk({ ok: true, foldFactor, finalConcMgMl, recoveredMassMg, tableData });
}

export interface DiafiltrationResult {
  saltRemainingPct: number;
  bufferExchangedPct: number;
  totalWashVolMl: number;
  tableData: TableData;
}

export function computeDiafiltrationExchange(input: {
  retentateVolMl: number;
  dilutionVolPerWashMl: number;
  nWashes: number;
}): Result<DiafiltrationResult> {
  const { retentateVolMl, dilutionVolPerWashMl, nWashes } = input ?? {};
  if (!Number.isFinite(retentateVolMl) || !Number.isFinite(dilutionVolPerWashMl) || !Number.isInteger(nWashes) ||
      retentateVolMl <= 0 || dilutionVolPerWashMl <= 0 || nWashes < 1 || nWashes > 50) {
    return { ok: false, error: "Require positive volumes and integer washes between 1 and 50." };
  }
  // 1/(1 + dil/ret), not ret/(ret+dil): the sum overflows to Infinity
  // for two huge-but-finite volumes, reporting 0% salt after one wash.
  const fracPerWash = 1 / (1 + dilutionVolPerWashMl / retentateVolMl);
  const saltRemainingPct = Math.pow(fracPerWash, nWashes) * 100;
  const bufferExchangedPct = 100 - saltRemainingPct;
  const totalWashVolMl = dilutionVolPerWashMl * nWashes;
  if (!Number.isFinite(totalWashVolMl)) {
    return { ok: false, error: "Total wash volume overflowed (inputs too large to represent)." };
  }

  const tableData: TableData = {
    columns: ["Diafiltration Exchange", "Value"],
    rows: [
      ["Wash Cycles", `${nWashes} (${totalWashVolMl.toFixed(2)} mL total wash)`],
      ["Buffer Exchanged (%)", `${bufferExchangedPct.toFixed(3)}%`],
      ["Residual Salt / Solute (%)", `${saltRemainingPct.toFixed(3)}%`],
    ],
  };

  return finiteOk({ ok: true, saltRemainingPct, bufferExchangedPct, totalWashVolMl, tableData });
}

export interface MwcoSizingResult {
  recommendedMaxMwcoKda: number;
  safetyFactor: number;
  // Null when even the smallest standard cartridge (3 kDa) exceeds the
  // recommended maximum — never silently recommend it anyway.
  standardFilterKda: number | null;
  tableData: TableData;
}

const STANDARD_MWCO = [3, 5, 10, 30, 50, 100, 300];

export function computeMwcoRetentionSizing(input: {
  proteinMwKda: number;
  safetyFactor?: number;
}): Result<MwcoSizingResult> {
  const proteinMwKda = input?.proteinMwKda;
  const safetyFactor = input?.safetyFactor ?? 3;
  if (!Number.isFinite(proteinMwKda) || proteinMwKda <= 0 || !Number.isFinite(safetyFactor) || safetyFactor < 1.5 || safetyFactor > 10) {
    return { ok: false, error: "Require protein MW > 0 kDa and safety factor in [1.5, 10]." };
  }
  const recommendedMaxMwcoKda = proteinMwKda / safetyFactor;
  const candidates = STANDARD_MWCO.filter((c) => c <= recommendedMaxMwcoKda);
  const standardFilterKda = candidates.length > 0 ? candidates[candidates.length - 1] : null;

  const tableData: TableData = {
    columns: ["MWCO Cutoff Sizing", "Value"],
    rows: [
      ["Target Protein MW", `${proteinMwKda.toFixed(1)} kDa`],
      ["Max Recommended MWCO", `${recommendedMaxMwcoKda.toFixed(1)} kDa (÷${safetyFactor})`],
      ["Nearest Standard Cartridge", standardFilterKda === null
        ? `None ≤ max (smallest standard 3 kDa exceeds ${recommendedMaxMwcoKda.toFixed(1)} kDa — retention not assured)`
        : `${standardFilterKda} kDa`],
    ],
  };

  return finiteOk({ ok: true, recommendedMaxMwcoKda, safetyFactor, standardFilterKda, tableData });
}
