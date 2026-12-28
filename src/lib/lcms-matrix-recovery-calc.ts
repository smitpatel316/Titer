// ICH M10 LC-MS/MS Bioanalysis Matrix Factor, Carryover & ISR Compliance (Roadmap D4-80).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type IsrPair = {
  original: number;
  repeat: number;
};

export function parseIsrPairsText(
  text: string,
): { ok: true; pairs: IsrPair[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const pairs: IsrPair[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\t]/).map((s) => s.trim());
    if (parts.length !== 2) {
      return { ok: false, error: `Line ${i + 1} must be: original, repeat.` };
    }
    // Header row only when BOTH columns are non-numeric labels; a corrupt
    // first data row ("bad, 0.1") must error, not be silently dropped.
    if (
      i === 0 &&
      parts.every(
        (part) =>
          !/^-?\d/.test(part) && /[a-zA-Z]/.test(part) && !/^(nan|inf)/i.test(part),
      )
    ) {
      continue;
    }
    const original = parseStrictFinite(parts[0]);
    const repeat = parseStrictFinite(parts[1]);
    if (original === null || repeat === null) {
      return { ok: false, error: `Line ${i + 1} contains invalid numeric values.` };
    }
    if (original <= 0 || repeat <= 0) {
      return { ok: false, error: `Line ${i + 1} concentrations must be > 0.` };
    }
    pairs.push({ original, repeat });
  }
  if (pairs.length < 4) {
    return { ok: false, error: "Enter at least 4 incurred sample reanalysis pairs." };
  }
  return { ok: true, pairs };
}

export type MatrixRecoveryResult =
  | {
      ok: true;
      matrixFactor: number;
      matrixEffectPct: number;
      recoveryPct: number;
      processEfficiencyPct: number;
      isNormalizedMf: number | null;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeMatrixRecovery(input: {
  neatArea: number;
  postSpikeArea: number;
  preSpikeArea: number;
  isNeatArea?: number;
  isPostArea?: number;
}): MatrixRecoveryResult {
  const { neatArea, postSpikeArea, preSpikeArea, isNeatArea, isPostArea } = input;
  if (![neatArea, postSpikeArea, preSpikeArea].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "Neat, post-spike, and pre-spike peak areas must be finite and > 0." };
  }
  let isNormalizedMf: number | null = null;
  if ((isNeatArea === undefined) !== (isPostArea === undefined)) {
    return { ok: false, error: "Provide both IS neat and post-spike areas, or omit both." };
  }
  if (isNeatArea !== undefined && isPostArea !== undefined) {
    if (!Number.isFinite(isNeatArea) || !Number.isFinite(isPostArea) || isNeatArea <= 0 || isPostArea <= 0) {
      return { ok: false, error: "Internal standard areas must be finite and > 0 when provided." };
    }
    const mfIs = isPostArea / isNeatArea;
    isNormalizedMf = (postSpikeArea / neatArea) / mfIs;
  }
  const matrixFactor = postSpikeArea / neatArea;
  const matrixEffectPct = (matrixFactor - 1) * 100;
  const recoveryPct = (100 * preSpikeArea) / postSpikeArea;
  const processEfficiencyPct = (100 * preSpikeArea) / neatArea;

    if (![matrixFactor, matrixEffectPct, recoveryPct, processEfficiencyPct, ...(isNormalizedMf !== null ? [isNormalizedMf] : [])].every(Number.isFinite)) {
    return { ok: false, error: "Result is out of range (overflow); check input magnitudes." };
  }
  return {
    ok: true,
    matrixFactor,
    matrixEffectPct,
    recoveryPct,
    processEfficiencyPct,
    isNormalizedMf,
    tableData: {
      columns: ["Metric", "Value", "Units / Notes"],
      rows: [
        ["Matrix Factor (MF)", matrixFactor.toFixed(3), "post / neat"],
        ["Matrix Effect (ME%)", `${matrixEffectPct >= 0 ? "+" : ""}${matrixEffectPct.toFixed(1)}%`, "0% = none"],
        ["Extraction Recovery", `${recoveryPct.toFixed(1)}%`, "pre / post"],
        ["Process Efficiency", `${processEfficiencyPct.toFixed(1)}%`, "pre / neat"],
        ...(isNormalizedMf !== null
          ? [["IS-Normalized MF", isNormalizedMf.toFixed(3), "MF_analyte / MF_IS"]]
          : []),
      ],
    },
  };
}

export type CarryoverResult =
  | {
      ok: true;
      analyteCarryoverPct: number;
      analytePass: boolean;
      isCarryoverPct: number | null;
      isPass: boolean | null;
      overallPass: boolean;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeLcmsCarryover(input: {
  blankArea: number;
  lloqArea: number;
  isBlankArea?: number;
  isLloqArea?: number;
}): CarryoverResult {
  const { blankArea, lloqArea, isBlankArea, isLloqArea } = input;
  if (!Number.isFinite(blankArea) || !Number.isFinite(lloqArea) || blankArea < 0 || lloqArea <= 0) {
    return { ok: false, error: "Blank area must be ≥ 0 and LLOQ area must be > 0." };
  }
  const analyteCarryoverPct = (100 * blankArea) / lloqArea;
  const analytePass = analyteCarryoverPct <= 20;

  let isCarryoverPct: number | null = null;
  let isPass: boolean | null = null;
  if ((isBlankArea === undefined) !== (isLloqArea === undefined)) {
    return { ok: false, error: "Provide both IS blank and LLOQ areas, or omit both." };
  }
  if (isBlankArea !== undefined && isLloqArea !== undefined) {
    if (!Number.isFinite(isBlankArea) || !Number.isFinite(isLloqArea) || isBlankArea < 0 || isLloqArea <= 0) {
      return { ok: false, error: "IS blank area must be ≥ 0 and IS LLOQ area must be > 0." };
    }
    isCarryoverPct = (100 * isBlankArea) / isLloqArea;
    isPass = isCarryoverPct <= 5;
  }
  const overallPass = analytePass && (isPass ?? true);

    if (![analyteCarryoverPct, ...(isCarryoverPct !== null ? [isCarryoverPct] : [])].every(Number.isFinite)) {
    return { ok: false, error: "Result is out of range (overflow); check input magnitudes." };
  }
  return {
    ok: true,
    analyteCarryoverPct,
    analytePass,
    isCarryoverPct,
    isPass,
    overallPass,
    tableData: {
      columns: ["Metric", "Carryover (%)", "ICH M10 Verdict"],
      rows: [
        ["Analyte vs LLOQ", `${analyteCarryoverPct.toFixed(2)}%`, analytePass ? "PASS (≤ 20%)" : "FAIL (> 20%)"],
        ...(isCarryoverPct !== null
          ? [["Internal Standard", `${isCarryoverPct.toFixed(2)}%`, isPass ? "PASS (≤ 5%)" : "FAIL (> 5%)"]]
          : []),
      ],
    },
  };
}

export type IsrResult =
  | {
      ok: true;
      method: "small-molecule" | "lba";
      thresholdPct: number;
      totalPairs: number;
      passCount: number;
      passPct: number;
      compliant: boolean;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeIsrCompliance(input: {
  pairs: IsrPair[];
  method: "small-molecule" | "lba";
}): IsrResult {
  const { pairs, method } = input;
  if (method !== "small-molecule" && method !== "lba") {
    return { ok: false, error: 'Method must be strictly "small-molecule" or "lba".' };
  }
  if (!Array.isArray(pairs) || pairs.length < 4) {
    return { ok: false, error: "At least 4 ISR pairs are required." };
  }
  const thresholdPct = method === "small-molecule" ? 20 : 30;
  let passCount = 0;
  const detailRows: string[][] = [];
  for (let i = 0; i < pairs.length; i++) {
    const p = pairs[i];
    if (!Number.isFinite(p.original) || !Number.isFinite(p.repeat) || p.original <= 0 || p.repeat <= 0) {
      return { ok: false, error: `Pair ${i + 1} concentrations must be finite and > 0.` };
    }
    const mean = (p.original + p.repeat) / 2;
    const pctDiff = (100 * (p.repeat - p.original)) / mean;
    const ok = Math.abs(pctDiff) <= thresholdPct;
    if (ok) passCount++;
    detailRows.push([String(i + 1), p.original.toFixed(2), p.repeat.toFixed(2), `${pctDiff.toFixed(1)}%`, ok ? "PASS" : "FAIL"]);
  }
  const passPct = (100 * passCount) / pairs.length;
  const compliant = passPct >= 67;

  return {
    ok: true,
    method,
    thresholdPct,
    totalPairs: pairs.length,
    passCount,
    passPct,
    compliant,
    tableData: {
      columns: ["Sample #", "Original", "Repeat", "%Diff", `Limit ±${thresholdPct}%`],
      rows: [
        ...detailRows,
        ["Summary", `${passCount}/${pairs.length}`, `${passPct.toFixed(1)}%`, "ICH M10 ≥67%", compliant ? "COMPLIANT" : "FAIL"],
      ],
    },
  };
}
