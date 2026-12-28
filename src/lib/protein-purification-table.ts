// Protein Purification Table, Cell Lysis & Beer-Lambert A280 Calculator (Roadmap D4-59).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type PurificationStep = {
  name: string;
  volMl: number;
  concMgMl: number;
  actUMl: number;
  totalProtMg: number;
  totalActU: number;
  specActUMg: number;
  foldPurif: number;
  yieldPct: number;
};

export type PurificationTableResult =
  | {
      ok: true;
      steps: PurificationStep[];
      warnings: string[];
      finalFold: number;
      finalYieldPct: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computePurificationTable(text: string): PurificationTableResult {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const rawSteps: { name: string; volMl: number; concMgMl: number; actUMl: number }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(",").map((s) => s.trim());
    if (parts.length !== 4) {
      return { ok: false, error: `Line ${i + 1} must be: Step, Vol(mL), Conc(mg/mL), Activity(U/mL).` };
    }
    const volMl = parseStrictFinite(parts[1]);
    const concMgMl = parseStrictFinite(parts[2]);
    const actUMl = parseStrictFinite(parts[3]);
    if (volMl === null || concMgMl === null || actUMl === null) {
      // Skip only a genuine header row (all three numeric fields non-numeric).
      // A data row with one mistyped field (e.g. "100 mL") must error, not be
      // silently dropped and shift the fold/yield baseline to the next step.
      if (i === 0 && volMl === null && concMgMl === null && actUMl === null && /[a-zA-Z]/.test(parts[1])) continue;
      return { ok: false, error: `Line ${i + 1} contains invalid numeric values.` };
    }
    if (volMl <= 0 || concMgMl < 0 || actUMl < 0) {
      return { ok: false, error: `Line ${i + 1} volume must be > 0 and concentration/activity must be \u2265 0.` };
    }
    if (concMgMl === 0 && actUMl > 0) {
      return { ok: false, error: `Line ${i + 1} has activity with zero protein concentration (specific activity undefined).` };
    }
    if (rawSteps.length === 0 && (actUMl <= 0 || concMgMl <= 0)) {
      return { ok: false, error: "First step concentration and activity must be > 0 (it is the fold/yield baseline)." };
    }
    rawSteps.push({ name: parts[0] || `Step ${i + 1}`, volMl, concMgMl, actUMl });
  }
  if (rawSteps.length < 2) {
    return { ok: false, error: "At least 2 purification steps are required." };
  }

  const baseProt = rawSteps[0].volMl * rawSteps[0].concMgMl;
  const baseAct = rawSteps[0].volMl * rawSteps[0].actUMl;
  const baseSpec = baseAct / baseProt;

  const steps: PurificationStep[] = rawSteps.map((s) => {
    const totalProtMg = s.volMl * s.concMgMl;
    const totalActU = s.volMl * s.actUMl;
    // Zero-concentration zero-activity step (e.g. blank wash): spec act 0,
    // not 0/0 = NaN (sibling of the sweep-182 zero-activity fix).
    const specActUMg = totalProtMg > 0 ? totalActU / totalProtMg : 0;
    const foldPurif = specActUMg / baseSpec;
    const yieldPct = (100 * totalActU) / baseAct;
    return { ...s, totalProtMg, totalActU, specActUMg, foldPurif, yieldPct };
  });

  if (
    steps.some(
      (s) =>
        ![s.totalProtMg, s.totalActU, s.specActUMg, s.foldPurif, s.yieldPct].every(Number.isFinite),
    )
  ) {
    return { ok: false, error: "Computed purification values are not finite (inputs too large)." };
  }
  const warnings: string[] = [];
  if (steps.some((s) => s.yieldPct > 100)) {
    warnings.push("Yield exceeds 100% at one or more steps (possible inhibitor removal or assay error).");
  }
  const last = steps[steps.length - 1];
  if (last.foldPurif < 1) {
    warnings.push("Final fold purification is below 1\u00d7 (specific activity fell vs the first step).");
  }
  return {
    ok: true,
    steps,
    warnings,
    finalFold: last.foldPurif,
    finalYieldPct: last.yieldPct,
    tableData: {
      columns: ["Step", "Total Prot (mg)", "Total Act (U)", "Spec Act (U/mg)", "Fold", "Yield (%)"],
      rows: [
        ...steps.map((s) => [
          s.name,
          s.totalProtMg.toFixed(1),
          s.totalActU.toFixed(0),
          s.specActUMg.toFixed(2),
          s.foldPurif.toFixed(2),
          s.yieldPct.toFixed(1),
        ]),
        // Warnings must travel with the exported table, not only the
        // dialog banner (sweep 182 added the banner only).
        ...warnings.map((w) => ["Warning", w, "", "", "", ""]),
      ],
    },
  };
}

export type LysisYieldResult =
  | {
      ok: true;
      bufferVolMl: number;
      totalVolMl: number;
      yieldMgPerG: number;
      yieldMgPerL: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeLysisYield(input: {
  pelletMassG: number;
  mlPerGram: number;
  totalTargetMg: number;
  cultureVolL: number;
}): LysisYieldResult {
  const { pelletMassG, mlPerGram, totalTargetMg, cultureVolL } = input;
  if (
    ![pelletMassG, mlPerGram, cultureVolL].every((v) => Number.isFinite(v) && v > 0) ||
    !Number.isFinite(totalTargetMg) ||
    totalTargetMg < 0
  ) {
    return {
      ok: false,
      error: "Pellet, buffer ratio, and culture volume must be finite and > 0; target mass must be \u2265 0.",
    };
  }
  const bufferVolMl = pelletMassG * mlPerGram;
  const totalVolMl = bufferVolMl + pelletMassG;
  const yieldMgPerG = totalTargetMg / pelletMassG;
  const yieldMgPerL = totalTargetMg / cultureVolL;
  if (![bufferVolMl, totalVolMl, yieldMgPerG, yieldMgPerL].every(Number.isFinite)) {
    return { ok: false, error: "Computed lysis values are not finite (inputs too large)." };
  }

  return {
    ok: true,
    bufferVolMl,
    totalVolMl,
    yieldMgPerG,
    yieldMgPerL,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Lysis buffer volume", bufferVolMl.toFixed(1), "mL"],
        ["Estimated total lysate volume", totalVolMl.toFixed(1), "mL"],
        ["Specific productivity (mass)", yieldMgPerG.toFixed(2), "mg/g pellet"],
        ["Volumetric yield (culture)", yieldMgPerL.toFixed(2), "mg/L culture"],
      ],
    },
  };
}

export type A280Result =
  | {
      ok: true;
      concMgMl: number;
      concUm: number;
      a260To280: number;
      purityStatus: "Pure protein" | "Minor NA carryover" | "Nucleic acid contamination";
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeA280Concentration(input: {
  a280: number;
  a260: number;
  dilutionFactor: number;
  e01Pct: number;
  pathCm: number;
  mwKda: number;
}): A280Result {
  const { a280, a260, dilutionFactor, e01Pct, pathCm, mwKda } = input;
  if (![a280, a260, dilutionFactor, e01Pct, pathCm, mwKda].every((v) => Number.isFinite(v))) {
    return { ok: false, error: "All A280 / A260 inputs must be finite numbers." };
  }
  if (a280 <= 0 || a260 < 0 || dilutionFactor <= 0 || e01Pct <= 0 || pathCm <= 0 || mwKda <= 0) {
    return { ok: false, error: "A280, dilution, E0.1%, pathlength, and MW must be > 0 (A260 ≥ 0)." };
  }
  const concMgMl = (a280 * dilutionFactor) / (e01Pct * pathCm);
  const concUm = (concMgMl / mwKda) * 1000;
  const a260To280 = a260 / a280;
  if (![concMgMl, concUm, a260To280].every(Number.isFinite)) {
    return { ok: false, error: "Computed A280 values are not finite (inputs too large or too small)." };
  }
  const purityStatus =
    a260To280 <= 0.65
      ? "Pure protein"
      : a260To280 <= 0.9
        ? "Minor NA carryover"
        : "Nucleic acid contamination";

  return {
    ok: true,
    concMgMl,
    concUm,
    a260To280,
    purityStatus,
    tableData: {
      columns: ["Metric", "Value", "Units / Status"],
      rows: [
        ["Protein concentration", concMgMl.toFixed(3), "mg/mL"],
        ["Molar concentration", concUm.toFixed(2), "µM"],
        ["A260 / A280 ratio", a260To280.toFixed(2), purityStatus],
      ],
    },
  };
}
