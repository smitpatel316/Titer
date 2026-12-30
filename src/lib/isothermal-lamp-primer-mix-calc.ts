// Isothermal LAMP 6-primer mastermix, Bst reaction setup & colorimetric LOD (Roadmap D4-240).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface LampPrimerResult {
  fipBipUl: number;
  f3B3Ul: number;
  loopUl: number;
  waterUl: number;
  tableData: TableData;
}

export function computeLampPrimerMastermix(input: {
  nReactions: number;
  totalMixVolPerRxnUl?: number;
  overagePct?: number;
}): Result<LampPrimerResult> {
  const nReactions = input?.nReactions;
  const volPerRxn = input?.totalMixVolPerRxnUl ?? 2.5; // 10x primer mix for 25 uL rxn
  const overagePct = input?.overagePct ?? 10;
  if (
    !Number.isFinite(nReactions) || nReactions < 1 || !Number.isInteger(nReactions) ||
    !Number.isFinite(volPerRxn) || volPerRxn <= 0 ||
    !Number.isFinite(overagePct) || overagePct < 0 || overagePct > 50
  ) {
    return { ok: false, error: "Require integer reactions >= 1, primer mix vol > 0 µL, overage in [0, 50]%." };
  }
  const scale = nReactions * (1 + overagePct / 100);
  // Standard 10x mix in 2.5 µL per 25 µL rxn: 16 µM FIP/BIP (0.4 µL of 100 µM each), 2 µM F3/B3 (0.05 µL each), 4 µM LF/LB (0.1 µL each)
  const ratio = volPerRxn / 2.5;
  const fipBipUl = 0.4 * ratio * scale; // each of FIP & BIP
  const f3B3Ul = 0.05 * ratio * scale; // each of F3 & B3
  const loopUl = 0.1 * ratio * scale; // each of LF & LB
  const totalVol = volPerRxn * scale;
  const waterUl = totalVol - 2 * (fipBipUl + f3B3Ul + loopUl);
  if (![fipBipUl, f3B3Ul, loopUl, waterUl].every(Number.isFinite)) {
    return { ok: false, error: "Inputs are too extreme to represent the primer mix (overflow)." };
  }
  if (waterUl < 0) {
    return { ok: false, error: "Primer stock volumes exceed total primer mix volume." };
  }

  const tableData: TableData = {
    columns: ["LAMP 10× Primer Mastermix (100 µM stocks)", "Volume (µL)"],
    rows: [
      ["FIP / BIP (each)", fipBipUl.toFixed(2)],
      ["F3 / B3 (each)", f3B3Ul.toFixed(2)],
      ["LF / LB (each)", loopUl.toFixed(2)],
      ["Nuclease-Free Water", waterUl.toFixed(2)],
    ],
  };

  return finiteOk({ ok: true, fipBipUl, f3B3Ul, loopUl, waterUl, tableData });
}

export interface LampBstResult {
  mastermix2xUl: number;
  primer10xUl: number;
  waterUl: number;
  totalUl: number;
  tableData: TableData;
}

export function computeLampBstReactionSetup(input: {
  nReactions: number;
  rxnVolUl?: number;
  templateUl?: number;
  overagePct?: number;
}): Result<LampBstResult> {
  const nReactions = input?.nReactions;
  const rxnVolUl = input?.rxnVolUl ?? 25;
  const templateUl = input?.templateUl ?? 2;
  const overagePct = input?.overagePct ?? 10;
  if (
    !Number.isFinite(nReactions) || nReactions < 1 || !Number.isInteger(nReactions) ||
    !Number.isFinite(rxnVolUl) || rxnVolUl <= 0 ||
    !Number.isFinite(templateUl) || templateUl <= 0 || templateUl >= rxnVolUl * 0.4 ||
    !Number.isFinite(overagePct) || overagePct < 0 || overagePct > 50
  ) {
    return { ok: false, error: "Require integer reactions >= 1, template < 40% rxn vol, overage in [0, 50]%." };
  }
  const scale = nReactions * (1 + overagePct / 100);
  const mastermix2xUl = (rxnVolUl / 2) * scale;
  const primer10xUl = (rxnVolUl / 10) * scale;
  const waterUl = (rxnVolUl - rxnVolUl / 2 - rxnVolUl / 10 - templateUl) * scale;
  const totalUl = rxnVolUl * scale;
  if (![mastermix2xUl, primer10xUl, waterUl, totalUl].every(Number.isFinite)) {
    return { ok: false, error: "Inputs are too extreme to represent the reaction setup (overflow)." };
  }

  const tableData: TableData = {
    columns: [`LAMP Bst Setup (${nReactions} rxn + ${overagePct}%)`, "Volume (µL)"],
    rows: [
      ["2× WarmStart/Bst Master Mix", mastermix2xUl.toFixed(1)],
      ["10× LAMP Primer Mix", primer10xUl.toFixed(1)],
      ["Nuclease-Free Water", waterUl.toFixed(1)],
      ["Template per Reaction", `${templateUl.toFixed(1)} µL/well`],
    ],
  };

  return finiteOk({ ok: true, mastermix2xUl, primer10xUl, waterUl, totalUl, tableData });
}

export interface LampLodResult {
  copiesPerReaction: number;
  stockDilutionFactor: number;
  tableData: TableData;
}

export function computeLampColorimetricLod(input: {
  targetCopiesPerRxn: number;
  stockCopiesPerUl: number;
  templateUl?: number;
}): Result<LampLodResult> {
  const target = input?.targetCopiesPerRxn;
  const stock = input?.stockCopiesPerUl;
  const templateUl = input?.templateUl ?? 2;
  if (
    !Number.isFinite(target) || target <= 0 ||
    !Number.isFinite(stock) || stock <= 0 ||
    !Number.isFinite(templateUl) || templateUl <= 0
  ) {
    return { ok: false, error: "Require target copies, stock copies/µL, and template volume > 0." };
  }
  const neededConc = target / templateUl;
  const stockDilutionFactor = stock / neededConc;
  if (!Number.isFinite(neededConc) || !Number.isFinite(stockDilutionFactor)) {
    return { ok: false, error: "Inputs are too extreme to represent the LOD dilution (overflow)." };
  }
  if (stockDilutionFactor < 1) {
    return { ok: false, error: "Stock concentration is lower than required LOD target copies/µL." };
  }

  const tableData: TableData = {
    columns: ["LAMP Colorimetric LOD Dilution", "Value"],
    rows: [
      ["Required Template Conc.", `${neededConc.toFixed(2)} copies/µL`],
      ["Fold Dilution from Stock", `${stockDilutionFactor.toExponential(2)}×`],
    ],
  };

  return finiteOk({ ok: true, copiesPerReaction: target, stockDilutionFactor, tableData });
}
