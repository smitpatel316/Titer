// Membrane Dialysis Buffer Exchange, Diafiltration & MWCO Selector (Roadmap D4-77).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type BatchDialysisResult =
  | {
      ok: true;
      ratio: number;
      finalConcMm: number;
      foldReduction: number;
      removedPct: number;
      steps: { step: number; concMm: number; removedPct: number }[];
      minExchangesForTarget: number | null;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeBatchDialysis(input: {
  sampleVolMl: number;
  bathVolMl: number;
  initialConcMm: number;
  exchanges: number;
  targetConcMm?: number;
}): BatchDialysisResult {
  const { sampleVolMl, bathVolMl, initialConcMm, exchanges, targetConcMm } = input;
  if (![sampleVolMl, bathVolMl, initialConcMm, exchanges].every((v) => Number.isFinite(v))) {
    return { ok: false, error: "Sample volume, bath volume, concentration, and exchanges must be finite." };
  }
  if (sampleVolMl <= 0 || bathVolMl <= 0 || initialConcMm <= 0) {
    return { ok: false, error: "Volumes and initial concentration must be > 0." };
  }
  if (!Number.isInteger(exchanges) || exchanges < 1 || exchanges > 20) {
    return { ok: false, error: "Number of exchanges must be an integer between 1 and 20." };
  }
  if (targetConcMm !== undefined && (!Number.isFinite(targetConcMm) || targetConcMm <= 0 || targetConcMm >= initialConcMm)) {
    return { ok: false, error: "Target concentration must lie strictly between 0 and initial concentration." };
  }

  const ratio = bathVolMl / sampleVolMl;
  const factor = sampleVolMl / (sampleVolMl + bathVolMl);
  const steps: { step: number; concMm: number; removedPct: number }[] = [];
  let c = initialConcMm;
  for (let i = 1; i <= exchanges; i++) {
    c *= factor;
    steps.push({
      step: i,
      concMm: c,
      removedPct: 100 * (1 - c / initialConcMm),
    });
  }
  const finalConcMm = c;
  const foldReduction = initialConcMm / finalConcMm;
  const removedPct = 100 * (1 - finalConcMm / initialConcMm);
  const minExchangesForTarget =
    targetConcMm !== undefined
      ? Math.ceil(Math.log(targetConcMm / initialConcMm) / Math.log(factor))
      : null;

  return {
    ok: true,
    ratio,
    finalConcMm,
    foldReduction,
    removedPct,
    steps,
    minExchangesForTarget,
    tableData: {
      columns: ["Exchange #", "Equilibrium Conc. (mM)", "Cumulative Removed (%)"],
      rows: steps.map((s) => [
        String(s.step),
        s.concMm < 0.01 ? s.concMm.toExponential(2) : s.concMm.toFixed(4),
        `${s.removedPct.toFixed(2)}%`,
      ]),
    },
  };
}

export type DiafiltrationResult =
  | {
      ok: true;
      residualConcMm: number;
      removedPct: number;
      bufferVolMl: number;
      diavolumesForTarget: number | null;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeDiafiltration(input: {
  sampleVolMl: number;
  diavolumes: number;
  initialConcMm: number;
  sievingCoeff?: number;
  targetRemovalPct?: number;
}): DiafiltrationResult {
  const { sampleVolMl, diavolumes, initialConcMm, sievingCoeff = 1, targetRemovalPct } = input;
  if (![sampleVolMl, diavolumes, initialConcMm, sievingCoeff].every((v) => Number.isFinite(v))) {
    return { ok: false, error: "All diafiltration inputs must be finite numbers." };
  }
  if (sampleVolMl <= 0 || diavolumes <= 0 || initialConcMm <= 0) {
    return { ok: false, error: "Sample volume, diavolumes, and initial concentration must be > 0." };
  }
  if (sievingCoeff <= 0 || sievingCoeff > 1) {
    return { ok: false, error: "Sieving coefficient S must lie in (0, 1]." };
  }
  if (
    targetRemovalPct !== undefined &&
    (!Number.isFinite(targetRemovalPct) || targetRemovalPct <= 0 || targetRemovalPct >= 100)
  ) {
    return { ok: false, error: "Target removal % must lie strictly between 0 and 100." };
  }

  const residualConcMm = initialConcMm * Math.exp(-sievingCoeff * diavolumes);
  const removedPct = 100 * (1 - residualConcMm / initialConcMm);
  const bufferVolMl = sampleVolMl * diavolumes;
  const diavolumesForTarget =
    targetRemovalPct !== undefined
      ? -Math.log(1 - targetRemovalPct / 100) / sievingCoeff
      : null;

  return {
    ok: true,
    residualConcMm,
    removedPct,
    bufferVolMl,
    diavolumesForTarget,
    tableData: {
      columns: ["Metric", "Value", "Units / Notes"],
      rows: [
        ["Residual Conc.", residualConcMm < 0.01 ? residualConcMm.toExponential(2) : residualConcMm.toFixed(4), "mM"],
        ["Solute Removed", `${removedPct.toFixed(2)}%`, `S = ${sievingCoeff}`],
        ["Buffer Required", bufferVolMl.toFixed(1), "mL"],
        ...(diavolumesForTarget !== null
          ? [["Diavolumes for Target", diavolumesForTarget.toFixed(2), `${targetRemovalPct}% removal`]]
          : []),
      ],
    },
  };
}

export type MwcoResult =
  | {
      ok: true;
      minMwcoKda: number;
      maxMwcoKda: number;
      separationRatio: number;
      feasible: boolean;
      verdict: string;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeMwcoRecommendation(input: {
  targetMwKda: number;
  contaminantMwKda: number;
}): MwcoResult {
  const { targetMwKda, contaminantMwKda } = input;
  if (![targetMwKda, contaminantMwKda].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "Target and contaminant MW must be finite and > 0 kDa." };
  }
  if (!(targetMwKda > contaminantMwKda)) {
    return { ok: false, error: "Target MW must exceed contaminant MW for retention-based dialysis." };
  }
  const separationRatio = targetMwKda / contaminantMwKda;
  const minMwcoKda = 3 * contaminantMwKda;
  const maxMwcoKda = targetMwKda / 3;
  const feasible = maxMwcoKda >= minMwcoKda;
  const verdict = feasible
    ? `Select ${Number(minMwcoKda.toPrecision(3))}–${Number(maxMwcoKda.toPrecision(3))} kDa MWCO`
    : "Narrow window (<9× ratio): use SEC/TFF instead";

  return {
    ok: true,
    minMwcoKda,
    maxMwcoKda,
    separationRatio,
    feasible,
    verdict,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Separation Ratio", `${separationRatio.toFixed(1)}×`, "Target / Contaminant"],
        ["Min MWCO (3× contam.)", `${minMwcoKda.toFixed(2)} kDa`, "clearance rule"],
        ["Max MWCO (target / 3)", `${maxMwcoKda.toFixed(2)} kDa`, "retention rule"],
        ["Recommendation", feasible ? "Feasible" : "Low margin", verdict],
      ],
    },
  };
}
