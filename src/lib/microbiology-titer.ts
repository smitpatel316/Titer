// Pure Microbiology & Virology Titer Suite: CFU/mL, Reed-Muench TCID50/mL & MOI (Roadmap D4-18).
import type { TableData } from "../store/types";

export interface CfuPlateInput {
  dilutionFactor: number; // e.g. 1e-4
  volumePlatedMl: number; // e.g. 0.1
  colonies: number;
}

export interface CfuTiterResult {
  totalColonies: number;
  /** Plates in the countable 30-300 range that fed the weighted estimate. */
  countablePlates: number;
  /** NaN when no plate is countable (see warnings) — never a fake number. */
  weightedCfuPerMl: number;
  log10CfuPerMl: number | null;
  /** Detection limit when every plate is zero: report "< LOD", not 0. */
  detectionLimitCfuPerMl: number | null;
  plates: (CfuPlateInput & { cfuPerMl: number; flag: "ok" | "tntc" | "tftc" })[];
  warnings: string[];
  table: TableData;
}

export function computeCfuTiter(
  plates: readonly CfuPlateInput[],
): CfuTiterResult | { error: string } {
  if (plates.length === 0) {
    return { error: "Provide at least 1 plate count." };
  }
  let sumCol = 0;
  let sumVolDil = 0;
  let countablePlates = 0;
  let minDetectionLimit = Number.POSITIVE_INFINITY;
  const warnings: string[] = [];
  const outPlates: CfuTiterResult["plates"] = [];

  for (let i = 0; i < plates.length; i++) {
    const p = plates[i]!;
    if (!(p.dilutionFactor > 0 && p.dilutionFactor <= 1) || !Number.isFinite(p.dilutionFactor)) {
      return { error: `Plate ${i + 1}: dilution factor must be in (0, 1].` };
    }
    if (!(p.volumePlatedMl > 0) || !Number.isFinite(p.volumePlatedMl)) {
      return { error: `Plate ${i + 1}: plated volume (mL) must be positive.` };
    }
    if (!Number.isInteger(p.colonies) || p.colonies < 0) {
      return { error: `Plate ${i + 1}: colony count must be a non-negative integer.` };
    }
    const cfuPerMl = p.colonies / (p.volumePlatedMl * p.dilutionFactor);
    if (!Number.isFinite(cfuPerMl)) {
      return { error: `Plate ${i + 1}: CFU/mL overflows; check dilution/volume magnitudes.` };
    }
    const flag = p.colonies > 300 ? "tntc" : p.colonies < 30 ? "tftc" : "ok";
    if (flag === "tntc") warnings.push(`Plate ${i + 1} (${p.colonies}) exceeds 300 colonies (TNTC) — excluded from the weighted estimate.`);
    if (flag === "tftc") warnings.push(`Plate ${i + 1} (${p.colonies}) has < 30 colonies (TFTC) — excluded from the weighted estimate.`);
    // FDA BAM countable-range practice (B9): only 30-300 plates feed the
    // weighted estimate; TNTC counts saturate and bias it low.
    if (flag === "ok") {
      countablePlates++;
      sumCol += p.colonies;
      sumVolDil += p.volumePlatedMl * p.dilutionFactor;
    }
    minDetectionLimit = Math.min(minDetectionLimit, 1 / (p.volumePlatedMl * p.dilutionFactor));
    outPlates.push({ ...p, cfuPerMl, flag });
  }

  const totalColoniesAll = outPlates.reduce((a, p) => a + p.colonies, 0);
  let weightedCfuPerMl: number;
  let detectionLimitCfuPerMl: number | null = null;
  if (countablePlates > 0) {
    weightedCfuPerMl = sumCol / sumVolDil;
  } else if (totalColoniesAll === 0) {
    weightedCfuPerMl = 0;
    detectionLimitCfuPerMl = minDetectionLimit;
    warnings.push(
      `All plates are zero: report as below the detection limit (< ${minDetectionLimit.toExponential(2)} CFU/mL), not as a measured 0.`,
    );
  } else {
    weightedCfuPerMl = NaN;
    warnings.push(
      "No countable (30-300 colony) plates: weighted CFU/mL is unavailable — repeat at an adjusted dilution instead of averaging TNTC/TFTC plates.",
    );
  }
  const log10CfuPerMl = weightedCfuPerMl > 0 ? Math.log10(weightedCfuPerMl) : null;
  const table: TableData = {
    columns: ["Dilution", "Volume (mL)", "Colonies", "CFU/mL", "Flag"],
    rows: outPlates.map((p) => [
      p.dilutionFactor.toExponential(1),
      String(p.volumePlatedMl),
      String(p.colonies),
      p.cfuPerMl.toExponential(2),
      p.flag,
    ]),
  };

  return {
    totalColonies: totalColoniesAll,
    countablePlates,
    weightedCfuPerMl,
    log10CfuPerMl,
    detectionLimitCfuPerMl,
    plates: outPlates,
    warnings,
    table,
  };
}

export interface ReedMuenchDilution {
  log10Dilution: number; // e.g. -1, -2, -3, -4
  positive: number;
  total: number;
}

export interface ReedMuenchResult {
  rows: (ReedMuenchDilution & {
    negative: number;
    cumPositive: number;
    cumNegative: number;
    pctInfected: number;
  })[];
  proportionalDistance: number;
  log10Tcid50PerInoculum: number;
  tcid50PerMl: number;
  estimatedPfuPerMl: number;
  table: TableData;
}

export function computeReedMuenchTcid50(
  dilutions: readonly ReedMuenchDilution[],
  inoculumMl: number,
): ReedMuenchResult | { error: string } {
  if (dilutions.length < 2) {
    return { error: "Reed-Muench requires at least 2 dilution levels." };
  }
  if (!(inoculumMl > 0) || !Number.isFinite(inoculumMl)) {
    return { error: "Inoculum volume (mL) must be positive." };
  }
  const seenDilutions = new Set<number>();
  for (const d of dilutions) {
    if (!Number.isFinite(d.log10Dilution) || d.log10Dilution > 0) {
      return { error: "log10 dilution values must be finite and <= 0 (e.g. -1, -2, -3)." };
    }
    if (seenDilutions.has(d.log10Dilution)) {
      return { error: `Duplicate log10 dilution ${d.log10Dilution}: combine replicates into one level instead of cumulating it twice.` };
    }
    seenDilutions.add(d.log10Dilution);
    if (!Number.isInteger(d.total) || d.total < 1) {
      return { error: "Total replicates per dilution must be a positive integer." };
    }
    if (!Number.isInteger(d.positive) || d.positive < 0 || d.positive > d.total) {
      return { error: `Positive wells must be an integer between 0 and ${d.total}.` };
    }
  }

  // Sort from most concentrated (highest log10Dilution, e.g. -1) to most dilute (lowest, e.g. -6)
  const sorted = [...dilutions].sort((a, b) => b.log10Dilution - a.log10Dilution);
  const n = sorted.length;
  const cumPos = new Array<number>(n).fill(0);
  const cumNeg = new Array<number>(n).fill(0);

  let runPos = 0;
  for (let i = n - 1; i >= 0; i--) {
    runPos += sorted[i]!.positive;
    cumPos[i] = runPos;
  }
  let runNeg = 0;
  for (let i = 0; i < n; i++) {
    runNeg += sorted[i]!.total - sorted[i]!.positive;
    cumNeg[i] = runNeg;
  }

  const rows = sorted.map((d, i) => {
    const cp = cumPos[i]!;
    const cn = cumNeg[i]!;
    return {
      ...d,
      negative: d.total - d.positive,
      cumPositive: cp,
      cumNegative: cn,
      pctInfected: cp + cn > 0 ? (cp / (cp + cn)) * 100 : 0,
    };
  });

  // Endpoint exactly at a row (incl. the last): that dilution IS the
  // endpoint with proportional distance 0, not an error (B17).
  const exactIdx = rows.findIndex((r) => Math.abs(r.pctInfected - 50) < 1e-9);
  let proportionalDistance: number;
  let log10Tcid50PerInoculum: number;
  if (exactIdx >= 0) {
    proportionalDistance = 0;
    log10Tcid50PerInoculum = rows[exactIdx]!.log10Dilution;
  } else {
    let bracketIdx = -1;
    for (let i = 0; i < n - 1; i++) {
      if (rows[i]!.pctInfected > 50 && rows[i + 1]!.pctInfected < 50) {
        bracketIdx = i;
        break;
      }
    }
    if (bracketIdx === -1) {
      return { error: "Cumulative % infected does not cross 50%; widen the dilution series." };
    }
    const above = rows[bracketIdx]!;
    const below = rows[bracketIdx + 1]!;
    proportionalDistance = (above.pctInfected - 50) / (above.pctInfected - below.pctInfected);
    const step = below.log10Dilution - above.log10Dilution;
    log10Tcid50PerInoculum = above.log10Dilution + proportionalDistance * step;
  }
  const tcid50PerMl = 10 ** -log10Tcid50PerInoculum / inoculumMl;
  const estimatedPfuPerMl = 0.69 * tcid50PerMl;

  const table: TableData = {
    columns: ["log10 Dil", "Pos", "Neg", "Cum Pos", "Cum Neg", "% Infected"],
    rows: rows.map((r) => [
      r.log10Dilution.toFixed(1),
      String(r.positive),
      String(r.negative),
      String(r.cumPositive),
      String(r.cumNegative),
      r.pctInfected.toFixed(1),
    ]),
  };

  return {
    rows,
    proportionalDistance,
    log10Tcid50PerInoculum,
    tcid50PerMl,
    estimatedPfuPerMl,
    table,
  };
}

export interface MoiPlanResult {
  requiredViralUnits: number;
  volumeMl: number;
  volumeUl: number;
  infectedPct: number;
}

export function computeMoiPlan(input: {
  targetMoi: number;
  cellCount: number;
  titerPerMl: number;
}): MoiPlanResult | { error: string } {
  if (!(input.targetMoi > 0) || !Number.isFinite(input.targetMoi)) {
    return { error: "Target MOI must be a positive finite number." };
  }
  if (!Number.isInteger(input.cellCount) || input.cellCount < 1) {
    return { error: "Cell count must be a positive integer." };
  }
  if (!(input.titerPerMl > 0) || !Number.isFinite(input.titerPerMl)) {
    return { error: "Viral titer (PFU/mL or TCID50/mL) must be positive." };
  }
  const requiredViralUnits = input.targetMoi * input.cellCount;
  const volumeMl = requiredViralUnits / input.titerPerMl;
  if (!Number.isFinite(requiredViralUnits) || !Number.isFinite(volumeMl)) {
    return { error: "MOI plan overflows (volume is not finite); check MOI/cell count/titer magnitudes." };
  }
  return {
    requiredViralUnits,
    volumeMl,
    volumeUl: volumeMl * 1000,
    infectedPct: (1 - Math.exp(-input.targetMoi)) * 100,
  };
}
