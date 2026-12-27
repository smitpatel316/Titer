// Bioreactor Growth Kinetics, Specific Productivity (qP) & Oxygen Transfer Calculator (Roadmap D4-32).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export interface CalcError {
  ok: false;
  error: string;
}

export interface BioreactorGrowthSuccess {
  ok: true;
  muPerHr: number;
  muPerDay: number;
  doublingTimeHr: number | null;
  doublings: number;
  ivcdLogMean: number;
  ivcdTrapezoid: number;
  tableData: TableData;
}

export function computeBioreactorGrowth(input: {
  vcd0: number;
  vcd1: number;
  dtHours: number;
}): BioreactorGrowthSuccess | CalcError {
  const { vcd0, vcd1, dtHours } = input;
  if (
    !Number.isFinite(vcd0) || vcd0 <= 0 ||
    !Number.isFinite(vcd1) || vcd1 <= 0 ||
    !Number.isFinite(dtHours) || dtHours <= 0
  ) {
    return { ok: false, error: "Initial VCD, final VCD, and elapsed hours must be positive numbers." };
  }

  const ratio = vcd1 / vcd0;
  const muPerHr = Math.log(ratio) / dtHours;
  const muPerDay = muPerHr * 24;
  const doublingTimeHr = muPerHr > 1e-12 ? Math.LN2 / muPerHr : null;
  const doublings = Math.log2(ratio);
  const dtDays = dtHours / 24;
  const ivcdLogMean =
    Math.abs(vcd1 - vcd0) > 1e-12 * vcd0
      ? ((vcd1 - vcd0) / Math.log(ratio)) * dtDays
      : vcd0 * dtDays;
  const ivcdTrapezoid = 0.5 * (vcd0 + vcd1) * dtDays;

  const tableData: TableData = {
    columns: ["Metric", "Value", "Units / Notes"],
    rows: [
      ["Initial / Final VCD", `${vcd0.toFixed(2)} → ${vcd1.toFixed(2)}`, "×10⁶ cells/mL"],
      ["Elapsed Time", `${dtHours.toFixed(1)}`, `h (${dtDays.toFixed(2)} d)`],
      ["Specific Growth Rate (μ)", muPerHr.toFixed(5), `/h (${muPerDay.toFixed(4)} /d)`],
      ["Doubling Time (t_d)", doublingTimeHr !== null ? doublingTimeHr.toFixed(2) : "—", doublingTimeHr !== null ? "h" : "Non-growing / declining"],
      ["Cell Doublings (PDL)", doublings.toFixed(2), "log₂(VCD₁ / VCD₀)"],
      ["IVCD (Log-Mean)", ivcdLogMean.toFixed(3), "×10⁶ cell·d/mL"],
      ["IVCD (Trapezoid)", ivcdTrapezoid.toFixed(3), "×10⁶ cell·d/mL"],
    ],
  };

  return {
    ok: true,
    muPerHr,
    muPerDay,
    doublingTimeHr,
    doublings,
    ivcdLogMean,
    ivcdTrapezoid,
    tableData,
  };
}

export interface SpecificProductivitySuccess {
  ok: true;
  deltaTiter: number;
  qpPgPerCellDay: number;
  volumetricMgPerLDay: number;
  totalHarvestGrams: number;
  tableData: TableData;
}

export function computeSpecificProductivity(input: {
  titerMgPerL: number;
  titer0MgPerL: number;
  ivcdMillionCellDayPerMl: number;
  volumeL: number;
  days: number;
}): SpecificProductivitySuccess | CalcError {
  const { titerMgPerL, titer0MgPerL, ivcdMillionCellDayPerMl, volumeL, days } = input;
  if (!Number.isFinite(titer0MgPerL) || titer0MgPerL < 0) {
    return { ok: false, error: "Initial titer must be non-negative." };
  }
  if (!Number.isFinite(titerMgPerL) || titerMgPerL < titer0MgPerL) {
    return { ok: false, error: "Final titer must be greater than or equal to initial titer." };
  }
  if (
    !Number.isFinite(ivcdMillionCellDayPerMl) || ivcdMillionCellDayPerMl <= 0 ||
    !Number.isFinite(volumeL) || volumeL <= 0 ||
    !Number.isFinite(days) || days <= 0
  ) {
    return { ok: false, error: "IVCD, working volume, and culture duration must be positive numbers." };
  }

  const deltaTiter = titerMgPerL - titer0MgPerL;
  const qpPgPerCellDay = deltaTiter / ivcdMillionCellDayPerMl;
  const volumetricMgPerLDay = deltaTiter / days;
  const totalHarvestGrams = (titerMgPerL * volumeL) / 1000;

  const tableData: TableData = {
    columns: ["Metric", "Value", "Units / Notes"],
    rows: [
      ["Net Titer Gain (ΔTiter)", deltaTiter.toFixed(1), "mg/L"],
      ["Integral VCD (IVCD)", ivcdMillionCellDayPerMl.toFixed(2), "×10⁶ cell·d/mL"],
      ["Specific Productivity (qP)", qpPgPerCellDay.toFixed(2), "pg/cell/day (pcd)"],
      ["Volumetric Productivity", volumetricMgPerLDay.toFixed(2), `mg/L/day (${days.toFixed(1)} d)`],
      ["Total Harvest Mass", totalHarvestGrams.toFixed(3), `g (${volumeL.toFixed(2)} L working volume)`],
    ],
  };

  return {
    ok: true,
    deltaTiter,
    qpPgPerCellDay,
    volumetricMgPerLDay,
    totalHarvestGrams,
    tableData,
  };
}

export interface OxygenTransferSuccess {
  ok: true;
  ourMmPerHr: number;
  drivingForceMm: number;
  otrMmPerHr: number;
  minKlaPerHr: number;
  safetyRatio: number;
  sufficient: boolean;
  tableData: TableData;
}

export function computeOxygenTransfer(input: {
  vcdMillionPerMl: number;
  qO2PmolPerCellHr: number;
  cStarMm: number;
  doPct: number;
  klaPerHr: number;
}): OxygenTransferSuccess | CalcError {
  const { vcdMillionPerMl, qO2PmolPerCellHr, cStarMm, doPct, klaPerHr } = input;
  if (
    !Number.isFinite(vcdMillionPerMl) || vcdMillionPerMl <= 0 ||
    !Number.isFinite(qO2PmolPerCellHr) || qO2PmolPerCellHr <= 0 ||
    !Number.isFinite(cStarMm) || cStarMm <= 0 ||
    !Number.isFinite(klaPerHr) || klaPerHr <= 0
  ) {
    return { ok: false, error: "VCD, qO₂, C*, and kLa must be positive numbers." };
  }
  if (!Number.isFinite(doPct) || doPct < 0 || doPct >= 100) {
    return { ok: false, error: "DO setpoint (%) must be between 0 (inclusive) and 100 (exclusive)." };
  }

  const ourMmPerHr = vcdMillionPerMl * qO2PmolPerCellHr;
  const drivingForceMm = cStarMm * (1 - doPct / 100);
  const otrMmPerHr = klaPerHr * drivingForceMm;
  const minKlaPerHr = ourMmPerHr / drivingForceMm;
  const safetyRatio = otrMmPerHr / ourMmPerHr;
  const sufficient = otrMmPerHr >= ourMmPerHr;

  const tableData: TableData = {
    columns: ["Metric", "Value", "Units / Notes"],
    rows: [
      ["Oxygen Uptake Rate (OUR)", ourMmPerHr.toFixed(2), "mmol O₂/L/h"],
      ["Driving Force (C* − C_L)", drivingForceMm.toFixed(4), `mmol O₂/L (${doPct.toFixed(0)}% DO)`],
      ["Oxygen Transfer Rate (OTR)", otrMmPerHr.toFixed(2), `mmol O₂/L/h (kLa = ${klaPerHr.toFixed(1)} /h)`],
      ["Minimum Required kLa", minKlaPerHr.toFixed(2), "/h"],
      ["OTR / OUR Safety Ratio", `${safetyRatio.toFixed(2)}×`, sufficient ? "Sufficient" : "Oxygen-Limited"],
    ],
  };

  return {
    ok: true,
    ourMmPerHr,
    drivingForceMm,
    otrMmPerHr,
    minKlaPerHr,
    safetyRatio,
    sufficient,
    tableData,
  };
}
