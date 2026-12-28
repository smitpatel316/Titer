// siRNA / Plasmid Transfection Master Mix & delta-delta-Ct Knockdown (Roadmap D4-62).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

type Err = { ok: false; error: string };

// Sweep 183: fixed-decimal formatting silently zeroed small-but-real
// values in exported tables (fold change 3e-5 -> "0.0000").
export function fmtSmall(v: number, digits = 4): string {
  if (v !== 0 && Number.isFinite(v) && Math.abs(v) < 10 ** -digits) return v.toExponential(3);
  return v.toFixed(digits);
}
const err = (error: string): Err => ({ ok: false, error });

function positive(name: string, v: number): string | null {
  return Number.isFinite(v) && v > 0 ? null : `${name} must be finite and > 0.`;
}
function wellsCheck(wells: number, overagePct: number): string | null {
  if (!Number.isInteger(wells) || wells < 1 || wells > 100000)
    return "Wells must be an integer between 1 and 100000.";
  if (!Number.isFinite(overagePct) || overagePct < 0 || overagePct > 100)
    return "Overage must be between 0% and 100%.";
  return null;
}

export type SirnaResult =
  | {
      ok: true;
      pmolPerWell: number;
      stockUlPerWell: number;
      totalStockUl: number;
      totalVolumeMl: number;
      tableData: TableData;
    }
  | Err;

export function computeSirnaMasterMix(input: {
  finalNm: number;
  volumeMlPerWell: number;
  stockUm: number;
  wells: number;
  overagePct?: number;
}): SirnaResult {
  const overagePct = input.overagePct ?? 10;
  for (const [name, v] of [
    ["Final siRNA concentration (nM)", input.finalNm],
    ["Volume per well (mL)", input.volumeMlPerWell],
    ["Stock concentration (uM)", input.stockUm],
  ] as const) {
    const e = positive(name, v);
    if (e) return err(e);
  }
  const we = wellsCheck(input.wells, overagePct);
  if (we) return err(we);
  // nM * mL = pmol (1 nM = 1 pmol/mL); uM stock = pmol/uL.
  const pmolPerWell = input.finalNm * input.volumeMlPerWell;
  const stockUlPerWell = pmolPerWell / input.stockUm;
  if (!(pmolPerWell > 0) || !(stockUlPerWell > 0))
    return err("siRNA amount underflowed to zero; check the inputs.");
  if (stockUlPerWell >= input.volumeMlPerWell * 1000)
    return err("Stock is too dilute: required stock volume fills or exceeds the well volume, leaving no room for medium/reagent.");
  const scale = input.wells * (1 + overagePct / 100);
  const totalStockUl = stockUlPerWell * scale;
  const totalVolumeMl = input.volumeMlPerWell * scale;
  if (!Number.isFinite(totalStockUl) || !Number.isFinite(totalVolumeMl))
    return err("Master-mix totals overflowed; check the inputs.");
  return {
    ok: true,
    pmolPerWell,
    stockUlPerWell,
    totalStockUl,
    totalVolumeMl,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["siRNA per well (pmol)", fmtSmall(pmolPerWell, 3), `${input.finalNm} nM in ${input.volumeMlPerWell} mL`],
        ["Stock per well (uL)", fmtSmall(stockUlPerWell, 3), `${input.stockUm} uM stock`],
        ["Total stock for master mix (uL)", fmtSmall(totalStockUl, 2), `${input.wells} wells + ${overagePct}% overage`],
        ["Total master-mix volume (mL)", fmtSmall(totalVolumeMl, 3), "stock + medium/reagent below"],
        ["Medium/reagent to add (mL)", fmtSmall(totalVolumeMl - totalStockUl / 1000, 3), "total volume minus stock volume"],
      ],
    },
  };
}

export type PlasmidResult =
  | {
      ok: true;
      stockUlPerWell: number;
      reagentUlPerWell: number;
      totalDnaUg: number;
      totalStockUl: number;
      totalReagentUl: number;
      tableData: TableData;
    }
  | Err;

export function computePlasmidMasterMix(input: {
  ngPerWell: number;
  stockNgPerUl: number;
  reagentUlPerUg: number;
  wells: number;
  overagePct?: number;
}): PlasmidResult {
  const overagePct = input.overagePct ?? 10;
  for (const [name, v] of [
    ["Plasmid per well (ng)", input.ngPerWell],
    ["Stock concentration (ng/uL)", input.stockNgPerUl],
    ["Reagent ratio (uL per ug DNA)", input.reagentUlPerUg],
  ] as const) {
    const e = positive(name, v);
    if (e) return err(e);
  }
  const we = wellsCheck(input.wells, overagePct);
  if (we) return err(we);
  const stockUlPerWell = input.ngPerWell / input.stockNgPerUl;
  const reagentUlPerWell = (input.ngPerWell / 1000) * input.reagentUlPerUg;
  if (!(stockUlPerWell > 0) || !(reagentUlPerWell > 0))
    return err("Plasmid/reagent volume underflowed to zero; check the inputs.");
  const scale = input.wells * (1 + overagePct / 100);
  const totalDnaUg = (input.ngPerWell * scale) / 1000;
  const totalStockUl = stockUlPerWell * scale;
  const totalReagentUl = reagentUlPerWell * scale;
  if (![totalDnaUg, totalStockUl, totalReagentUl].every(Number.isFinite))
    return err("Master-mix totals overflowed; check the inputs.");
  return {
    ok: true,
    stockUlPerWell,
    reagentUlPerWell,
    totalDnaUg,
    totalStockUl,
    totalReagentUl,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Plasmid stock per well (uL)", fmtSmall(stockUlPerWell, 3), `${input.ngPerWell} ng at ${input.stockNgPerUl} ng/uL`],
        ["Transfection reagent per well (uL)", fmtSmall(reagentUlPerWell, 3), `${input.reagentUlPerUg} uL per ug DNA`],
        ["Total DNA (ug)", fmtSmall(totalDnaUg, 3), `${input.wells} wells + ${overagePct}% overage`],
        ["Total stock (uL)", fmtSmall(totalStockUl, 2), "plus diluent (e.g. Opti-MEM) per protocol; not included"],
        ["Total reagent (uL)", fmtSmall(totalReagentUl, 2), ""],
      ],
    },
  };
}

export type DdctResult =
  | {
      ok: true;
      dCtTreated: number;
      dCtControl: number;
      ddCt: number;
      foldChange: number;
      knockdownPct: number;
      tableData: TableData;
    }
  | Err;

export function computeDdctKnockdown(input: {
  ctTargetTreated: number;
  ctRefTreated: number;
  ctTargetControl: number;
  ctRefControl: number;
  efficiencyTarget?: number;
  efficiencyRef?: number;
}): DdctResult {
  const effT = input.efficiencyTarget ?? 2;
  const effR = input.efficiencyRef ?? 2;
  for (const [name, v] of [
    ["Target Ct (treated)", input.ctTargetTreated],
    ["Reference Ct (treated)", input.ctRefTreated],
    ["Target Ct (control)", input.ctTargetControl],
    ["Reference Ct (control)", input.ctRefControl],
  ] as const) {
    if (!Number.isFinite(v) || v <= 0 || v > 50)
      return err(`${name} must be a finite Ct between 0 and 50.`);
  }
  for (const [name, v] of [
    ["Target amplification factor", effT],
    ["Reference amplification factor", effR],
  ] as const) {
    if (!Number.isFinite(v) || v <= 1 || v > 2.2)
      return err(`${name} must be in (1, 2.2]; 2.0 is 100% efficiency.`);
  }
  const dCtTreated = input.ctTargetTreated - input.ctRefTreated;
  const dCtControl = input.ctTargetControl - input.ctRefControl;
  const ddCt = dCtTreated - dCtControl;
  // Pfaffl efficiency-corrected ratio; reduces to 2^-ddCt at E=2.
  const foldChange =
    effT ** (input.ctTargetControl - input.ctTargetTreated) /
    effR ** (input.ctRefControl - input.ctRefTreated);
  if (!Number.isFinite(foldChange) || foldChange < 0)
    return err("Fold change overflowed; check the Ct values.");
  const knockdownPct = (1 - foldChange) * 100;
  return {
    ok: true,
    dCtTreated,
    dCtControl,
    ddCt,
    foldChange,
    knockdownPct,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["dCt treated", dCtTreated.toFixed(3), "target - reference"],
        ["dCt control", dCtControl.toFixed(3), "target - reference"],
        ["ddCt", ddCt.toFixed(3), "treated - control"],
        ["Fold change (treated/control)", fmtSmall(foldChange), effT === 2 && effR === 2 ? "2^-ddCt (Livak)" : "Pfaffl efficiency-corrected"],
        ["Knockdown (%)", fmtSmall(knockdownPct, 2), knockdownPct < 0 ? "negative = up-regulation" : ""],
      ],
    },
  };
}
