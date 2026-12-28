// Antimicrobial FICI Synergy, MBC/MIC Ratio & Broth Microdilution Calculator (Roadmap D4-53).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type FiciResult =
  | {
      ok: true;
      ficA: number;
      ficB: number;
      fici: number;
      classification: "Synergy" | "Additive" | "Indifferent" | "Antagonism";
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeFiciSynergy(input: {
  micAAlone: number;
  micACombo: number;
  micBAlone: number;
  micBCombo: number;
}): FiciResult {
  const { micAAlone, micACombo, micBAlone, micBCombo } = input;
  if (
    !Number.isFinite(micAAlone) ||
    !Number.isFinite(micACombo) ||
    !Number.isFinite(micBAlone) ||
    !Number.isFinite(micBCombo)
  ) {
    return { ok: false, error: "All MIC values must be finite numbers." };
  }
  if (micAAlone <= 0 || micACombo <= 0 || micBAlone <= 0 || micBCombo <= 0) {
    // A combo MIC of 0 is not a measurement (growth inhibited at the
    // lowest tested concentration is "<= lowest", not zero); accepting
    // it manufactures FICI = 0 "Synergy".
    return { ok: false, error: "All MICs must be > 0 (enter the lowest tested concentration if inhibition was complete there)." };
  }
  const ficA = micACombo / micAAlone;
  const ficB = micBCombo / micBAlone;
  const fici = ficA + ficB;
  if (![ficA, ficB, fici].every(Number.isFinite)) {
    return { ok: false, error: "FICI result is out of range (overflow); check MIC magnitudes." };
  }
  const classification =
    fici <= 0.5
      ? "Synergy"
      : fici <= 1
        ? "Additive"
        : fici <= 4
          ? "Indifferent"
          : "Antagonism";

  return {
    ok: true,
    ficA,
    ficB,
    fici,
    classification,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["FIC (Drug A)", ficA.toFixed(3), `${micACombo} / ${micAAlone}`],
        ["FIC (Drug B)", ficB.toFixed(3), `${micBCombo} / ${micBAlone}`],
        ["FICI Sum", fici.toFixed(3), classification],
      ],
    },
  };
}

export type MbcMicResult =
  | {
      ok: true;
      ratio: number;
      activity: "Bactericidal (≤4×)" | "Bacteriostatic (>4×)";
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeMbcMicRatio(input: {
  micUgMl: number;
  mbcUgMl: number;
}): MbcMicResult {
  const { micUgMl, mbcUgMl } = input;
  if (!Number.isFinite(micUgMl) || !Number.isFinite(mbcUgMl)) {
    return { ok: false, error: "MIC and MBC must be finite numbers." };
  }
  if (micUgMl <= 0 || mbcUgMl < micUgMl) {
    return { ok: false, error: "MIC must be > 0 and MBC must be ≥ MIC." };
  }
  const ratio = mbcUgMl / micUgMl;
  if (!Number.isFinite(ratio)) {
    return { ok: false, error: "MBC/MIC ratio is out of range (overflow); check magnitudes." };
  }
  const activity = ratio <= 4 ? "Bactericidal (≤4×)" : "Bacteriostatic (>4×)";
  return {
    ok: true,
    ratio,
    activity,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["MIC", `${micUgMl} µg/mL`, "Minimum inhibitory conc."],
        ["MBC", `${mbcUgMl} µg/mL`, "Minimum bactericidal conc."],
        ["MBC / MIC Ratio", `${ratio.toFixed(2)}×`, activity],
      ],
    },
  };
}

export type BrothDilutionResult =
  | {
      ok: true;
      workingStock2xUgMl: number;
      totalStock2xVolUl: number;
      wells: { step: number; concUgMl: number }[];
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeBrothMicrodilution(input: {
  topConcUgMl: number;
  steps: number;
  finalWellVolUl?: number;
  replicates?: number;
}): BrothDilutionResult {
  const { topConcUgMl, steps, finalWellVolUl = 100, replicates = 3 } = input;
  if (
    !Number.isFinite(topConcUgMl) ||
    !Number.isFinite(steps) ||
    !Number.isFinite(finalWellVolUl) ||
    !Number.isFinite(replicates)
  ) {
    return { ok: false, error: "All broth dilution inputs must be finite numbers." };
  }
  if (topConcUgMl <= 0 || finalWellVolUl <= 0 || !Number.isInteger(replicates) || replicates < 1) {
    return { ok: false, error: "Top conc > 0, well volume > 0, and integer replicates ≥ 1 required." };
  }
  if (!Number.isInteger(steps) || steps < 2 || steps > 12) {
    return { ok: false, error: "Steps must be an integer between 2 and 12." };
  }

  const workingStock2xUgMl = 2 * topConcUgMl;
  // In-plate serial dilution: the top well starts with a full final-well
  // volume of 2x stock, half is transferred serially (each later well
  // holds half a final volume of diluent), the last half is discarded,
  // then half a final volume of inoculum is added to every well. So each
  // replicate consumes finalWellVolUl of 2x stock (plus 10% overage) --
  // sweep 181 halved this, ignoring the transfer volume, and would leave
  // the top well empty before inoculation.
  const totalStock2xVolUl = replicates * finalWellVolUl * 1.1;
  if (!Number.isFinite(workingStock2xUgMl) || !Number.isFinite(totalStock2xVolUl)) {
    return { ok: false, error: "Broth dilution result is out of range (overflow); check magnitudes." };
  }
  const wells = Array.from({ length: steps }, (_, i) => ({
    step: i + 1,
    concUgMl: topConcUgMl / Math.pow(2, i),
  }));

  return {
    ok: true,
    workingStock2xUgMl,
    totalStock2xVolUl,
    wells,
    tableData: {
      columns: ["Well", "Final Conc (µg/mL)", "Pre-inoculum Conc (µg/mL)"],
      rows: wells.map((w) => [
        String(w.step),
        w.concUgMl.toFixed(4),
        (w.concUgMl * 2).toFixed(4),
      ]),
    },
  };
}
