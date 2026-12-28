// HTS Assay Z'-Factor, SSMD & Hit Calling Calculator (Roadmap D4-58).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseNumberList(
  text: string,
): { ok: true; values: number[] } | { ok: false; error: string } {
  const tokens = text
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  if (tokens.length === 0) {
    return { ok: false, error: "Enter at least 3 numeric values." };
  }
  const values: number[] = [];
  for (const tok of tokens) {
    const v = parseStrictFinite(tok);
    if (v === null) {
      return { ok: false, error: `Invalid numeric value: "${tok}".` };
    }
    values.push(v);
  }
  return { ok: true, values };
}

function meanAndSd(arr: number[]): { mean: number; sd: number } {
  const n = arr.length;
  // Scale by max |value| first: naive sums/squares overflow to
  // Infinity/NaN for large-but-finite wells (e.g. 1e200), turning a
  // huge separation into SSMD 0 / Z' -Infinity. Results are
  // scale-invariant, so rescale at the end.
  const scale = arr.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  if (scale === 0) return { mean: 0, sd: 0 };
  const scaled = arr.map((v) => v / scale);
  const meanS = scaled.reduce((s, v) => s + v, 0) / n;
  const ss = scaled.reduce((s, v) => s + (v - meanS) * (v - meanS), 0);
  return { mean: meanS * scale, sd: Math.sqrt(ss / (n - 1)) * scale };
}

function medianOf(arr: number[]): number {
  const sorted = arr.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : sorted[mid - 1] / 2 + sorted[mid] / 2;
}

export type ZPrimeResult =
  | {
      ok: true;
      meanPos: number;
      sdPos: number;
      meanNeg: number;
      sdNeg: number;
      zPrime: number;
      sToB: number | null;
      sToN: number;
      signalWindow: number;
      grade: "Excellent (≥0.5)" | "Marginal (0–0.5)" | "Unusable (<0)";
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeZPrime(pos: number[], neg: number[]): ZPrimeResult {
  if (pos.length < 3 || neg.length < 3) {
    return { ok: false, error: "At least 3 positive and 3 negative control values are required." };
  }
  if (pos.some((v) => !Number.isFinite(v)) || neg.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All control values must be finite numbers." };
  }
  const { mean: meanPos, sd: sdPos } = meanAndSd(pos);
  const { mean: meanNeg, sd: sdNeg } = meanAndSd(neg);
  if (![meanPos, sdPos, meanNeg, sdNeg].every(Number.isFinite)) {
    return { ok: false, error: "Z' result is out of range (overflow); check control magnitudes." };
  }
  const gap = Math.abs(meanPos - meanNeg);
  if (!(gap > 0)) {
    return { ok: false, error: "Positive and negative control means must differ." };
  }
  if (!(sdPos > 0) || !(sdNeg > 0)) {
    return { ok: false, error: "Control SDs must be > 0." };
  }
  const zPrime = 1 - (3 * (sdPos + sdNeg)) / gap;
  // S/B is only meaningful for positive raw signals; with
  // background-subtracted (negative) means it produced huge/negative
  // ratios instead of "not applicable".
  const sToBRaw = meanPos > 0 && meanNeg > 0 ? meanPos / meanNeg : null;
  const sToB = sToBRaw !== null && Number.isFinite(sToBRaw) ? sToBRaw : null;
  const sToN = gap / sdNeg;
  // Signal window denominator is the SD of the HIGH signal, whichever
  // control that is; using sdPos unconditionally inflated SW for
  // inhibition assays (positive control = low signal).
  const sdHigh = meanPos > meanNeg ? sdPos : sdNeg;
  const signalWindow = (gap - 3 * (sdPos + sdNeg)) / sdHigh;
  if (![zPrime, sToN, signalWindow].every(Number.isFinite)) {
    return { ok: false, error: "Z' result is out of range (overflow); check control magnitudes." };
  }
  const grade =
    zPrime >= 0.5 ? "Excellent (≥0.5)" : zPrime >= 0 ? "Marginal (0–0.5)" : "Unusable (<0)";

  return {
    ok: true,
    meanPos,
    sdPos,
    meanNeg,
    sdNeg,
    zPrime,
    sToB,
    sToN,
    signalWindow,
    grade,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Z'-factor", zPrime.toFixed(4), grade],
        ["S/B ratio", sToB !== null ? sToB.toFixed(2) : "—", "mean+ / mean−"],
        ["S/N ratio", sToN.toFixed(2), "|Δmean| / SD−"],
        ["Signal window (SW)", signalWindow.toFixed(2), "(|Δmean| − 3(SD++SD−))/SD(high)"],
      ],
    },
  };
}

export type SsmdResult =
  | {
      ok: true;
      ssmd: number;
      grade: "Extremely Strong" | "Strong" | "Moderate" | "Weak";
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeSsmd(pos: number[], neg: number[]): SsmdResult {
  if (pos.length < 3 || neg.length < 3) {
    return { ok: false, error: "At least 3 positive and 3 negative control values are required." };
  }
  if (pos.some((v) => !Number.isFinite(v)) || neg.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All control values must be finite numbers." };
  }
  const { mean: meanPos, sd: sdPos } = meanAndSd(pos);
  const { mean: meanNeg, sd: sdNeg } = meanAndSd(neg);
  // Scaled SD can still overflow when the true SD exceeds float range;
  // without this, diff/Infinity reported SSMD 0 "Weak".
  if (![meanPos, sdPos, meanNeg, sdNeg].every(Number.isFinite)) {
    return { ok: false, error: "SSMD result is out of range (overflow); check control magnitudes." };
  }
  const denom = Math.hypot(sdPos, sdNeg); // overflow-safe sqrt(sdP^2+sdN^2)
  if (!(denom > 0)) {
    return { ok: false, error: "Combined control variance must be > 0." };
  }
  const ssmd = (meanPos - meanNeg) / denom;
  if (!Number.isFinite(ssmd)) {
    return { ok: false, error: "SSMD result is out of range (overflow); check control magnitudes." };
  }
  const absS = Math.abs(ssmd);
  const grade =
    absS >= 5 ? "Extremely Strong" : absS >= 3 ? "Strong" : absS >= 2 ? "Moderate" : "Weak";

  return {
    ok: true,
    ssmd,
    grade,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["SSMD", ssmd.toFixed(3), grade],
        ["Positive mean ± SD", `${meanPos.toFixed(2)} ± ${sdPos.toFixed(2)}`, `n = ${pos.length}`],
        ["Negative mean ± SD", `${meanNeg.toFixed(2)} ± ${sdNeg.toFixed(2)}`, `n = ${neg.length}`],
      ],
    },
  };
}

export type HitCallResult =
  | {
      ok: true;
      n: number;
      classicalCutoff: number;
      classicalHits: number;
      classicalRatePct: number;
      robustCutoff: number;
      robustHits: number;
      robustRatePct: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeHitCalling(
  wells: number[],
  k: number,
  direction: "high" | "low",
): HitCallResult {
  if (wells.length < 3) {
    return { ok: false, error: "At least 3 sample well values are required." };
  }
  if (!Number.isFinite(k) || k <= 0) {
    return { ok: false, error: "Threshold multiplier k must be finite and > 0." };
  }
  if (direction !== "high" && direction !== "low") {
    return { ok: false, error: `Hit direction must be "high" or "low", got "${String(direction)}".` };
  }
  if (wells.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All sample well values must be finite numbers." };
  }
  const n = wells.length;
  const { mean, sd } = meanAndSd(wells);
  if (!Number.isFinite(mean) || !Number.isFinite(sd)) {
    return { ok: false, error: "Hit cutoff is out of range (overflow); check well magnitudes." };
  }
  const med = medianOf(wells);
  const mad = medianOf(wells.map((v) => Math.abs(v - med)));
  const madScaled = 1.4826 * mad;

  const sign = direction === "high" ? 1 : -1;
  const classicalCutoff = mean + sign * k * sd;
  const robustCutoff = med + sign * k * madScaled;

  if (![classicalCutoff, robustCutoff].every(Number.isFinite)) {
    return { ok: false, error: "Hit cutoff is out of range (overflow); check well magnitudes." };
  }
  // Strict exceedance: with SD = 0 or MAD = 0 (all/mostly identical
  // wells) the cutoff equals the mean/median and >= / <= called every
  // well a hit (100% hit rate on identical wells).
  const isHit = (v: number, cut: number) => (direction === "high" ? v > cut : v < cut);
  const classicalHits = wells.filter((v) => isHit(v, classicalCutoff)).length;
  const robustHits = wells.filter((v) => isHit(v, robustCutoff)).length;

  return {
    ok: true,
    n,
    classicalCutoff,
    classicalHits,
    classicalRatePct: (100 * classicalHits) / n,
    robustCutoff,
    robustHits,
    robustRatePct: (100 * robustHits) / n,
    tableData: {
      columns: ["Method", "Cutoff", "Hits / Rate"],
      rows: [
        ["Classical (mean ± k·SD)", classicalCutoff.toFixed(3), `${classicalHits}/${n} (${((100 * classicalHits) / n).toFixed(1)}%)`],
        ["Robust (median ± k·MAD)", robustCutoff.toFixed(3), `${robustHits}/${n} (${((100 * robustHits) / n).toFixed(1)}%)`],
      ],
    },
  };
}
