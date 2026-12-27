// Gel Electrophoresis MW/bp Ladder Calibration, SDS-PAGE & Agarose Recipes (Roadmap D4-22).
import { centralTQuantile } from "../stats/distributions";
import type { TableData } from "../store/types";

export interface LadderBand {
  distanceMm: number;
  size: number;
}

export interface GelLadderInput {
  ladder: LadderBand[];
  unknowns: number[];
  unit?: "kDa" | "bp";
  alpha?: number;
}

export interface GelUnknownPrediction {
  distanceMm: number;
  predictedSize: number;
  piLow: number;
  piHigh: number;
  extrapolated: boolean;
}

export interface GelLadderResult {
  unit: "kDa" | "bp";
  slope: number;
  intercept: number;
  rSquared: number;
  residualSd: number;
  predictions: GelUnknownPrediction[];
  table: TableData;
}

export function fitGelLadder(input: GelLadderInput): GelLadderResult | { error: string } {
  const unit = input.unit ?? "kDa";
  const alpha = input.alpha ?? 0.05;
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { error: "Alpha must be strictly between 0 and 1." };
  }
  if (unit !== "kDa" && unit !== "bp") {
    return { error: 'Unit must be "kDa" or "bp".' };
  }
  if (!Array.isArray(input.ladder) || input.ladder.length < 3) {
    return { error: "Ladder calibration requires at least 3 standard bands." };
  }
  const unknowns = input.unknowns ?? [];
  if (!Array.isArray(unknowns)) {
    return { error: "Unknown band distances must be an array." };
  }

  const xs: number[] = [];
  const ys: number[] = [];
  let minD = Infinity;
  let maxD = -Infinity;
  for (let i = 0; i < input.ladder.length; i++) {
    const b = input.ladder[i]!;
    if (!Number.isFinite(b.distanceMm) || b.distanceMm < 0 || !Number.isFinite(b.size) || b.size <= 0) {
      return { error: `Ladder band ${i + 1} requires a non-negative distance and positive size.` };
    }
    xs.push(b.distanceMm);
    ys.push(Math.log10(b.size));
    if (b.distanceMm < minD) minD = b.distanceMm;
    if (b.distanceMm > maxD) maxD = b.distanceMm;
  }

  const n = xs.length;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i]! - meanX;
    const dy = ys[i]! - meanY;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  if (sxx <= 1e-12) {
    return { error: "Need at least 2 distinct ladder migration distances." };
  }

  const slope = sxy / sxx;
  if (slope >= 0) {
    return {
      error:
        "Ladder slope is not negative (size must decrease with migration distance); check for swapped columns.",
    };
  }
  const intercept = meanY - slope * meanX;
  const sse = Math.max(0, syy - slope * sxy);
  const df = n - 2;
  const residualSd = Math.sqrt(sse / df);
  const rSquared = syy > 0 ? Math.max(0, 1 - sse / syy) : 1;
  const tCrit = centralTQuantile(1 - alpha / 2, df);

  const predictions: GelUnknownPrediction[] = [];
  for (let i = 0; i < unknowns.length; i++) {
    const d = unknowns[i]!;
    if (!Number.isFinite(d) || d < 0) {
      return { error: `Unknown band ${i + 1} distance must be finite and non-negative.` };
    }
    const yHat = intercept + slope * d;
    const sePred = residualSd * Math.sqrt(1 + 1 / n + ((d - meanX) * (d - meanX)) / sxx);
    predictions.push({
      distanceMm: d,
      predictedSize: Math.pow(10, yHat),
      piLow: Math.pow(10, yHat - tCrit * sePred),
      piHigh: Math.pow(10, yHat + tCrit * sePred),
      extrapolated: d < minD || d > maxD,
    });
  }

  const table: TableData = {
    columns: [
      "Band",
      "Distance (mm)",
      `Predicted (${unit})`,
      `${Math.round((1 - alpha) * 100)}% PI Low`,
      `${Math.round((1 - alpha) * 100)}% PI High`,
      "Range",
    ],
    rows: predictions.map((p, idx) => [
      `Unknown ${idx + 1}`,
      p.distanceMm.toFixed(1),
      p.predictedSize.toFixed(2),
      p.piLow.toFixed(2),
      p.piHigh.toFixed(2),
      p.extrapolated ? "Extrapolated" : "Interpolated",
    ]),
  };

  return { unit, slope, intercept, rSquared, residualSd, predictions, table };
}

export interface SdsPageRecipeResult {
  acrylamideMl: number;
  tris15MMl: number;
  sds10PctMl: number;
  aps10PctMl: number;
  temedUl: number;
  waterMl: number;
  table: TableData;
}

export function computeSdsPageRecipe(input: {
  targetPct: number;
  volumeMl: number;
  stockPct?: 30 | 40;
}): SdsPageRecipeResult | { error: string } {
  const stockPct = input.stockPct ?? 30;
  if (!Number.isFinite(input.targetPct) || input.targetPct < 4 || input.targetPct > 20) {
    return { error: "Target acrylamide % must be between 4% and 20%." };
  }
  if (!Number.isFinite(input.volumeMl) || input.volumeMl <= 0) {
    return { error: "Gel volume must be positive." };
  }
  const v = input.volumeMl;
  const acrylamideMl = (input.targetPct / stockPct) * v;
  const tris15MMl = 0.25 * v;
  const sds10PctMl = 0.01 * v;
  const aps10PctMl = 0.01 * v;
  const temedUl = 0.4 * v;
  const waterMl = v - (acrylamideMl + tris15MMl + sds10PctMl + aps10PctMl) - temedUl / 1000;
  if (waterMl < 0) {
    return { error: `Cannot achieve ${input.targetPct}% gel from ${stockPct}% stock (negative water volume).` };
  }

  const table: TableData = {
    columns: ["Component", "Volume", "Units"],
    rows: [
      ["Gel type", "Resolving gel", "—"],
      [`${stockPct}% Acrylamide/Bis`, acrylamideMl.toFixed(2), "mL"],
      ["1.5 M Tris-HCl (pH 8.8)", tris15MMl.toFixed(2), "mL"],
      ["10% SDS", sds10PctMl.toFixed(2), "mL"],
      ["10% APS", aps10PctMl.toFixed(2), "mL"],
      ["Deionized Water", waterMl.toFixed(2), "mL"],
      ["TEMED", temedUl.toFixed(1), "µL"],
    ],
  };

  return { acrylamideMl, tris15MMl, sds10PctMl, aps10PctMl, temedUl, waterMl, table };
}

export interface AgaroseGelRecipeResult {
  agaroseGrams: number;
  tae50xMl: number;
  waterMl: number;
  dye10000xUl: number;
  recommendedPctRange: string | null;
  table: TableData;
}

export function computeAgaroseGelRecipe(input: {
  agarosePct: number;
  bufferVolumeMl: number;
  targetFragmentBp?: number;
}): AgaroseGelRecipeResult | { error: string } {
  if (!Number.isFinite(input.agarosePct) || input.agarosePct < 0.3 || input.agarosePct > 4.0) {
    return { error: "Agarose % must be between 0.3% and 4.0%." };
  }
  if (!Number.isFinite(input.bufferVolumeMl) || input.bufferVolumeMl <= 0) {
    return { error: "Buffer volume must be positive." };
  }
  const v = input.bufferVolumeMl;
  const agaroseGrams = (input.agarosePct / 100) * v;
  const tae50xMl = v / 50;
  const waterMl = v - tae50xMl;
  const dye10000xUl = v * 0.1;

  let recommendedPctRange: string | null = null;
  if (input.targetFragmentBp !== undefined && input.targetFragmentBp > 0) {
    const bp = input.targetFragmentBp;
    if (bp > 10000) recommendedPctRange = "0.5–0.7%";
    else if (bp >= 3000) recommendedPctRange = "0.7–1.0%";
    else if (bp >= 1000) recommendedPctRange = "1.0–1.2%";
    else if (bp >= 500) recommendedPctRange = "1.2–1.5%";
    else recommendedPctRange = "1.8–2.5%";
  }

  const table: TableData = {
    columns: ["Component", "Amount", "Units"],
    rows: [
      ["Agarose Powder", agaroseGrams.toFixed(2), "g"],
      ["50× TAE Stock", tae50xMl.toFixed(2), "mL"],
      ["Deionized Water", waterMl.toFixed(2), "mL"],
      ["10,000× DNA Dye", dye10000xUl.toFixed(1), "µL"],
    ],
  };

  return { agaroseGrams, tae50xMl, waterMl, dye10000xUl, recommendedPctRange, table };
}
