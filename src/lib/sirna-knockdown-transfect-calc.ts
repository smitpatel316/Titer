// siRNA Knockdown Transfection Stock, Lipid Ratio & ddCt % Knockdown (Roadmap D4-206).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface SirnaStockResult {
  totalSirnaPmol: number;
  stockVolUl: number;
  tableData: TableData;
}

export function computeSirnaStockNmMix(input: {
  finalNm: number;
  wellVolMl: number;
  wells: number;
  stockUm?: number;
  overagePct?: number;
}): Result<SirnaStockResult> {
  const { finalNm, wellVolMl, wells } = input ?? {};
  const stockUm = input?.stockUm ?? 10;
  const overagePct = input?.overagePct ?? 10;
  if ([finalNm, wellVolMl, wells, stockUm, overagePct].some((v) => !Number.isFinite(v)) ||
      finalNm <= 0 || wellVolMl <= 0 || !Number.isInteger(wells) || wells < 1 || stockUm <= 0 || overagePct < 0) {
    return { ok: false, error: "Require positive concentration/volume/stock, wells >= 1, overage >= 0%." };
  }
  const totalVolMl = wellVolMl * wells * (1 + overagePct / 100);
  // finalNm (nmol/L) * totalVolMl (1e-3 L) = pmol
  const totalSirnaPmol = finalNm * totalVolMl;
  // stockUm = pmol / uL
  const stockVolUl = totalSirnaPmol / stockUm;
  if (!Number.isFinite(totalSirnaPmol) || !Number.isFinite(stockVolUl)) {
    return { ok: false, error: "siRNA mix overflowed to a non-finite value; rescale the inputs." };
  }
  if (stockVolUl > totalVolMl * 1000) {
    return { ok: false, error: `Stock (${stockUm} µM) is more dilute than the final concentration (${finalNm} nM): required stock volume exceeds the total mix volume.` };
  }
  const tableData: TableData = {
    columns: ["siRNA Master Mix", "Value"],
    rows: [
      [`Total volume (${wells} wells + ${overagePct}%)`, `${totalVolMl.toFixed(2)} mL`],
      ["Total siRNA required", `${totalSirnaPmol.toFixed(1)} pmol`],
      [`Stock volume (${stockUm} µM)`, `${stockVolUl.toFixed(2)} µL`],
    ],
  };
  return finiteOk({ ok: true, totalSirnaPmol, stockVolUl, tableData });
}

export interface LipidRnaResult {
  lipidUl: number;
  optiMemUl: number;
  tableData: TableData;
}

export function computeLipidRnaRatioPrep(input: {
  sirnaPmol: number;
  lipidUlPerPmol?: number;
  wells: number;
  optiMemPerWellUl?: number;
}): Result<LipidRnaResult> {
  const { sirnaPmol, wells } = input ?? {};
  const lipidPerPmol = input?.lipidUlPerPmol ?? 0.3;
  const optiMemPerWell = input?.optiMemPerWellUl ?? 100;
  if ([sirnaPmol, lipidPerPmol, wells, optiMemPerWell].some((v) => !Number.isFinite(v)) ||
      sirnaPmol <= 0 || lipidPerPmol <= 0 || !Number.isInteger(wells) || wells < 1 || optiMemPerWell <= 0) {
    return { ok: false, error: "All lipid-RNA complex inputs must be positive (wells >= 1)." };
  }
  const lipidUl = sirnaPmol * lipidPerPmol * wells;
  const optiMemUl = optiMemPerWell * wells;
  const tableData: TableData = {
    columns: ["Lipid-siRNA Complex Prep", "Volume (µL)"],
    rows: [
      ["Transfection reagent", lipidUl.toFixed(2)],
      ["Serum-free Opti-MEM", optiMemUl.toFixed(1)],
    ],
  };
  return finiteOk({ ok: true, lipidUl, optiMemUl, tableData });
}

export interface KnockdownDdctResult {
  ddCt: number;
  residualFrac: number;
  knockdownPct: number;
  tableData: TableData;
}

export function computeKnockdownPctDdct(input: {
  dCtTreated: number;
  dCtControl: number;
}): Result<KnockdownDdctResult> {
  const { dCtTreated, dCtControl } = input ?? {};
  if (!Number.isFinite(dCtTreated) || !Number.isFinite(dCtControl)) {
    return { ok: false, error: "ΔCt values must be finite numbers." };
  }
  const ddCt = dCtTreated - dCtControl;
  if (Math.abs(ddCt) > 60) {
    return { ok: false, error: "ΔΔCt magnitude over 60 cycles is not a real qPCR result (check for swapped treated/control ΔCt)." };
  }
  const residualFrac = Math.pow(2, -ddCt);
  const knockdownPct = (1 - residualFrac) * 100;
  if (!Number.isFinite(residualFrac) || !Number.isFinite(knockdownPct)) {
    return { ok: false, error: "ΔΔCt is too extreme: residual transcript overflowed (check for swapped treated/control ΔCt)." };
  }
  const tableData: TableData = {
    columns: ["siRNA Knockdown (ΔΔCt)", "Value"],
    rows: [
      ["ΔΔCt (treated − control)", ddCt.toFixed(2)],
      ["Residual transcript", `${(residualFrac * 100).toFixed(1)}%`],
      ["Knockdown %", `${knockdownPct.toFixed(1)}%`],
    ],
  };
  return finiteOk({ ok: true, ddCt, residualFrac, knockdownPct, tableData });
}
