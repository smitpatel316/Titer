// Differential Scanning Calorimetry (DSC) Cooperativity, Gibbs-Helmholtz Stability & Brandts-Lin ΔTm→Kd (Roadmap D4-107).
import type { TableData } from "../store/types";

export type Result<T> = { ok: true } & T | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const R_KCAL = 1.98720425864083e-3;

export interface DscCooperativityResult {
  deltaHVhKcalMol: number;
  ratioVhToCal: number;
  interpretation: "Two-state monomer (≈1)" | "Multi-domain / intermediate (<1)" | "Cooperative oligomer (>1)";
  tableData: TableData;
}

export function computeDscCooperativity(input: {
  tmC: number;
  deltaHCalKcalMol: number;
  cpMaxKcalMolK: number;
}): Result<DscCooperativityResult> {
  const { tmC, deltaHCalKcalMol, cpMaxKcalMolK } = input ?? {};
  if (!Number.isFinite(tmC) || tmC < -10 || tmC > 150) return { ok: false, error: "Tm must be in [-10, 150] °C." };
  if (!Number.isFinite(deltaHCalKcalMol) || deltaHCalKcalMol <= 0) return { ok: false, error: "ΔH_cal must be > 0 kcal/mol." };
  if (!Number.isFinite(cpMaxKcalMolK) || cpMaxKcalMolK <= 0) return { ok: false, error: "Cp_max must be > 0 kcal/(mol·K)." };
  const tK = tmC + 273.15;
  const deltaHVhKcalMol = (4 * R_KCAL * tK * tK * cpMaxKcalMolK) / deltaHCalKcalMol;
  const ratioVhToCal = deltaHVhKcalMol / deltaHCalKcalMol;
  const interpretation = ratioVhToCal < 0.85
    ? "Multi-domain / intermediate (<1)"
    : ratioVhToCal > 1.15
      ? "Cooperative oligomer (>1)"
      : "Two-state monomer (≈1)";
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["ΔH_vH (kcal/mol)", deltaHVhKcalMol.toFixed(2)],
      ["ΔH_cal (kcal/mol)", deltaHCalKcalMol.toFixed(2)],
      ["Cooperativity ΔH_vH / ΔH_cal", ratioVhToCal.toFixed(3)],
      ["Interpretation", interpretation],
    ],
  };
  return { ok: true, deltaHVhKcalMol, ratioVhToCal, interpretation, tableData };
}

export interface GibbsStabilityResult {
  deltaGAtEval: number;
  tMaxStabilityC: number;
  deltaGMax: number;
  tColdC: number | null;
  tableData: TableData;
}

export function computeGibbsStability(input: {
  tmC: number;
  deltaHmKcalMol: number;
  deltaCpKcalMolK: number;
  evalTempC?: number;
}): Result<GibbsStabilityResult> {
  const { tmC, deltaHmKcalMol, deltaCpKcalMolK, evalTempC = 25 } = input ?? {};
  if (!Number.isFinite(tmC) || tmC < -10 || tmC > 150) return { ok: false, error: "Tm must be in [-10, 150] °C." };
  if (!Number.isFinite(deltaHmKcalMol) || deltaHmKcalMol <= 0) return { ok: false, error: "ΔH_m must be > 0 kcal/mol." };
  if (!Number.isFinite(deltaCpKcalMolK) || deltaCpKcalMolK <= 0) return { ok: false, error: "ΔCp must be > 0 kcal/(mol·K)." };
  if (!Number.isFinite(evalTempC) || evalTempC < -50 || evalTempC > 150) return { ok: false, error: "evalTempC must be in [-50, 150] °C." };

  const tmK = tmC + 273.15;
  const dg = (tK: number) =>
    deltaHmKcalMol * (1 - tK / tmK) - deltaCpKcalMolK * (tmK - tK + tK * Math.log(tK / tmK));
  const deltaGAtEval = dg(evalTempC + 273.15);
  const tSK = tmK * Math.exp(-deltaHmKcalMol / (tmK * deltaCpKcalMolK));
  const tMaxStabilityC = tSK - 273.15;
  const deltaGMax = dg(tSK);

  // Bisection for cold denaturation temperature below T_s
  let tColdC: number | null = null;
  if (deltaGMax > 0) {
    let hi = tSK;
    let lo = Math.max(100, tSK - 200);
    while (dg(lo) > 0 && lo > 50) lo -= 50;
    if (dg(lo) <= 0) {
      for (let i = 0; i < 60; i++) {
        const mid = 0.5 * (lo + hi);
        if (dg(mid) > 0) hi = mid;
        else lo = mid;
      }
      tColdC = 0.5 * (lo + hi) - 273.15;
    }
  }

  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      [`ΔG° at ${evalTempC} °C (kcal/mol)`, deltaGAtEval.toFixed(3)],
      ["T_s max stability (°C)", tMaxStabilityC.toFixed(2)],
      ["ΔG°_max (kcal/mol)", deltaGMax.toFixed(3)],
      ["T_cold denaturation (°C)", tColdC === null ? "—" : tColdC.toFixed(2)],
    ],
  };
  return { ok: true, deltaGAtEval, tMaxStabilityC, deltaGMax, tColdC, tableData };
}

export interface LigandDtmKdResult {
  kdAtTmM: number;
  pKdAtTm: number;
  deltaTmC: number;
  tableData: TableData;
}

export function computeLigandDtmKd(input: {
  tm0C: number;
  tmLigC: number;
  deltaHuKcalMol: number;
  deltaCpKcalMolK?: number;
  freeLigandM: number;
}): Result<LigandDtmKdResult> {
  const { tm0C, tmLigC, deltaHuKcalMol, deltaCpKcalMolK = 0, freeLigandM } = input ?? {};
  if (!Number.isFinite(tm0C) || !Number.isFinite(tmLigC) || tm0C < 0 || tmLigC <= tm0C || tmLigC > 150) {
    return { ok: false, error: "Require 0 <= tm0C < tmLigC <= 150 °C." };
  }
  if (!Number.isFinite(deltaHuKcalMol) || deltaHuKcalMol <= 0) return { ok: false, error: "ΔH_u must be > 0 kcal/mol." };
  if (!Number.isFinite(deltaCpKcalMolK) || deltaCpKcalMolK < 0) return { ok: false, error: "ΔCp must be >= 0." };
  if (!Number.isFinite(freeLigandM) || freeLigandM <= 0) return { ok: false, error: "freeLigandM must be > 0 M." };

  const t0 = tm0C + 273.15;
  const tm = tmLigC + 273.15;
  const expo = (-deltaHuKcalMol / R_KCAL) * (1 / tm - 1 / t0) +
    (deltaCpKcalMolK / R_KCAL) * (Math.log(tm / t0) + t0 / tm - 1);
  const ratio = Math.exp(expo) - 1;
  if (!Number.isFinite(ratio) || ratio <= 0) return { ok: false, error: "Thermal shift exceeds numerical range." };
  const kdAtTmM = freeLigandM / ratio;
  const pKdAtTm = -Math.log10(kdAtTmM);
  const deltaTmC = tmLigC - tm0C;
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["ΔTm (°C)", deltaTmC.toFixed(2)],
      ["K_d(Tm) (nM)", (kdAtTmM * 1e9).toExponential(3)],
      ["pK_d(Tm)", pKdAtTm.toFixed(3)],
    ],
  };
  return { ok: true, kdAtTmM, pKdAtTm, deltaTmC, tableData };
}
