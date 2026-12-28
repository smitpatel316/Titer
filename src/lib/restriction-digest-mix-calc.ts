// Restriction Digest Master Mix, Glycerol Star-Activity & Fragment Molar Ends (Roadmap D4-122).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface DigestMasterMixResult {
  dnaVolUl: number;
  enz1VolUl: number;
  enz2VolUl: number;
  bufferVolUl: number;
  waterVolUl: number;
  totalScaleFactor: number;
  tableData: TableData;
}

export function computeDigestMasterMix(input: {
  dnaMassNg: number;
  dnaConcNgUl: number;
  enzyme1Units: number;
  enzyme1StockUUl: number;
  enzyme2Units?: number;
  enzyme2StockUUl?: number;
  reactionVolUl: number;
  replicates?: number;
  overagePct?: number;
}): Result<DigestMasterMixResult> {
  const { dnaMassNg, dnaConcNgUl, enzyme1Units, enzyme1StockUUl, reactionVolUl } = input ?? {};
  const enzyme2Units = input?.enzyme2Units ?? 0;
  const enzyme2StockUUl = input?.enzyme2StockUUl ?? 10;
  const replicates = input?.replicates ?? 1;
  const overagePct = input?.overagePct ?? 10;
  if ([dnaMassNg, dnaConcNgUl, enzyme1Units, enzyme1StockUUl, enzyme2Units, enzyme2StockUUl, reactionVolUl, replicates, overagePct].some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All digest inputs must be finite." };
  }
  if (dnaMassNg <= 0 || dnaConcNgUl <= 0 || enzyme1Units <= 0 || enzyme1StockUUl <= 0 || enzyme2Units < 0 || enzyme2StockUUl <= 0 || reactionVolUl <= 0 || replicates < 1 || overagePct < 0) {
    return { ok: false, error: "Check positive volumes, units, and concentrations." };
  }
  const dnaVolUl = dnaMassNg / dnaConcNgUl;
  const enz1VolUl = enzyme1Units / enzyme1StockUUl;
  const enz2VolUl = enzyme2Units > 0 ? enzyme2Units / enzyme2StockUUl : 0;
  const bufferVolUl = reactionVolUl / 10;
  const waterVolUl = reactionVolUl - dnaVolUl - enz1VolUl - enz2VolUl - bufferVolUl;
  if (waterVolUl < 0) {
    return { ok: false, error: `Component volumes exceed ${reactionVolUl} µL reaction volume.` };
  }
  const totalScaleFactor = Math.floor(replicates) * (1 + overagePct / 100);
  const tableData: TableData = {
    columns: ["Reagent", "Per Rxn (µL)", `Master Mix (×${totalScaleFactor.toFixed(2)})`],
    rows: [
      ["DNA template", dnaVolUl.toFixed(2), (dnaVolUl * totalScaleFactor).toFixed(2)],
      ["Enzyme 1", enz1VolUl.toFixed(2), (enz1VolUl * totalScaleFactor).toFixed(2)],
      ...(enz2VolUl > 0 ? [["Enzyme 2", enz2VolUl.toFixed(2), (enz2VolUl * totalScaleFactor).toFixed(2)]] : []),
      ["10× CutSmart/Buffer", bufferVolUl.toFixed(2), (bufferVolUl * totalScaleFactor).toFixed(2)],
      ["Nuclease-free H2O", waterVolUl.toFixed(2), (waterVolUl * totalScaleFactor).toFixed(2)],
    ],
  };
  return { ok: true, dnaVolUl, enz1VolUl, enz2VolUl, bufferVolUl, waterVolUl, totalScaleFactor, tableData };
}

export interface GlycerolStarCheckResult {
  totalEnzymeVolUl: number;
  finalGlycerolPct: number;
  safe: boolean;
  minSafeReactionVolUl: number;
  tableData: TableData;
}

export function computeGlycerolStarCheck(input: {
  enzyme1VolUl: number;
  enzyme2VolUl?: number;
  reactionVolUl: number;
  stockGlycerolPct?: number;
}): Result<GlycerolStarCheckResult> {
  const enzyme1VolUl = input?.enzyme1VolUl;
  const enzyme2VolUl = input?.enzyme2VolUl ?? 0;
  const reactionVolUl = input?.reactionVolUl;
  const stockGlycerolPct = input?.stockGlycerolPct ?? 50;
  if ([enzyme1VolUl, enzyme2VolUl, reactionVolUl, stockGlycerolPct].some((v) => !Number.isFinite(v)) || enzyme1VolUl < 0 || enzyme2VolUl < 0 || reactionVolUl <= 0 || stockGlycerolPct <= 0 || stockGlycerolPct > 100) {
    return { ok: false, error: "Provide valid finite enzyme volumes and stock glycerol %." };
  }
  const totalEnzymeVolUl = enzyme1VolUl + enzyme2VolUl;
  const finalGlycerolPct = (totalEnzymeVolUl / reactionVolUl) * stockGlycerolPct;
  const safe = finalGlycerolPct <= 5;
  const minSafeReactionVolUl = (totalEnzymeVolUl * stockGlycerolPct) / 5;
  const tableData: TableData = {
    columns: ["Check", "Value"],
    rows: [
      ["Total enzyme volume", `${totalEnzymeVolUl.toFixed(2)} µL`],
      ["Final glycerol %", `${finalGlycerolPct.toFixed(2)}%`],
      ["Star-activity risk", safe ? "SAFE (<= 5%)" : "RISK (> 5%)"],
      ["Min safe rxn volume", `${minSafeReactionVolUl.toFixed(1)} µL`],
    ],
  };
  return { ok: true, totalEnzymeVolUl, finalGlycerolPct, safe, minSafeReactionVolUl, tableData };
}

export interface FragmentPmolEndsResult {
  vectorPmolEnds: number;
  insertPmolEndsNeeded: number;
  insertMassNgNeeded: number;
  tableData: TableData;
}

export function computeFragmentPmolEnds(input: {
  vectorMassNg: number;
  vectorBp: number;
  insertBp: number;
  molarRatio: number;
}): Result<FragmentPmolEndsResult> {
  const { vectorMassNg, vectorBp, insertBp, molarRatio } = input ?? {};
  if ([vectorMassNg, vectorBp, insertBp, molarRatio].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Vector/insert bp, mass, and molar ratio must be positive finite numbers." };
  }
  const vectorPmolEnds = (2 * vectorMassNg) / (660 * vectorBp) * 1000;
  const insertPmolEndsNeeded = vectorPmolEnds * molarRatio;
  const insertMassNgNeeded = (insertPmolEndsNeeded * 660 * insertBp) / 2000;
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Vector ends (pmol)", vectorPmolEnds.toFixed(4)],
      ["Target insert ends (pmol)", insertPmolEndsNeeded.toFixed(4)],
      ["Insert mass needed (ng)", insertMassNgNeeded.toFixed(2)],
    ],
  };
  return { ok: true, vectorPmolEnds, insertPmolEndsNeeded, insertMassNgNeeded, tableData };
}
