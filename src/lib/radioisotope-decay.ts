// Radioisotope Decay, Activity Unit Converter & Specific Activity Calculator (Roadmap D4-21).
import type { TableData } from "../store/types";

export interface IsotopePreset {
  id: string;
  symbol: string;
  halfLifeHours: number;
  displayHalfLife: string;
}

export const ISOTOPE_PRESETS: readonly IsotopePreset[] = [
  { id: "h3", symbol: "³H", halfLifeHours: 12.32 * 365.25 * 24, displayHalfLife: "12.32 y" },
  { id: "c14", symbol: "¹⁴C", halfLifeHours: 5730 * 365.25 * 24, displayHalfLife: "5,730 y" },
  { id: "p32", symbol: "³²P", halfLifeHours: 14.268 * 24, displayHalfLife: "14.268 d" },
  { id: "p33", symbol: "³³P", halfLifeHours: 25.35 * 24, displayHalfLife: "25.35 d" },
  { id: "s35", symbol: "³⁵S", halfLifeHours: 87.37 * 24, displayHalfLife: "87.37 d" },
  { id: "i125", symbol: "¹²⁵I", halfLifeHours: 59.407 * 24, displayHalfLife: "59.41 d" },
  { id: "f18", symbol: "¹⁸F", halfLifeHours: 109.77 / 60, displayHalfLife: "109.8 min" },
  { id: "tc99m", symbol: "⁹⁹ᵐTc", halfLifeHours: 6.0067, displayHalfLife: "6.01 h" },
  { id: "ga68", symbol: "⁶⁸Ga", halfLifeHours: 67.71 / 60, displayHalfLife: "67.7 min" },
  { id: "zr89", symbol: "⁸⁹Zr", halfLifeHours: 78.41, displayHalfLife: "78.41 h" },
  { id: "lu177", symbol: "¹⁷⁷Lu", halfLifeHours: 6.647 * 24, displayHalfLife: "6.647 d" },
];

export interface IsotopeDecayInput {
  initialActivity: number;
  elapsedHours: number;
  halfLifeHours: number;
  unit?: string;
  targetActivity?: number;
}

export interface IsotopeDecayResult {
  decayConstantPerHour: number;
  halfLivesElapsed: number;
  remainingFraction: number;
  remainingPct: number;
  activityNow: number;
  unit: string;
  timeToTargetHours: number | null;
  table: TableData;
}

export function computeIsotopeDecay(
  input: IsotopeDecayInput,
): IsotopeDecayResult | { error: string } {
  const unit = input.unit?.trim() || "mCi";
  if (!Number.isFinite(input.initialActivity) || input.initialActivity <= 0) {
    return { error: "Initial activity must be a positive finite number." };
  }
  if (!Number.isFinite(input.halfLifeHours) || input.halfLifeHours <= 0) {
    return { error: "Half-life must be a positive finite number." };
  }
  if (!Number.isFinite(input.elapsedHours)) {
    return { error: "Elapsed time must be finite." };
  }

  if (input.targetActivity !== undefined) {
    if (
      !Number.isFinite(input.targetActivity) ||
      input.targetActivity <= 0 ||
      input.targetActivity >= input.initialActivity
    ) {
      return { error: "Target activity must be positive and below the initial activity." };
    }
  }
  const decayConstantPerHour = Math.LN2 / input.halfLifeHours;
  const halfLivesElapsed = input.elapsedHours / input.halfLifeHours;
  const remainingFraction = Math.pow(0.5, halfLivesElapsed);
  const remainingPct = remainingFraction * 100;
  const activityNow = input.initialActivity * remainingFraction;
  if (!Number.isFinite(activityNow) || !Number.isFinite(remainingFraction)) {
    return { error: "Decay calculation overflowed; check elapsed time / half-life magnitudes." };
  }

  let timeToTargetHours: number | null = null;
  if (input.targetActivity !== undefined) {
    timeToTargetHours =
      Math.log(input.initialActivity / input.targetActivity) / decayConstantPerHour;
  }

  const rows: string[][] = [
    ["Initial Activity (A0)", input.initialActivity.toFixed(3), unit],
    ["Half-Life (t½)", input.halfLifeHours.toFixed(3), "h"],
    ["Elapsed Time", input.elapsedHours.toFixed(3), "h"],
    ["Half-Lives Elapsed", halfLivesElapsed.toFixed(3), "—"],
    [
      "Remaining Fraction",
      `${remainingPct.toFixed(2)}%`,
      input.elapsedHours < 0 ? "back-decay (negative elapsed)" : "—",
    ],
    ["Current Activity", activityNow.toFixed(3), unit],
  ];
  if (timeToTargetHours !== null) {
    rows.push(["Time to Target", timeToTargetHours.toFixed(2), "h"]);
  }

  const table: TableData = {
    columns: ["Parameter", "Value", "Units"],
    rows,
  };

  return {
    decayConstantPerHour,
    halfLivesElapsed,
    remainingFraction,
    remainingPct,
    activityNow,
    unit,
    timeToTargetHours,
    table,
  };
}

export type ActivityUnit = "Bq" | "kBq" | "MBq" | "GBq" | "uCi" | "mCi" | "Ci" | "dpm";

const TO_BQ: Record<ActivityUnit, number> = {
  Bq: 1,
  kBq: 1e3,
  MBq: 1e6,
  GBq: 1e9,
  uCi: 3.7e4,
  mCi: 3.7e7,
  Ci: 3.7e10,
  dpm: 1 / 60,
};

export interface RadioactivityConversionResult {
  bq: number;
  conversions: Record<ActivityUnit, number>;
  table: TableData;
}

export function convertRadioactivity(
  value: number,
  fromUnit: ActivityUnit,
): RadioactivityConversionResult | { error: string } {
  if (!Number.isFinite(value) || value < 0) {
    return { error: "Activity value must be a non-negative finite number." };
  }
  if (!Object.prototype.hasOwnProperty.call(TO_BQ, fromUnit)) {
    return { error: `Unknown activity unit "${String(fromUnit)}".` };
  }
  const factor = TO_BQ[fromUnit];
  const bq = value * factor;
  if (!Number.isFinite(bq)) {
    return { error: "Activity conversion overflowed." };
  }
  const units = Object.keys(TO_BQ) as ActivityUnit[];
  const conversions = {} as Record<ActivityUnit, number>;
  const rows: string[][] = [];
  for (const u of units) {
    const converted = bq / TO_BQ[u];
    conversions[u] = converted;
    const formatted =
      converted !== 0 && (Math.abs(converted) >= 1e5 || Math.abs(converted) < 1e-2)
        ? converted.toExponential(3)
        : converted.toFixed(3);
    rows.push([u, formatted]);
  }

  const table: TableData = {
    columns: ["Unit", "Value"],
    rows,
  };

  return { bq, conversions, table };
}

export interface SpecificActivityInput {
  stockActivityConcMciPerMl: number;
  specificActivityCiPerMmol: number;
  decayFraction?: number;
  /**
   * Whether the stock concentration was measured at the SA reference time
   * (default) or now, after decay. The molarity math differs by the decay
   * fraction; the dialog labels state which is assumed.
   */
  stockConcTiming?: "reference" | "now";
  targetNanoMolar?: number;
  /** Whether the target concentration is hot (labeled, default) or total ligand. */
  targetBasis?: "hot" | "total";
  finalVolumeUl?: number;
}

export interface SpecificActivityResult {
  totalMolarityMicroMolar: number;
  hotMolarityMicroMolar: number;
  effectiveSpecificActivityCiPerMmol: number;
  effectiveSpecificActivityGbqPerUmol: number;
  stockVolumeNeededUl: number | null;
  table: TableData;
}

export function computeSpecificActivity(
  input: SpecificActivityInput,
): SpecificActivityResult | { error: string } {
  const decayFraction = input.decayFraction ?? 1.0;
  if (
    !Number.isFinite(input.stockActivityConcMciPerMl) ||
    input.stockActivityConcMciPerMl <= 0
  ) {
    return { error: "Stock activity concentration must be positive." };
  }
  if (
    !Number.isFinite(input.specificActivityCiPerMmol) ||
    input.specificActivityCiPerMmol <= 0
  ) {
    return { error: "Specific activity must be positive." };
  }
  if (!Number.isFinite(decayFraction) || decayFraction <= 0 || decayFraction > 1) {
    return { error: "Decay fraction must be in (0, 1]." };
  }

  if (
    (input.targetNanoMolar === undefined) !== (input.finalVolumeUl === undefined)
  ) {
    return { error: "Provide both target concentration and final volume, or neither." };
  }
  if (
    input.targetNanoMolar !== undefined &&
    (!Number.isFinite(input.targetNanoMolar) ||
      input.targetNanoMolar <= 0 ||
      !Number.isFinite(input.finalVolumeUl!) ||
      input.finalVolumeUl! <= 0)
  ) {
    return { error: "Target concentration and final volume must be positive." };
  }
  // (mCi/mL) / (Ci/mmol) = (1e-3 Ci/mL) / (Ci/mmol) = 1e-3 mmol/mL = 1 mM = 1000 µM.
  // If the stock concentration was measured now (decayed), total molarity
  // uses the decayed effective SA; at reference time it uses nominal SA.
  const timing = input.stockConcTiming ?? "reference";
  const totalMolarityMicroMolar =
    (input.stockActivityConcMciPerMl /
      (input.specificActivityCiPerMmol * (timing === "now" ? decayFraction : 1))) *
    1000;
  const hotMolarityMicroMolar = totalMolarityMicroMolar * decayFraction;
  const effectiveSpecificActivityCiPerMmol = input.specificActivityCiPerMmol * decayFraction;
  // 1 Ci/mmol = 37 GBq/mmol = 0.037 GBq/µmol
  const effectiveSpecificActivityGbqPerUmol = effectiveSpecificActivityCiPerMmol * 0.037;

  let stockVolumeNeededUl: number | null = null;
  if (input.targetNanoMolar !== undefined && input.finalVolumeUl !== undefined) {
    const basisMolarityMicroMolar =
      (input.targetBasis ?? "hot") === "hot"
        ? hotMolarityMicroMolar
        : totalMolarityMicroMolar;
    const stockNanoMolar = basisMolarityMicroMolar * 1000;
    stockVolumeNeededUl = (input.targetNanoMolar / stockNanoMolar) * input.finalVolumeUl;
    if (!Number.isFinite(stockVolumeNeededUl)) {
      return { error: "Stock volume calculation overflowed." };
    }
  }

  const rows: string[][] = [
    ["Total Ligand Molarity", totalMolarityMicroMolar.toFixed(3), "µM"],
    ["Hot (Labeled) Molarity", hotMolarityMicroMolar.toFixed(3), "µM"],
    ["Effective Specific Activity", effectiveSpecificActivityCiPerMmol.toFixed(3), "Ci/mmol"],
    ["Effective Specific Activity (SI)", effectiveSpecificActivityGbqPerUmol.toFixed(3), "GBq/µmol"],
  ];
  if (stockVolumeNeededUl !== null) {
    rows.push(["Stock Volume Needed", stockVolumeNeededUl.toFixed(3), "µL"]);
  }

  const table: TableData = {
    columns: ["Parameter", "Value", "Units"],
    rows,
  };

  return {
    totalMolarityMicroMolar,
    hotMolarityMicroMolar,
    effectiveSpecificActivityCiPerMmol,
    effectiveSpecificActivityGbqPerUmol,
    stockVolumeNeededUl,
    table,
  };
}
