// Freeze-Thaw Cryoprotectant Osmolality, Stepwise Dilution & Recovery Calculator (Roadmap D4-73).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type CpaAgent = "dmso" | "glycerol" | "ethylene-glycol" | "trehalose";

const CPA_SPECS: Record<CpaAgent, { label: string; mw: number; density: number | null; unit: string }> = {
  dmso: { label: "DMSO", mw: 78.13, density: 1.1, unit: "% v/v" },
  glycerol: { label: "Glycerol", mw: 92.09, density: 1.261, unit: "% v/v" },
  "ethylene-glycol": { label: "Ethylene Glycol", mw: 62.07, density: 1.113, unit: "% v/v" },
  trehalose: { label: "Trehalose", mw: 342.3, density: null, unit: "% w/v" },
};

export type CpaResult =
  | {
      ok: true;
      agent: CpaAgent;
      molarityM: number;
      addedOsmMosmKg: number;
      totalOsmMosmKg: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeCpaOsmolality(input: {
  agent: CpaAgent;
  concPct: number;
  baseOsmMosmKg?: number;
}): CpaResult {
  const { agent, concPct, baseOsmMosmKg = 300 } = input;
  const spec = CPA_SPECS[agent];
  if (!spec) {
    return {
      ok: false,
      error: `Unknown cryoprotectant "${String(agent)}"; use dmso, glycerol, ethylene-glycol, or trehalose.`,
    };
  }
  if (!Number.isFinite(concPct) || !Number.isFinite(baseOsmMosmKg)) {
    return { ok: false, error: "Concentration and base osmolality must be finite numbers." };
  }
  if (concPct <= 0 || concPct > 100 || baseOsmMosmKg < 0) {
    return { ok: false, error: "Concentration must be in (0, 100]% and base osmolality ≥ 0 mOsm/kg." };
  }
  const molarityM =
    spec.density !== null
      ? (concPct * 10 * spec.density) / spec.mw
      : (concPct * 10) / spec.mw;
  const addedOsmMosmKg = molarityM * 1000;
  const totalOsmMosmKg = baseOsmMosmKg + addedOsmMosmKg;

    if (![molarityM, addedOsmMosmKg, totalOsmMosmKg].every(Number.isFinite)) {
    return { ok: false, error: "Result is out of range (overflow); check input magnitudes." };
  }
  return {
    ok: true,
    agent,
    molarityM,
    addedOsmMosmKg,
    totalOsmMosmKg,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Cryoprotectant", `${concPct.toFixed(1)} ${spec.unit} ${spec.label}`, `MW ${spec.mw}`],
        ["Molarity", molarityM.toFixed(3), "M"],
        ["Added osmolality", addedOsmMosmKg.toFixed(0), "mOsm/kg"],
        ["Total osmolality", totalOsmMosmKg.toFixed(0), "mOsm/kg"],
      ],
    },
  };
}

export type StepwiseDilutionResult =
  | {
      ok: true;
      nSteps: number;
      achievedFinalM: number;
      totalFold: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeStepwiseDilution(input: {
  c0M: number;
  cFinalM: number;
  stepFactor: number;
}): StepwiseDilutionResult {
  const { c0M, cFinalM, stepFactor } = input;
  if (![c0M, cFinalM, stepFactor].every((v) => Number.isFinite(v))) {
    return { ok: false, error: "All dilution parameters must be finite numbers." };
  }
  if (c0M <= 0 || cFinalM <= 0 || cFinalM >= c0M || stepFactor <= 1) {
    return { ok: false, error: "Require c0 > cFinal > 0 and step dilution factor > 1." };
  }
  const nSteps = Math.ceil(Math.log(c0M / cFinalM) / Math.log(stepFactor));
  const totalFold = stepFactor ** nSteps;
  const achievedFinalM = c0M / totalFold;

    if (![totalFold, achievedFinalM].every(Number.isFinite)) {
    return { ok: false, error: "Result is out of range (overflow); check input magnitudes." };
  }
  return {
    ok: true,
    nSteps,
    achievedFinalM,
    totalFold,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Wash steps required", String(nSteps), "steps"],
        ["Total dilution fold", totalFold.toFixed(1), "×"],
        ["Achieved final [CPA]", achievedFinalM < 0.0001 ? achievedFinalM.toExponential(2) : achievedFinalM.toFixed(4), "M"],
      ],
    },
  };
}

export type ThawRecoveryResult =
  | {
      ok: true;
      viabilityPct: number;
      recoveryPct: number;
      effectiveYieldPct: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeThawRecovery(input: {
  liveCount: number;
  deadCount: number;
  preViable: number;
  postViable: number;
}): ThawRecoveryResult {
  const { liveCount, deadCount, preViable, postViable } = input;
  if (![liveCount, deadCount, preViable, postViable].every((v) => Number.isFinite(v))) {
    return { ok: false, error: "All cell count values must be finite numbers." };
  }
  if (liveCount < 0 || deadCount < 0 || liveCount + deadCount <= 0 || preViable <= 0 || postViable < 0) {
    return { ok: false, error: "Require non-negative counts, total counted > 0, and pre-freeze viable > 0." };
  }
  const viabilityPct = (100 * liveCount) / (liveCount + deadCount);
  const recoveryPct = (100 * postViable) / preViable;
  // postViable is already a viable-cell count, so viable yield vs the
  // pre-freeze viable count is recovery itself; multiplying by viability
  // again double-counts the dead fraction.
  const effectiveYieldPct = recoveryPct;

    if (![viabilityPct, recoveryPct, effectiveYieldPct].every(Number.isFinite)) {
    return { ok: false, error: "Result is out of range (overflow); check input magnitudes." };
  }
  return {
    ok: true,
    viabilityPct,
    recoveryPct,
    effectiveYieldPct,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Post-thaw viability", viabilityPct.toFixed(1), "%"],
        ["Viable cell recovery", recoveryPct.toFixed(1), "%"],
        ["Effective yield", effectiveYieldPct.toFixed(1), "%"],
      ],
    },
  };
}
