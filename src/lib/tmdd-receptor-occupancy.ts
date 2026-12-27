// TMDD & Receptor Occupancy Calculator (Roadmap D4-43).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type ReceptorOccupancyResult =
  | {
      ok: true;
      boundNm: number;
      freeDrugNm: number;
      roPct: number;
      langmuirRoPct: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeReceptorOccupancy(input: {
  totalDrugNm: number;
  totalTargetNm: number;
  kdNm: number;
}): ReceptorOccupancyResult {
  const { totalDrugNm, totalTargetNm, kdNm } = input;
  if (!Number.isFinite(totalDrugNm) || !Number.isFinite(totalTargetNm) || !Number.isFinite(kdNm)) {
    return { ok: false, error: "Drug, target, and Kd must be finite numbers." };
  }
  if (totalDrugNm < 0 || totalTargetNm <= 0 || kdNm <= 0) {
    return { ok: false, error: "Drug ≥ 0, target > 0, and Kd > 0 are required." };
  }

  // Exact Morrison tight-binding quadratic solution
  const b = totalDrugNm + totalTargetNm + kdNm;
  const disc = Math.max(0, b * b - 4 * totalDrugNm * totalTargetNm);
  const boundNm = 0.5 * (b - Math.sqrt(disc));
  const freeDrugNm = Math.max(0, totalDrugNm - boundNm);
  const roPct = (boundNm / totalTargetNm) * 100;
  const langmuirRoPct = (totalDrugNm / (kdNm + totalDrugNm)) * 100;

  return {
    ok: true,
    boundNm,
    freeDrugNm,
    roPct,
    langmuirRoPct,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Bound complex [RL]", `${boundNm.toFixed(3)} nM`, "Morrison quadratic"],
        ["Free drug [L]", `${freeDrugNm.toFixed(3)} nM`, "[L]_tot − [RL]"],
        ["Receptor Occupancy", `${roPct.toFixed(2)}%`, "Tight-binding exact"],
        ["Naive Langmuir RO", `${langmuirRoPct.toFixed(2)}%`, "Ignores target depletion"],
      ],
    },
  };
}

export type TmddClearanceResult =
  | {
      ok: true;
      clNonlinear: number;
      clTotal: number;
      tmddFractionPct: number;
      c90SaturationNm: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeTmddClearance(input: {
  concNm: number;
  clLinMlDayKg: number;
  vmaxNmMlDayKg: number;
  kmNm: number;
}): TmddClearanceResult {
  const { concNm, clLinMlDayKg, vmaxNmMlDayKg, kmNm } = input;
  if (
    !Number.isFinite(concNm) ||
    !Number.isFinite(clLinMlDayKg) ||
    !Number.isFinite(vmaxNmMlDayKg) ||
    !Number.isFinite(kmNm)
  ) {
    return { ok: false, error: "All clearance parameters must be finite numbers." };
  }
  if (concNm < 0 || clLinMlDayKg < 0 || vmaxNmMlDayKg < 0 || kmNm <= 0) {
    return { ok: false, error: "Conc/CL/Vmax must be ≥ 0 and Km must be > 0." };
  }

  const clNonlinear = vmaxNmMlDayKg / (kmNm + concNm);
  const clTotal = clLinMlDayKg + clNonlinear;
  const tmddFractionPct = clTotal > 0 ? (clNonlinear / clTotal) * 100 : 0;
  const c90SaturationNm = 9 * kmNm;

  return {
    ok: true,
    clNonlinear,
    clTotal,
    tmddFractionPct,
    c90SaturationNm,
    tableData: {
      columns: ["Metric", "Value", "Units / Notes"],
      rows: [
        ["Linear CL", clLinMlDayKg.toFixed(2), "mL/day/kg"],
        ["TMDD (nonlinear) CL", clNonlinear.toFixed(2), "mL/day/kg"],
        ["Total CL", clTotal.toFixed(2), "mL/day/kg"],
        ["TMDD share", `${tmddFractionPct.toFixed(1)}%`, "Nonlinear / Total"],
        ["90% Saturation Conc.", c90SaturationNm.toFixed(2), "nM (9 × Km)"],
      ],
    },
  };
}

export type TeDoseResult =
  | {
      ok: true;
      requiredCtroughNm: number;
      requiredCtroughUgMl: number;
      maintenanceDoseMgKg: number;
      flatDoseMg: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeTargetEngagementDose(input: {
  targetRoPct: number;
  kdNm: number;
  clTotalMlDayKg: number;
  intervalDays: number;
  bodyWeightKg: number;
  mwKda?: number;
}): TeDoseResult {
  const {
    targetRoPct,
    kdNm,
    clTotalMlDayKg,
    intervalDays,
    bodyWeightKg,
    mwKda = 150,
  } = input;
  if (
    !Number.isFinite(targetRoPct) ||
    !Number.isFinite(kdNm) ||
    !Number.isFinite(clTotalMlDayKg) ||
    !Number.isFinite(intervalDays) ||
    !Number.isFinite(bodyWeightKg) ||
    !Number.isFinite(mwKda)
  ) {
    return { ok: false, error: "All dose projection inputs must be finite numbers." };
  }
  if (targetRoPct <= 0 || targetRoPct >= 100) {
    return { ok: false, error: "Target RO % must be strictly between 0 and 100." };
  }
  if (kdNm <= 0 || clTotalMlDayKg <= 0 || intervalDays <= 0 || bodyWeightKg <= 0 || mwKda <= 0) {
    return { ok: false, error: "Kd, CL, interval, weight, and MW must be positive." };
  }

  const requiredCtroughNm = kdNm * (targetRoPct / (100 - targetRoPct));
  const requiredCtroughUgMl = (requiredCtroughNm * mwKda) / 1000;
  const maintenanceDoseMgKg = (requiredCtroughUgMl * clTotalMlDayKg * intervalDays) / 1000;
  const flatDoseMg = maintenanceDoseMgKg * bodyWeightKg;

  return {
    ok: true,
    requiredCtroughNm,
    requiredCtroughUgMl,
    maintenanceDoseMgKg,
    flatDoseMg,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Required C_trough", requiredCtroughNm.toFixed(2), "nM"],
        ["Required C_trough", requiredCtroughUgMl.toFixed(3), "µg/mL"],
        ["Maintenance dose", maintenanceDoseMgKg.toFixed(3), `mg/kg q${intervalDays}d`],
        [`Flat dose (${bodyWeightKg} kg)`, flatDoseMg.toFixed(1), "mg"],
      ],
    },
  };
}
