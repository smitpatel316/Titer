// Circular & Directional Statistics: Rayleigh, V-Test, von Mises & Watson-Williams (Roadmap S2-52).
import { centralFCdf, normalCdf } from "../distributions";
import type { TableData } from "../../store/types";

export type CircularUnit = "degrees" | "radians" | "hours24";

export interface CircularStatsOptions {
  unit?: CircularUnit;
  expectedAngle?: number;
  compareAngles?: number[];
  alpha?: number;
}

export interface CircularStatsResult {
  n: number;
  unit: CircularUnit;
  alpha: number;
  meanDefined: boolean;
  meanRad: number;
  meanDeg: number;
  meanHours24: number;
  resultantR: number;
  rBar: number;
  circularVariance: number;
  circularSdDeg: number;
  kappa: number;
  rayleighZ: number;
  rayleighP: number;
  directed: boolean;
  vTest: { vStat: number; vU: number; pValue: number } | null;
  watsonWilliams: {
    f: number;
    df1: number;
    df2: number;
    pValue: number;
    significant: boolean;
    pooledKappa: number;
    assumptionMet: boolean;
  } | null;
  table: TableData;
}

const TWO_PI = 2 * Math.PI;

function toRadians(val: number, unit: CircularUnit): number {
  if (unit === "degrees") return (val * Math.PI) / 180;
  if (unit === "hours24") return (val * Math.PI) / 12;
  return val;
}

function wrapTwoPi(rad: number): number {
  let w = rad % TWO_PI;
  if (w < 0) w += TWO_PI;
  if (Math.abs(w - TWO_PI) < 1e-12) w = 0;
  return w;
}

// Best & Fisher (1981) piecewise MLE approximation for von Mises concentration κ
function estimateKappa(rBar: number): number {
  if (rBar >= 1 - 1e-12) return Infinity; // perfectly concentrated; no finite MLE
  if (rBar >= 0.999999) return 1 / (2 * (1 - rBar));
  if (rBar < 0.53) {
    return 2 * rBar + rBar * rBar * rBar + (5 * Math.pow(rBar, 5)) / 6;
  }
  if (rBar < 0.85) {
    return -0.4 + 1.39 * rBar + 0.43 / (1 - rBar);
  }
  return 1 / (rBar * rBar * rBar - 4 * rBar * rBar + 3 * rBar);
}

function resultantComponents(radList: number[]): { c: number; s: number; r: number } {
  let c = 0;
  let s = 0;
  for (const rad of radList) {
    c += Math.cos(rad);
    s += Math.sin(rad);
  }
  return { c, s, r: Math.hypot(c, s) };
}

function fmtP(p: number): string {
  if (!Number.isFinite(p)) return "—";
  if (p > 0 && p < 0.0001) return p.toExponential(2);
  return p.toFixed(4);
}

export function runCircularStats(
  angles: number[],
  opts: CircularStatsOptions = {},
): CircularStatsResult | { error: string } {
  const unit: CircularUnit = opts.unit ?? "degrees";
  const alpha = opts.alpha ?? 0.05;

  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { error: "Alpha must be strictly between 0 and 1." };
  }
  if (!Array.isArray(angles) || angles.length < 3) {
    return { error: "Circular statistics require at least 3 angles." };
  }
  for (let i = 0; i < angles.length; i++) {
    if (!Number.isFinite(angles[i])) {
      return { error: `Angle ${i + 1} is not a finite number.` };
    }
  }

  const n = angles.length;
  const rads = angles.map((a) => toRadians(a, unit));
  const { c, s, r } = resultantComponents(rads);
  const rBar = r / n;
  const meanDefined = r > 1e-12;
  const meanRad = meanDefined ? wrapTwoPi(Math.atan2(s, c)) : 0;
  const meanDeg = (meanRad * 180) / Math.PI;
  const meanHours24 = (meanRad * 12) / Math.PI;
  const circularVariance = Math.max(0, 1 - rBar);
  const circularSdDeg =
    rBar > 1e-12 ? Math.sqrt(Math.max(0, -2 * Math.log(Math.min(1, rBar)))) * (180 / Math.PI) : Infinity;
  const kappa = estimateKappa(rBar);

  // Zar / Mardia finite-sample Rayleigh approximation
  const rayleighZ = n * rBar * rBar;
  const disc = Math.max(0, 1 + 4 * n + 4 * (n * n - r * r));
  const rayleighP = Math.max(0, Math.min(1, Math.exp(Math.sqrt(disc) - (1 + 2 * n))));
  const directed = rayleighP < alpha;

  let vTest: CircularStatsResult["vTest"] = null;
  if (opts.expectedAngle !== undefined) {
    if (!Number.isFinite(opts.expectedAngle)) {
      return { error: "Expected angle for V-test must be finite." };
    }
    const expRad = toRadians(opts.expectedAngle, unit);
    const vStat = c * Math.cos(expRad) + s * Math.sin(expRad);
    const vU = vStat * Math.sqrt(2 / n);
    const pValue = Math.max(0, Math.min(1, 1 - normalCdf(vU)));
    vTest = { vStat, vU, pValue };
  }

  let watsonWilliams: CircularStatsResult["watsonWilliams"] = null;
  if (opts.compareAngles !== undefined) {
    if (!Array.isArray(opts.compareAngles) || opts.compareAngles.length < 3) {
      return { error: "Comparison group for Watson-Williams test needs at least 3 angles." };
    }
    for (let i = 0; i < opts.compareAngles.length; i++) {
      if (!Number.isFinite(opts.compareAngles[i])) {
        return { error: `Comparison angle ${i + 1} is not finite.` };
      }
    }
    const rads2 = opts.compareAngles.map((a) => toRadians(a, unit));
    const res2 = resultantComponents(rads2);
    const cTot = c + res2.c;
    const sTot = s + res2.s;
    const rTot = Math.hypot(cTot, sTot);
    const N = n + rads2.length;
    const rBarAvg = (r + res2.r) / N;
    const kAvg = estimateKappa(rBarAvg);
    // Watson-Williams F approximation requires high common concentration
    // (kappa >= ~2); at low kappa the K correction explodes and fabricates
    // significance for near-uniform groups, so gate instead of reporting p.
    const assumptionMet = kAvg >= 2;
    const K = Number.isFinite(kAvg) && kAvg > 0 ? 1 + 3 / (8 * kAvg) : 1;
    const denom = N - r - res2.r;
    const f = denom > 1e-12 ? (K * (N - 2) * Math.max(0, r + res2.r - rTot)) / denom : Infinity;
    const pValue = !assumptionMet
      ? Number.NaN
      : Number.isFinite(f)
        ? Math.max(0, Math.min(1, 1 - centralFCdf(f, 1, N - 2)))
        : 0;
    watsonWilliams = {
      f,
      df1: 1,
      df2: N - 2,
      pValue,
      significant: assumptionMet && pValue < alpha,
      pooledKappa: kAvg,
      assumptionMet,
    };
  }

  const meanDisplay = !meanDefined
    ? "undefined (R ≈ 0)"
    : unit === "hours24"
      ? `${meanHours24.toFixed(2)} h`
      : unit === "radians"
        ? `${meanRad.toFixed(3)} rad`
        : `${meanDeg.toFixed(1)}°`;

  const rows: string[][] = [
    ["Sample Size (n)", String(n), unit],
    [
      "Circular Mean",
      meanDisplay,
      meanDefined ? `Deg: ${meanDeg.toFixed(1)}°, Time: ${meanHours24.toFixed(2)} h` : "No mean direction",
    ],
    ["Resultant Length (R̄)", rBar.toFixed(4), `R = ${r.toFixed(3)}`],
    ["Circular SD", Number.isFinite(circularSdDeg) ? `${circularSdDeg.toFixed(2)}°` : "∞", `Var = ${circularVariance.toFixed(4)}`],
    ["von Mises κ", Number.isFinite(kappa) ? kappa.toFixed(3) : "∞", "Concentration"],
    ["Rayleigh Test (z)", rayleighZ.toFixed(3), `p = ${fmtP(rayleighP)} (${directed ? "Directed" : "Uniform"})`],
  ];
  if (vTest) {
    rows.push([
      "V-Test (u)",
      vTest.vU.toFixed(3),
      `p = ${fmtP(vTest.pValue)}${n < 10 ? " (normal approximation; small n)" : ""}`,
    ]);
  }
  if (watsonWilliams) {
    rows.push([
      "Watson-Williams F",
      Number.isFinite(watsonWilliams.f) ? watsonWilliams.f.toFixed(2) : "∞",
      watsonWilliams.assumptionMet
        ? `p = ${fmtP(watsonWilliams.pValue)}`
        : `assumption not met (pooled κ = ${watsonWilliams.pooledKappa.toFixed(2)} < 2); p not reported`,
    ]);
  }

  const table: TableData = {
    columns: ["Metric", "Value", "Units / Notes"],
    rows,
  };

  return {
    n,
    unit,
    alpha,
    meanDefined,
    meanRad,
    meanDeg,
    meanHours24,
    resultantR: r,
    rBar,
    circularVariance,
    circularSdDeg,
    kappa,
    rayleighZ,
    rayleighP,
    directed,
    vTest,
    watsonWilliams,
    table,
  };
}
