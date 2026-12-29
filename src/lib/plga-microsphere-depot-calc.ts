// PLGA microsphere depot: drug loading / encapsulation efficiency,
// Higuchi release kinetics and depot dose sizing (Roadmap D4-155).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface LoadingResult {
  theoreticalLoadingPct: number;
  encapsulationEfficiencyPct: number;
  tableData: TableData;
}

export function computePlgaLoading(input: {
  drugMg: number;
  polymerMg: number;
  actualLoadingPct: number;
}): Result<LoadingResult> {
  const { drugMg, polymerMg, actualLoadingPct } = input ?? ({} as never);
  if ([drugMg, polymerMg, actualLoadingPct].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Drug, polymer and actual loading must be positive." };
  }
  if (actualLoadingPct > 100) return { ok: false, error: "Actual loading cannot exceed 100%." };
  const theoreticalLoadingPct = (drugMg / (drugMg + polymerMg)) * 100;
  const encapsulationEfficiencyPct = (actualLoadingPct / theoreticalLoadingPct) * 100;
  const tableData: TableData = {
    columns: ["PLGA loading", "Value"],
    rows: [
      ["Theoretical loading", `${theoreticalLoadingPct.toFixed(2)}% w/w`],
      ["Encapsulation efficiency", `${encapsulationEfficiencyPct.toFixed(1)}%`],
      ...(encapsulationEfficiencyPct > 100
        ? [["Warning", "EE above 100%: actual loading exceeds theoretical; check yield/assay"]]
        : []),
    ],
  };
  if (![theoreticalLoadingPct, encapsulationEfficiencyPct].every(Number.isFinite)) return { ok: false, error: "Result is not finite; check input magnitudes." }; // sweep186 lane D
  return { ok: true, theoreticalLoadingPct, encapsulationEfficiencyPct, tableData };
}

export interface HiguchiResult {
  releasedPct: number;
  t50Days: number;
  t90Days: number;
  tableData: TableData;
}

export function computePlgaHiguchiRelease(input: {
  kHPctPerSqrtDay: number;
  days: number;
}): Result<HiguchiResult> {
  const { kHPctPerSqrtDay, days } = input ?? ({} as never);
  if ([kHPctPerSqrtDay, days].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Higuchi constant and time must be positive." };
  }
  const releasedPct = Math.min(100, kHPctPerSqrtDay * Math.sqrt(days));
  const t50Days = (50 / kHPctPerSqrtDay) ** 2;
  const t90Days = (90 / kHPctPerSqrtDay) ** 2;
  const tableData: TableData = {
    columns: ["Higuchi release (Q = kH sqrt(t))", "Value"],
    rows: [
      [`Released at day ${days}`, `${releasedPct.toFixed(1)}%`],
      ["t50 / t90", `${t50Days.toFixed(1)} d / ${t90Days.toFixed(1)} d`],
    ],
  };
  if (![releasedPct, t50Days, t90Days].every(Number.isFinite)) return { ok: false, error: "Result is not finite; check input magnitudes." }; // sweep186 lane D
  return { ok: true, releasedPct, t50Days, t90Days, tableData };
}

export interface DepotDoseResult {
  drugMg: number;
  microsphereMg: number;
  tableData: TableData;
}

export function computePlgaDepotDose(input: {
  targetMgPerDay: number;
  durationDays: number;
  loadingPct: number;
}): Result<DepotDoseResult> {
  const { targetMgPerDay, durationDays, loadingPct } = input ?? ({} as never);
  if ([targetMgPerDay, durationDays, loadingPct].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Daily target, duration and loading must be positive." };
  }
  if (loadingPct > 100) return { ok: false, error: "Loading cannot exceed 100%." };
  const drugMg = targetMgPerDay * durationDays;
  const microsphereMg = drugMg / (loadingPct / 100);
  const tableData: TableData = {
    columns: ["PLGA depot dose", "Value"],
    rows: [
      ["Total drug required", `${drugMg.toFixed(2)} mg`],
      ["Microspheres to inject", `${microsphereMg.toFixed(1)} mg`],
    ],
  };
  if (![drugMg, microsphereMg].every(Number.isFinite)) return { ok: false, error: "Result is not finite; check input magnitudes." }; // sweep186 lane D
  return { ok: true, drugMg, microsphereMg, tableData };
}
