// T7 IVT mRNA Synthesis Master Mix, Cap:GTP Stoichiometry & A260 Yield (Roadmap D4-136).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface IvtMasterMixResult {
  bufferUl: number;
  rntpUl: number;
  t7PolUl: number;
  rnaseInhUl: number;
  templateUl: number;
  waterUl: number;
  scaleFactor: number;
  tableData: TableData;
}

export function computeT7IvtMastermix(input: {
  reactionVolUl: number;
  templateMassNg: number;
  templateConcNgUl: number;
  replicates?: number;
  overagePct?: number;
}): Result<IvtMasterMixResult> {
  const { reactionVolUl, templateMassNg, templateConcNgUl } = input ?? {};
  const reps = input?.replicates ?? 1;
  const overage = input?.overagePct ?? 10;
  if ([reactionVolUl, templateMassNg, templateConcNgUl, reps, overage].some((v) => !Number.isFinite(v)) || reactionVolUl <= 0 || templateMassNg <= 0 || templateConcNgUl <= 0 || reps < 1 || overage < 0) {
    return { ok: false, error: "Require positive volume, template mass/conc, replicates >= 1, overage >= 0." };
  }
  const bufferUl = reactionVolUl * 0.1;
  const rntpUl = reactionVolUl * 0.2;
  const t7PolUl = reactionVolUl * 0.1;
  const rnaseInhUl = reactionVolUl * 0.05;
  const templateUl = templateMassNg / templateConcNgUl;
  const waterUl = reactionVolUl - bufferUl - rntpUl - t7PolUl - rnaseInhUl - templateUl;
  if (waterUl < 0) return { ok: false, error: `Reagent volumes exceed ${reactionVolUl} µL IVT reaction.` };
  const scaleFactor = Math.floor(reps) * (1 + overage / 100);
  const tableData: TableData = {
    columns: ["Component", "Per Rxn (µL)", `Mix (×${scaleFactor.toFixed(2)})`],
    rows: [
      ["10× T7 Reaction Buffer", bufferUl.toFixed(2), (bufferUl * scaleFactor).toFixed(2)],
      ["rNTP Mix", rntpUl.toFixed(2), (rntpUl * scaleFactor).toFixed(2)],
      ["T7 RNA Polymerase", t7PolUl.toFixed(2), (t7PolUl * scaleFactor).toFixed(2)],
      ["RNase Inhibitor", rnaseInhUl.toFixed(2), (rnaseInhUl * scaleFactor).toFixed(2)],
      ["Linearized DNA template", templateUl.toFixed(2), (templateUl * scaleFactor).toFixed(2)],
      ["Nuclease-free H2O", waterUl.toFixed(2), (waterUl * scaleFactor).toFixed(2)],
    ],
  };
  return { ok: true, bufferUl, rntpUl, t7PolUl, rnaseInhUl, templateUl, waterUl, scaleFactor, tableData };
}

export interface CapGtpStoichResult {
  capVolUl: number;
  gtpVolUl: number;
  predictedCappingPct: number;
  tableData: TableData;
}

export function computeCapGtpStoich(input: {
  capToGtpRatio: number;
  gtpFinalMm: number;
  reactionVolUl: number;
  capStockMm: number;
  gtpStockMm?: number;
}): Result<CapGtpStoichResult> {
  const { capToGtpRatio, gtpFinalMm, reactionVolUl, capStockMm } = input ?? {};
  const gtpStockMm = input?.gtpStockMm ?? 100;
  if ([capToGtpRatio, gtpFinalMm, reactionVolUl, capStockMm, gtpStockMm].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "All cap stoichiometry inputs must be positive finite numbers." };
  }
  const capFinalMm = gtpFinalMm * capToGtpRatio;
  const capVolUl = (capFinalMm * reactionVolUl) / capStockMm;
  const gtpVolUl = (gtpFinalMm * reactionVolUl) / gtpStockMm;
  const predictedCappingPct = (capToGtpRatio / (capToGtpRatio + 1)) * 100;
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      [`Cap analog (${capToGtpRatio}:1)`, `${capVolUl.toFixed(2)} µL (${capFinalMm.toFixed(1)} mM final)`],
      ["GTP", `${gtpVolUl.toFixed(2)} µL (${gtpFinalMm.toFixed(1)} mM final)`],
      ["Theoretical capping %", `${predictedCappingPct.toFixed(1)}%`],
    ],
  };
  return { ok: true, capVolUl, gtpVolUl, predictedCappingPct, tableData };
}

export interface MrnaA260Result {
  concNgUl: number;
  totalYieldUg: number;
  mwKda: number;
  molarityUm: number;
  tableData: TableData;
}

export function computeMrnaA260Yield(input: {
  a260: number;
  dilutionFactor: number;
  elutionVolUl: number;
  lengthNt: number;
}): Result<MrnaA260Result> {
  const { a260, dilutionFactor, elutionVolUl, lengthNt } = input ?? {};
  if ([a260, dilutionFactor, elutionVolUl, lengthNt].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "A260, dilution, elution volume, and nt length must be positive." };
  }
  const concNgUl = a260 * 40 * dilutionFactor;
  const totalYieldUg = (concNgUl * elutionVolUl) / 1000;
  const mwDa = 320.5 * lengthNt + 159;
  const molarityUm = (concNgUl * 1000) / mwDa;
  const tableData: TableData = {
    columns: ["mRNA Yield Metric", "Value"],
    rows: [
      ["Concentration (ng/µL)", concNgUl.toFixed(1)],
      ["Total yield (µg)", totalYieldUg.toFixed(2)],
      ["Est. MW (kDa)", (mwDa / 1000).toFixed(1)],
      ["Molarity (µM)", molarityUm.toFixed(3)],
    ],
  };
  return { ok: true, concNgUl, totalYieldUg, mwKda: mwDa / 1000, molarityUm, tableData };
}
