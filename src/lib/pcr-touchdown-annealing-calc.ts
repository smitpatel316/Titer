// Polymerase-Specific PCR Annealing, Touchdown Ramp & Master Mix Calculator (Roadmap D4-92).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type PcrAnnealingResult =
  | {
      ok: true;
      polymerase: "taq" | "phusion" | "q5";
      minTmC: number;
      deltaTmC: number;
      recommendedTaC: number;
      warning: string | null;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computePcrAnnealing(input: {
  tmFwdC: number;
  tmRevC: number;
  polymerase: "taq" | "phusion" | "q5";
  mismatches?: number;
}): PcrAnnealingResult {
  const { tmFwdC, tmRevC, polymerase, mismatches = 0 } = input;
  if (polymerase !== "taq" && polymerase !== "phusion" && polymerase !== "q5") {
    return { ok: false, error: 'polymerase must be "taq", "phusion", or "q5".' };
  }
  if (![tmFwdC, tmRevC, mismatches].every(Number.isFinite)) {
    return { ok: false, error: "Tm values and mismatches must be finite numbers." };
  }
  if (tmFwdC < 30 || tmFwdC > 95 || tmRevC < 30 || tmRevC > 95) {
    return { ok: false, error: "Primer Tm values must lie in [30, 95] °C." };
  }
  if (!Number.isInteger(mismatches) || mismatches < 0 || mismatches > 10) {
    return { ok: false, error: "mismatches must be an integer in [0, 10]." };
  }

  const minTmC = Math.min(tmFwdC, tmRevC);
  const deltaTmC = Math.abs(tmFwdC - tmRevC);
  const baseTa =
    polymerase === "taq"
      ? minTmC - 5
      : polymerase === "phusion"
        ? Math.min(72, minTmC + 3)
        : Math.min(72, minTmC + 1);
  // Sweep 185: the old silent 40 C floor could recommend annealing
  // above the lower primer Tm (Tm 30 C, Taq: 25 C floored to 40 C).
  const recommendedTaC = baseTa - 1.5 * mismatches;
  const warnings: string[] = [];
  if (deltaTmC > 5) warnings.push(`Large ΔTm (${deltaTmC.toFixed(1)} °C) between primers.`);
  if (recommendedTaC < 40) warnings.push(`Recommended Ta (${recommendedTaC.toFixed(1)} °C) is below 40 °C; primer Tm/mismatches make specific annealing unlikely.`);
  const warning = warnings.length ? warnings.join(" ") : null;

  return {
    ok: true,
    polymerase,
    minTmC,
    deltaTmC,
    recommendedTaC,
    warning,
    tableData: {
      columns: ["Metric", "Value", "Note"],
      rows: [
        ["Polymerase", polymerase.toUpperCase(), "NEB/Thermo rule"],
        ["Lower Tm / ΔTm", `${minTmC.toFixed(1)} °C / ${deltaTmC.toFixed(1)} °C`, warning ?? "Well matched"],
        ["Mismatches", String(mismatches), mismatches > 0 ? `−${(1.5 * mismatches).toFixed(1)} °C penalty` : "None"],
        ["Recommended Ta", `${recommendedTaC.toFixed(1)} °C`, "Start here (gradient ±3 °C)"],
      ],
    },
  };
}

export type TouchdownScheduleResult =
  | {
      ok: true;
      rampCycles: number;
      plateauCycles: number;
      totalCycles: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeTouchdownSchedule(input: {
  startTempC: number;
  endTempC: number;
  stepPerCycleC: number;
  plateauCycles: number;
}): TouchdownScheduleResult {
  const { startTempC, endTempC, stepPerCycleC, plateauCycles } = input;
  if (![startTempC, endTempC, stepPerCycleC, plateauCycles].every(Number.isFinite)) {
    return { ok: false, error: "All touchdown schedule parameters must be finite numbers." };
  }
  if (startTempC < 30 || startTempC > 95 || endTempC < 30 || endTempC > 95) {
    return { ok: false, error: "Touchdown temperatures must lie in [30, 95] °C." };
  }
  if (startTempC <= endTempC || stepPerCycleC <= 0) {
    return { ok: false, error: "startTempC must be > endTempC and stepPerCycleC must be > 0." };
  }
  if (!Number.isInteger(plateauCycles) || plateauCycles < 1 || plateauCycles > 60) {
    return { ok: false, error: "plateauCycles must be an integer in [1, 60]." };
  }
  const rampCycles = Math.ceil((startTempC - endTempC) / stepPerCycleC) + 1;
  if (rampCycles > 40) {
    return { ok: false, error: `Ramp produces ${rampCycles} cycles (> 40). Increase step size.` };
  }

  const rows: string[][] = [];
  for (let i = 0; i < rampCycles; i++) {
    const temp = Math.max(endTempC, startTempC - i * stepPerCycleC);
    rows.push([`Cycle ${i + 1}`, `${temp.toFixed(1)} °C`, "Touchdown ramp"]);
  }
  rows.push([`Cycles ${rampCycles + 1}–${rampCycles + plateauCycles}`, `${endTempC.toFixed(1)} °C`, "Plateau"]);

  return {
    ok: true,
    rampCycles,
    plateauCycles,
    totalCycles: rampCycles + plateauCycles,
    tableData: {
      columns: ["Phase", "Annealing Temp", "Stage"],
      rows,
    },
  };
}

export type PcrMasterMixResult =
  | {
      ok: true;
      effectiveReactions: number;
      totalVolumeUl: number;
      masterMixPerRxnUl: number;
      buffer2xTotalUl: number;
      fwdPrimerTotalUl: number;
      revPrimerTotalUl: number;
      waterTotalUl: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computePcrMasterMix(input: {
  reactionCount: number;
  reactionVolUl: number;
  overagePct?: number;
  primerStockUm?: number;
  primerFinalUm?: number;
  templateVolUl?: number;
}): PcrMasterMixResult {
  const {
    reactionCount,
    reactionVolUl,
    overagePct = 10,
    primerStockUm = 10,
    primerFinalUm = 0.5,
    templateVolUl = 1,
  } = input;
  if (![reactionCount, reactionVolUl, overagePct, primerStockUm, primerFinalUm, templateVolUl].every(Number.isFinite)) {
    return { ok: false, error: "All master-mix inputs must be finite numbers." };
  }
  if (!Number.isInteger(reactionCount) || reactionCount < 1) {
    return { ok: false, error: "reactionCount must be an integer >= 1." };
  }
  if (reactionVolUl <= 0 || overagePct < 0 || overagePct > 50) {
    return { ok: false, error: "reactionVolUl must be > 0 and overagePct in [0, 50]." };
  }
  if (primerStockUm <= 0 || primerFinalUm <= 0 || templateVolUl < 0) {
    return { ok: false, error: "Primer concentrations must be > 0 and templateVolUl >= 0." };
  }

  const bufferPerRxn = reactionVolUl / 2;
  const primerPerRxn = (reactionVolUl * primerFinalUm) / primerStockUm;
  const waterPerRxn = reactionVolUl - bufferPerRxn - 2 * primerPerRxn - templateVolUl;
  if (waterPerRxn < 0) {
    return { ok: false, error: "Component volumes exceed reaction volume; reduce template or primer final conc." };
  }

  const effectiveReactions = reactionCount * (1 + overagePct / 100);
  const buffer2xTotalUl = bufferPerRxn * effectiveReactions;
  const fwdPrimerTotalUl = primerPerRxn * effectiveReactions;
  const revPrimerTotalUl = primerPerRxn * effectiveReactions;
  const waterTotalUl = waterPerRxn * effectiveReactions;
  const masterMixPerRxnUl = reactionVolUl - templateVolUl;
  const totalVolumeUl = masterMixPerRxnUl * effectiveReactions;

  return {
    ok: true,
    effectiveReactions,
    totalVolumeUl,
    masterMixPerRxnUl,
    buffer2xTotalUl,
    fwdPrimerTotalUl,
    revPrimerTotalUl,
    waterTotalUl,
    tableData: {
      columns: ["Component", "1× (µL)", `${effectiveReactions.toFixed(1)}× Total (µL)`],
      rows: [
        ["2× PCR Master Mix", bufferPerRxn.toFixed(2), buffer2xTotalUl.toFixed(2)],
        ["Forward Primer", primerPerRxn.toFixed(2), fwdPrimerTotalUl.toFixed(2)],
        ["Reverse Primer", primerPerRxn.toFixed(2), revPrimerTotalUl.toFixed(2)],
        ["Nuclease-Free Water", waterPerRxn.toFixed(2), waterTotalUl.toFixed(2)],
        ["Aliquot / Rxn (excl. template)", masterMixPerRxnUl.toFixed(2), totalVolumeUl.toFixed(2)],
      ],
    },
  };
}
