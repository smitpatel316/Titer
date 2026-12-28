// AAV vector genome titer, capsid dose volume and empty/full fraction
// (Roadmap D4-154).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface GenomeTiterResult {
  vgPerMl: number;
  tableData: TableData;
}

export function computeAavGenomeTiter(input: {
  copiesPerUl: number;
  dilutionFactor: number;
}): Result<GenomeTiterResult> {
  const { copiesPerUl, dilutionFactor } = input ?? ({} as never);
  if ([copiesPerUl, dilutionFactor].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Copies/uL and dilution factor must be positive." };
  }
  const vgPerMl = copiesPerUl * 1000 * dilutionFactor;
  const tableData: TableData = {
    columns: ["AAV genome titer", "Value"],
    rows: [
      ["Vector genomes", `${vgPerMl.toExponential(3)} vg/mL`],
      ["Dilution factor applied", `${dilutionFactor}x`],
    ],
  };
  if (![vgPerMl].every(Number.isFinite)) return { ok: false, error: "Result is not finite; check input magnitudes." }; // sweep186 lane D
  return { ok: true, vgPerMl, tableData };
}

export interface CapsidDoseResult {
  totalVg: number;
  volumeMl: number;
  tableData: TableData;
}

export function computeAavCapsidDose(input: {
  doseVgPerKg: number;
  weightKg: number;
  titerVgPerMl: number;
}): Result<CapsidDoseResult> {
  const { doseVgPerKg, weightKg, titerVgPerMl } = input ?? ({} as never);
  if ([doseVgPerKg, weightKg, titerVgPerMl].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Dose, weight and titer must be positive." };
  }
  const totalVg = doseVgPerKg * weightKg;
  const volumeMl = totalVg / titerVgPerMl;
  const tableData: TableData = {
    columns: ["AAV dose volume", "Value"],
    rows: [
      ["Total vector genomes", `${totalVg.toExponential(3)} vg`],
      ["Volume to administer", `${volumeMl.toFixed(3)} mL`],
    ],
  };
  if (![totalVg, volumeMl].every(Number.isFinite)) return { ok: false, error: "Result is not finite; check input magnitudes." }; // sweep186 lane D
  return { ok: true, totalVg, volumeMl, tableData };
}

export interface EmptyFullResult {
  fullPct: number;
  emptyPct: number;
  totalCapsidLoad: number;
  tableData: TableData;
}

export function computeAavEmptyFull(input: {
  vgPerMl: number;
  capsidsPerMl: number;
}): Result<EmptyFullResult> {
  const { vgPerMl, capsidsPerMl } = input ?? ({} as never);
  if ([vgPerMl, capsidsPerMl].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Genome and capsid titers must be positive." };
  }
  if (vgPerMl > capsidsPerMl) {
    return { ok: false, error: "Genome titer cannot exceed total capsid titer; check assays/dilutions." };
  }
  const fullPct = (vgPerMl / capsidsPerMl) * 100;
  const emptyPct = 100 - fullPct;
  const tableData: TableData = {
    columns: ["AAV empty/full", "Value"],
    rows: [
      ["Full (genome-containing) capsids", `${fullPct.toFixed(1)}%`],
      ["Empty capsids", `${emptyPct.toFixed(1)}%`],
      ["Total capsid load", `${capsidsPerMl.toExponential(3)} cp/mL`],
    ],
  };
  if (![fullPct, emptyPct].every(Number.isFinite)) return { ok: false, error: "Result is not finite; check input magnitudes." }; // sweep186 lane D
  return { ok: true, fullPct, emptyPct, totalCapsidLoad: capsidsPerMl, tableData };
}
