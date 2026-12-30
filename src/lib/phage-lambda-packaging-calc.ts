// Bacteriophage lambda PFU titer, packaging efficiency & MOI lysate prep (Roadmap D4-252).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface LambdaPfuResult {
  pfuPerMl: number;
  tableData: TableData;
}

export function computeLambdaPfuTiter(input: {
  plaques: number;
  dilutionFactor: number; // e.g. 1e6 for 10^-6 dilution
  platedVolMl?: number;
}): Result<LambdaPfuResult> {
  const plaques = input?.plaques;
  const dilutionFactor = input?.dilutionFactor;
  const platedVolMl = input?.platedVolMl ?? 0.1;
  if (
    !Number.isFinite(plaques) || plaques < 0 || !Number.isInteger(plaques) ||
    !Number.isFinite(dilutionFactor) || dilutionFactor <= 0 ||
    !Number.isFinite(platedVolMl) || platedVolMl <= 0
  ) {
    return { ok: false, error: "Require plaques >= 0, dilution factor > 0, plated volume > 0 mL." };
  }
  const pfuPerMl = (plaques * dilutionFactor) / platedVolMl;

  const tableData: TableData = {
    columns: ["Lambda Phage Plaque Titer", "Value"],
    rows: [
      ["Plaques / Dilution / Volume", `${plaques} / ${dilutionFactor.toExponential(1)} / ${platedVolMl} mL`],
      ["Titer (PFU/mL)", pfuPerMl.toExponential(2)],
    ],
  };

  return finiteOk({ ok: true, pfuPerMl, tableData });
}

export interface LambdaPkgResult {
  pfuPerUg: number;
  tableData: TableData;
}

export function computeLambdaPackagingEfficiency(input: {
  totalPfu: number;
  dnaMassUg: number;
}): Result<LambdaPkgResult> {
  const { totalPfu, dnaMassUg } = input ?? {};
  if (!Number.isFinite(totalPfu) || totalPfu < 0 || !Number.isInteger(totalPfu) || !Number.isFinite(dnaMassUg) || dnaMassUg <= 0) {
    return { ok: false, error: "Require total PFU >= 0 and packaged DNA mass > 0 µg." };
  }
  const pfuPerUg = totalPfu / dnaMassUg;

  const tableData: TableData = {
    columns: ["Lambda Packaging Efficiency", "Value"],
    rows: [
      ["Efficiency (PFU/µg DNA)", pfuPerUg.toExponential(2)],
    ],
  };

  return finiteOk({ ok: true, pfuPerUg, tableData });
}

export interface LambdaMoiResult {
  phageNeeded: number;
  phageVolUl: number;
  tableData: TableData;
}

export function computeLambdaMoiLysatePrep(input: {
  hostCells: number;
  moi?: number;
  stockPfuPerMl: number;
}): Result<LambdaMoiResult> {
  const hostCells = input?.hostCells;
  const moi = input?.moi ?? 0.01;
  const stockPfuPerMl = input?.stockPfuPerMl;
  if (
    !Number.isFinite(hostCells) || hostCells <= 0 || !Number.isInteger(hostCells) ||
    !Number.isFinite(moi) || moi <= 0 ||
    !Number.isFinite(stockPfuPerMl) || stockPfuPerMl <= 0
  ) {
    return { ok: false, error: "Require host cells, MOI, and stock PFU/mL strictly > 0." };
  }
  const phageNeeded = hostCells * moi;
  const phageVolUl = (phageNeeded / stockPfuPerMl) * 1000;

  const tableData: TableData = {
    columns: ["Lambda Lysate MOI Setup", "Value"],
    rows: [
      [`Phage Particles (MOI ${moi})`, phageNeeded.toExponential(2)],
      ["Phage Stock Volume", `${phageVolUl.toFixed(2)} µL`],
    ],
  };

  return finiteOk({ ok: true, phageNeeded, phageVolUl, tableData });
}
