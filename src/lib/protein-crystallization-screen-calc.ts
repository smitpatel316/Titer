// Protein crystallization screen planning: sitting-drop equilibration,
// reservoir dilution series and cryoprotectant addition (Roadmap D4-153).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface DropEquilibrationResult {
  initialProteinMgMl: number;
  equilibratedProteinMgMl: number;
  concentrationFactor: number;
  tableData: TableData;
}

export function computeDropEquilibration(input: {
  proteinStockMgMl: number;
  proteinVolUl: number;
  reservoirVolUl: number;
}): Result<DropEquilibrationResult> {
  const { proteinStockMgMl, proteinVolUl, reservoirVolUl } = input ?? ({} as never);
  if ([proteinStockMgMl, proteinVolUl, reservoirVolUl].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Protein stock and drop volumes must be positive." };
  }
  const dropVol = proteinVolUl + reservoirVolUl;
  const initialProteinMgMl = (proteinStockMgMl * proteinVolUl) / dropVol;
  // Vapour diffusion: drop equilibrates toward reservoir precipitant, so
  // water leaves until precipitant matches; protein concentrates by the
  // ratio dropVol / reservoirVolUl (precipitant-free protein side model).
  const concentrationFactor = dropVol / reservoirVolUl;
  const equilibratedProteinMgMl = initialProteinMgMl * concentrationFactor;
  const tableData: TableData = {
    columns: ["Sitting-drop equilibration", "Value"],
    rows: [
      ["Initial protein in drop", `${initialProteinMgMl.toFixed(2)} mg/mL`],
      ["Equilibrated protein (model)", `${equilibratedProteinMgMl.toFixed(2)} mg/mL`],
      ["Concentration factor", `${concentrationFactor.toFixed(2)}x`],
    ],
  };
  if (![initialProteinMgMl, equilibratedProteinMgMl, concentrationFactor].every(Number.isFinite)) return { ok: false, error: "Result is not finite; check input magnitudes." }; // sweep186 lane D
  return { ok: true, initialProteinMgMl, equilibratedProteinMgMl, concentrationFactor, tableData };
}

export interface ReservoirDilutionResult {
  stockVolUl: number;
  bufferVolUl: number;
  tableData: TableData;
}

export function computeReservoirDilution(input: {
  stockPct: number;
  targetPct: number;
  finalVolUl: number;
}): Result<ReservoirDilutionResult> {
  const { stockPct, targetPct, finalVolUl } = input ?? ({} as never);
  if ([stockPct, targetPct, finalVolUl].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Stock %, target % and final volume must be positive." };
  }
  if (stockPct > 100 || targetPct > 100) return { ok: false, error: "Stock % and target % cannot exceed 100%." };
  if (targetPct > stockPct) return { ok: false, error: "Target % cannot exceed the stock %." };
  const stockVolUl = (targetPct / stockPct) * finalVolUl;
  const bufferVolUl = finalVolUl - stockVolUl;
  const tableData: TableData = {
    columns: ["Reservoir dilution", "Value"],
    rows: [
      [`${stockPct}% stock volume`, `${stockVolUl.toFixed(1)} uL`],
      ["Buffer / water volume", `${bufferVolUl.toFixed(1)} uL`],
      ["Final reservoir", `${targetPct}% in ${finalVolUl} uL`],
    ],
  };
  if (![stockVolUl, bufferVolUl].every(Number.isFinite)) return { ok: false, error: "Result is not finite; check input magnitudes." }; // sweep186 lane D
  return { ok: true, stockVolUl, bufferVolUl, tableData };
}

export interface CryoprotectantResult {
  cryoVolUl: number;
  finalVolUl: number;
  tableData: TableData;
}

export function computeCryoprotectantAddition(input: {
  dropVolUl: number;
  targetPct: number;
  stockPct?: number;
}): Result<CryoprotectantResult> {
  const { dropVolUl, targetPct } = input ?? ({} as never);
  const stockPct = input?.stockPct ?? 50;
  if ([dropVolUl, targetPct, stockPct].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Drop volume, target % and stock % must be positive." };
  }
  if (stockPct > 100 || targetPct > 100) return { ok: false, error: "Stock % and target % cannot exceed 100%." };
  if (targetPct >= stockPct) return { ok: false, error: "Target % must be below the cryoprotectant stock %." };
  // Solve stockPct * x / (drop + x) = targetPct.
  const cryoVolUl = (targetPct * dropVolUl) / (stockPct - targetPct);
  const finalVolUl = dropVolUl + cryoVolUl;
  const tableData: TableData = {
    columns: ["Cryoprotectant addition", "Value"],
    rows: [
      [`${stockPct}% stock to add`, `${cryoVolUl.toFixed(2)} uL`],
      ["Final drop volume", `${finalVolUl.toFixed(2)} uL`],
      ["Final cryoprotectant", `${targetPct}% v/v`],
    ],
  };
  if (![cryoVolUl, finalVolUl].every(Number.isFinite)) return { ok: false, error: "Result is not finite; check input magnitudes." }; // sweep186 lane D
  return { ok: true, cryoVolUl, finalVolUl, tableData };
}
