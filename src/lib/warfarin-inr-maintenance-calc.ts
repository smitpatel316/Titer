// Warfarin weekly % adjustment, daily split schedule & Rosendaal TTR (Roadmap D4-253).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface WarfarinAdjResult {
  newWeeklyMg: number;
  pctChange: number;
  guidance: string;
  tableData: TableData;
}

export function computeWarfarinWeeklyAdjPct(input: {
  currentWeeklyMg: number;
  measuredInr: number;
}): Result<WarfarinAdjResult> {
  const { currentWeeklyMg, measuredInr } = input ?? {};
  if (!Number.isFinite(currentWeeklyMg) || currentWeeklyMg <= 0 || !Number.isFinite(measuredInr) || measuredInr <= 0) {
    return { ok: false, error: "Require weekly dose > 0 mg and INR > 0." };
  }
  // Standard target INR 2.0-3.0 adjustment tiers
  let pctChange = 0;
  let guidance = "Maintain current weekly dose";
  if (measuredInr < 1.5) {
    pctChange = 15;
    guidance = "Increase weekly dose by 10–20%";
  } else if (measuredInr < 2.0) {
    pctChange = 10;
    guidance = "Increase weekly dose by 5–10%";
  } else if (measuredInr <= 3.0) {
    pctChange = 0;
  } else if (measuredInr <= 3.5) {
    pctChange = -7.5;
    guidance = "Decrease weekly dose by 5–10%";
  } else if (measuredInr <= 4.0) {
    pctChange = -12.5;
    guidance = "Hold 0–1 dose, decrease 10–15%";
  } else if (measuredInr <= 10.0) {
    pctChange = -20;
    guidance = "Hold 1–2 doses, decrease 15–25% & recheck";
  } else {
    // Sweep195: INR > 10 is not the same tier as INR 4.1.
    pctChange = -20;
    guidance = "Hold warfarin, give oral vitamin K per protocol & urgent recheck (INR > 10)";
  }
  const newWeeklyMg = currentWeeklyMg * (1 + pctChange / 100);

  const tableData: TableData = {
    columns: ["Warfarin Weekly Adjustment (INR 2–3)", "Value"],
    rows: [
      ["Measured INR", measuredInr.toFixed(2)],
      ["Suggested % Change", `${pctChange >= 0 ? "+" : ""}${pctChange.toFixed(1)}%`],
      ["New Weekly Dose", `${newWeeklyMg.toFixed(1)} mg/week`],
      ["Clinical Guidance", guidance],
    ],
  };

  return finiteOk({ ok: true, newWeeklyMg, pctChange, guidance, tableData });
}

export interface WarfarinSplitResult {
  avgDailyMg: number;
  lowDayMg: number;
  highDayMg: number;
  highDaysPerWeek: number;
  lowDaysPerWeek: number;
  totalScheduledMg: number;
  tableData: TableData;
}

export function computeWarfarinSplitDailyRegimen(input: {
  weeklyMg: number;
  tabletStepMg?: number;
}): Result<WarfarinSplitResult> {
  const weeklyMg = input?.weeklyMg;
  const tabletStepMg = input?.tabletStepMg ?? 2.5;
  if (!Number.isFinite(weeklyMg) || weeklyMg <= 0 || !Number.isFinite(tabletStepMg) || tabletStepMg <= 0) {
    return { ok: false, error: "Require weekly dose > 0 mg and tablet step > 0 mg." };
  }
  // Sweep195: a step larger than the whole weekly dose schedules either
  // double the dose (one high day) or 0 mg every day.
  if (tabletStepMg > weeklyMg) {
    return { ok: false, error: "Tablet step exceeds the weekly dose; use a smaller tablet step." };
  }
  const avgDailyMg = weeklyMg / 7;
  const lowDayMg = Math.floor(avgDailyMg / tabletStepMg) * tabletStepMg;
  const highDayMg = lowDayMg + tabletStepMg;
  const remainder = weeklyMg - 7 * lowDayMg;
  const highDaysPerWeek = Math.min(7, Math.max(0, Math.round(remainder / tabletStepMg)));
  const lowDaysPerWeek = 7 - highDaysPerWeek;
  const totalScheduledMg = highDaysPerWeek * highDayMg + lowDaysPerWeek * lowDayMg;

  const tableData: TableData = {
    columns: ["Warfarin 7-Day Split Schedule", "Value"],
    rows: [
      ["Average Daily Dose", `${avgDailyMg.toFixed(2)} mg/day`],
      [`${highDaysPerWeek} days/wk`, `${highDayMg.toFixed(1)} mg`],
      [`${lowDaysPerWeek} days/wk`, `${lowDayMg.toFixed(1)} mg`],
      ["Scheduled Total", `${totalScheduledMg.toFixed(1)} mg/week (target ${weeklyMg.toFixed(1)})`],
    ],
  };

  return finiteOk({ ok: true, avgDailyMg, lowDayMg, highDayMg, highDaysPerWeek, lowDaysPerWeek, totalScheduledMg, tableData });
}

export interface WarfarinTtrResult {
  daysInRange: number;
  ttrPct: number;
  tableData: TableData;
}

export function computeWarfarinTtrRosendaal(input: {
  inr1: number;
  inr2: number;
  intervalDays: number;
  lowTarget?: number;
  highTarget?: number;
}): Result<WarfarinTtrResult> {
  const { inr1, inr2, intervalDays } = input ?? {};
  const lo = input?.lowTarget ?? 2.0;
  const hi = input?.highTarget ?? 3.0;
  if (
    ![inr1, inr2, intervalDays, lo, hi].every(Number.isFinite) ||
    inr1 <= 0 || inr2 <= 0 || intervalDays <= 0 || lo >= hi
  ) {
    return { ok: false, error: "Require INR > 0, interval days > 0, and lowTarget < highTarget." };
  }
  // Exact linear interpolation fraction inside [lo, hi]
  let frac = 0;
  if (Math.abs(inr2 - inr1) < 1e-12) {
    frac = inr1 >= lo && inr1 <= hi ? 1 : 0;
  } else {
    const a = Math.min(inr1, inr2);
    const b = Math.max(inr1, inr2);
    const overlap = Math.max(0, Math.min(b, hi) - Math.max(a, lo));
    frac = overlap / (b - a);
  }
  const daysInRange = frac * intervalDays;
  const ttrPct = frac * 100;

  const tableData: TableData = {
    columns: ["Rosendaal Interval TTR", "Value"],
    rows: [
      [`Interval (${inr1.toFixed(2)} → ${inr2.toFixed(2)})`, `${intervalDays} days`],
      ["Time in Therapeutic Range", `${daysInRange.toFixed(1)} days (${ttrPct.toFixed(1)}%)`],
    ],
  };

  return finiteOk({ ok: true, daysInRange, ttrPct, tableData });
}
