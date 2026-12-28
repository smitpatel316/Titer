// Implantable Osmotic Minipump Formulation, Steady-State Css & Thermal Rate (Roadmap D4-85).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type OsmoticFillResult =
  | {
      ok: true;
      fillConcMgMl: number;
      deliveryRateUgHr: number;
      durationDays: number;
      totalSolutionMl: number;
      totalApiMg: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeOsmoticFill(input: {
  targetDoseMgKgDay: number;
  bodyMassG: number;
  pumpRateUlHr: number;
  reservoirUl: number;
  nPumps?: number;
  overfillPct?: number;
}): OsmoticFillResult {
  const { targetDoseMgKgDay, bodyMassG, pumpRateUlHr, reservoirUl, nPumps = 1, overfillPct = 15 } = input;
  if (![targetDoseMgKgDay, bodyMassG, pumpRateUlHr, reservoirUl, nPumps, overfillPct].every(Number.isFinite)) {
    return { ok: false, error: "All osmotic pump inputs must be finite numbers." };
  }
  if (targetDoseMgKgDay <= 0 || bodyMassG <= 0 || pumpRateUlHr <= 0 || reservoirUl <= 0) {
    return { ok: false, error: "Dose, body mass, pump rate, and reservoir volume must be > 0." };
  }
  if (!Number.isInteger(nPumps) || nPumps < 1) {
    return { ok: false, error: "Number of pumps must be an integer ≥ 1." };
  }
  if (overfillPct < 0) {
    return { ok: false, error: "Overfill % must be ≥ 0." };
  }
  const deliveryRateUgHr = (targetDoseMgKgDay * (bodyMassG / 1000) * 1000) / 24;
  const fillConcMgMl = deliveryRateUgHr / pumpRateUlHr; // ug/uL == mg/mL
  const durationDays = reservoirUl / (pumpRateUlHr * 24);
  const totalSolutionMl = nPumps * (reservoirUl / 1000) * (1 + overfillPct / 100);
  const totalApiMg = fillConcMgMl * totalSolutionMl;

  return {
    ok: true,
    fillConcMgMl,
    deliveryRateUgHr,
    durationDays,
    totalSolutionMl,
    totalApiMg,
    tableData: {
      columns: ["Parameter", "Value", "Units"],
      rows: [
        ["Fill Concentration", fillConcMgMl.toPrecision(4), "mg/mL"],
        ["Delivery Rate", deliveryRateUgHr.toPrecision(4), "µg/h"],
        ["Nominal Duration", durationDays.toFixed(1), "days"],
        ["Total Solution (+overfill)", totalSolutionMl.toFixed(2), `mL (${nPumps} pumps)`],
        ["Total API Mass", totalApiMg.toFixed(2), "mg"],
      ],
    },
  };
}

export type InfusionCssResult =
  | {
      ok: true;
      cssUgMl: number;
      cssNgMl: number;
      t90Hr: number;
      t97Hr: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeInfusionCss(input: {
  doseRateMgKgDay: number;
  clearanceMlMinKg: number;
  halfLifeHr: number;
}): InfusionCssResult {
  const { doseRateMgKgDay, clearanceMlMinKg, halfLifeHr } = input;
  if (![doseRateMgKgDay, clearanceMlMinKg, halfLifeHr].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "Dose rate, clearance, and half-life must be finite and > 0." };
  }
  const rateMgKgHr = doseRateMgKgDay / 24;
  const clLKgHr = clearanceMlMinKg * 0.06;
  const cssUgMl = rateMgKgHr / clLKgHr; // mg/L == ug/mL
  const cssNgMl = cssUgMl * 1000;
  const t90Hr = 3.321928 * halfLifeHr;
  const t97Hr = 5.058894 * halfLifeHr;

  return {
    ok: true,
    cssUgMl,
    cssNgMl,
    t90Hr,
    t97Hr,
    tableData: {
      columns: ["PK Metric", "Value", "Units"],
      rows: [
        ["Steady-State Css", cssNgMl.toFixed(1), "ng/mL"],
        ["Steady-State Css", cssUgMl.toFixed(4), "µg/mL"],
        ["Time to 90% Css", t90Hr.toFixed(1), "h"],
        ["Time to 97% Css", t97Hr.toFixed(1), "h"],
      ],
    },
  };
}

export type ThermalRateResult =
  | {
      ok: true;
      adjustedRateUlHr: number;
      pctShift: number;
      rateFactor: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computePumpThermalRate(input: {
  nominalRateUlHr: number;
  nominalTempC: number;
  actualTempC: number;
  q10?: number;
}): ThermalRateResult {
  const { nominalRateUlHr, nominalTempC, actualTempC, q10 = 1.35 } = input;
  if (![nominalRateUlHr, nominalTempC, actualTempC, q10].every(Number.isFinite)) {
    return { ok: false, error: "All thermal rate inputs must be finite numbers." };
  }
  if (nominalRateUlHr <= 0 || q10 <= 0) {
    return { ok: false, error: "Nominal rate and Q10 factor must be > 0." };
  }
  const rateFactor = Math.pow(q10, (actualTempC - nominalTempC) / 10);
  const adjustedRateUlHr = nominalRateUlHr * rateFactor;
  const pctShift = (rateFactor - 1) * 100;

  return {
    ok: true,
    adjustedRateUlHr,
    pctShift,
    rateFactor,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Adjusted Rate", adjustedRateUlHr.toFixed(3), "µL/h"],
        ["Rate Shift", `${pctShift >= 0 ? "+" : ""}${pctShift.toFixed(1)}%`, `Q₁₀ = ${q10}`],
        ["Scaling Factor", `${rateFactor.toFixed(3)}×`, `${actualTempC} vs ${nominalTempC} °C`],
      ],
    },
  };
}
