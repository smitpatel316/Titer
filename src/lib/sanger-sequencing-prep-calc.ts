// Sanger Sequencing Prep, BigDye Dilution & Read Coverage Planner (Roadmap D4-130).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface SangerPremixResult {
  recommendedTemplateNg: number;
  templateVolUl: number;
  primerVolUl: number;
  waterVolUl: number;
  tableData: TableData;
}

export function computeSangerPremix(input: {
  templateType: "plasmid" | "pcr";
  ampliconOrPlasmidBp: number;
  templateConcNgUl: number;
  primerStockUm: number;
  primerPmol?: number;
  totalPremixVolUl?: number;
}): Result<SangerPremixResult> {
  const { templateType, ampliconOrPlasmidBp, templateConcNgUl, primerStockUm } = input ?? {};
  if (templateType !== "plasmid" && templateType !== "pcr") {
    return { ok: false, error: 'templateType must be "plasmid" or "pcr".' };
  }
  const primerPmol = input?.primerPmol ?? 5;
  const totalVol = input?.totalPremixVolUl ?? 12;
  if ([ampliconOrPlasmidBp, templateConcNgUl, primerStockUm, primerPmol, totalVol].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "All Sanger prep inputs must be positive finite numbers." };
  }
  const recommendedTemplateNg = templateType === "plasmid"
    ? Math.max(150, Math.min(800, ampliconOrPlasmidBp * 0.08))
    : Math.max(5, Math.min(100, ampliconOrPlasmidBp * 0.02));
  const templateVolUl = recommendedTemplateNg / templateConcNgUl;
  const primerVolUl = primerPmol / primerStockUm;
  const waterVolUl = totalVol - templateVolUl - primerVolUl;
  if (waterVolUl < 0) return { ok: false, error: `Template + primer volumes exceed ${totalVol} µL total premix.` };
  const tableData: TableData = {
    columns: ["Reagent", "Amount"],
    rows: [
      [`DNA (${templateType}, ${ampliconOrPlasmidBp} bp)`, `${recommendedTemplateNg.toFixed(1)} ng (${templateVolUl.toFixed(2)} µL)`],
      ["Sequencing primer", `${primerPmol.toFixed(1)} pmol (${primerVolUl.toFixed(2)} µL)`],
      ["Nuclease-free H2O", `${waterVolUl.toFixed(2)} µL`],
    ],
  };
  return { ok: true, recommendedTemplateNg, templateVolUl, primerVolUl, waterVolUl, tableData };
}

export interface BigDyeDilutionResult {
  bigDyeUl: number;
  seqBufferUl: number;
  waterUl: number;
  effectiveFactor: number;
  tableData: TableData;
}

export function computeBigDyeDilution(input: {
  reactions: number;
  bigDyeUlPerRxn?: number;
  reactionVolUl?: number;
  overagePct?: number;
}): Result<BigDyeDilutionResult> {
  const rxns = input?.reactions;
  const bd = input?.bigDyeUlPerRxn ?? 0.5;
  const vol = input?.reactionVolUl ?? 10;
  const overage = input?.overagePct ?? 10;
  if ([rxns, bd, vol, overage].some((v) => !Number.isFinite(v)) || rxns < 1 || bd <= 0 || vol <= 0 || overage < 0) {
    return { ok: false, error: "Require reactions >= 1, positive volumes, and overage >= 0." };
  }
  const effectiveFactor = Math.floor(rxns) * (1 + overage / 100);
  const bigDyeUl = bd * effectiveFactor;
  const seqBufferUl = (vol * 0.2 - bd * 0.2) * effectiveFactor;
  const waterPerRxn = vol * 0.5 - bd - (vol * 0.2 - bd * 0.2);
  if (waterPerRxn < 0) return { ok: false, error: "BigDye volume too large for the reaction volume (water balance negative)." };
  const waterUl = waterPerRxn * effectiveFactor;
  const tableData: TableData = {
    columns: ["BigDye Master Mix", "Total (µL)"],
    rows: [
      ["BigDye v3.1 Ready Reaction", bigDyeUl.toFixed(2)],
      ["5× Sequencing Buffer", seqBufferUl.toFixed(2)],
      ["Water (balance)", waterUl.toFixed(2)],
    ],
  };
  return { ok: true, bigDyeUl, seqBufferUl, waterUl, effectiveFactor, tableData };
}

export interface SangerTilingResult {
  primersNeeded: number;
  avgOverlapBp: number;
  tableData: TableData;
}

export function computeSangerTilingCoverage(input: {
  regionBp: number;
  usableReadBp?: number;
  overlapBp?: number;
}): Result<SangerTilingResult> {
  const regionBp = input?.regionBp;
  const usable = input?.usableReadBp ?? 750;
  const overlap = input?.overlapBp ?? 150;
  if ([regionBp, usable, overlap].some((v) => !Number.isFinite(v)) || regionBp <= 0 || usable <= overlap || overlap < 0) {
    return { ok: false, error: "Require regionBp > 0 and usableReadBp > overlapBp >= 0." };
  }
  const step = usable - overlap;
  const primersNeeded = regionBp <= usable ? 1 : 1 + Math.ceil((regionBp - usable) / step);
  const tableData: TableData = {
    columns: ["Tiling Plan", "Value"],
    rows: [
      ["Target region (bp)", String(regionBp)],
      ["Step size (read − overlap)", `${step} bp`],
      ["Primers needed (1× strand)", String(primersNeeded)],
    ],
  };
  return { ok: true, primersNeeded, avgOverlapBp: overlap, tableData };
}
