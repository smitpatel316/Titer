// Biophysics Thermodynamics & Kinetics: Arrhenius, van 't Hoff & Nernst/GHK (Roadmap D4-24).
import type { TableData } from "../store/types";

export const R_GAS = 8.314462618; // J/(mol·K)
export const FARADAY = 96485.33212; // C/mol

function ols(xs: number[], ys: number[]) {
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i]! - mx;
    const dy = ys[i]! - my;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  if (sxx <= 1e-18) return null;
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  const sse = Math.max(0, syy - slope * sxy);
  const rSquared = syy > 0 ? Math.max(0, 1 - sse / syy) : 1;
  return { slope, intercept, rSquared };
}

export interface ArrheniusResult {
  eaKjPerMol: number;
  eaKcalPerMol: number;
  preExponentialA: number;
  rSquared: number;
  q10At25to35: number;
  table: TableData;
}

export function fitArrhenius(
  points: readonly { tempC: number; rateK: number }[],
): ArrheniusResult | { error: string } {
  if (!Array.isArray(points) || points.length < 2) {
    return { error: "Arrhenius fit requires at least 2 temperature points." };
  }
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;
    if (!Number.isFinite(p.tempC) || !Number.isFinite(p.rateK)) {
      return { error: `Point ${i + 1} contains a non-finite value.` };
    }
    if (p.tempC <= -273.15) return { error: `Point ${i + 1} temperature must be > -273.15°C.` };
    if (p.rateK <= 0) return { error: `Point ${i + 1} rate constant k must be > 0.` };
    xs.push(1 / (p.tempC + 273.15));
    ys.push(Math.log(p.rateK));
  }
  const fit = ols(xs, ys);
  if (!fit) return { error: "Need at least 2 distinct temperatures." };

  const eaJ = -fit.slope * R_GAS;
  const eaKjPerMol = eaJ / 1000;
  const eaKcalPerMol = eaKjPerMol / 4.184;
  const preExponentialA = Math.exp(fit.intercept);
  const q10At25to35 = Math.exp((eaJ / R_GAS) * (1 / 298.15 - 1 / 308.15));
  if (!Number.isFinite(preExponentialA) || preExponentialA <= 0 || !Number.isFinite(q10At25to35) || q10At25to35 <= 0 || !Number.isFinite(eaKjPerMol)) {
    return { error: "Arrhenius result is out of range (overflow); check rate magnitudes." };
  }

  const table: TableData = {
    columns: ["Parameter", "Value", "Units"],
    rows: [
      ["Activation Energy (Ea)", eaKjPerMol.toFixed(2), "kJ/mol"],
      ["Activation Energy (Ea)", eaKcalPerMol.toFixed(2), "kcal/mol"],
      ["Pre-exponential Factor (A)", preExponentialA.toExponential(2), "rate units"],
      ["Q10 (25→35°C)", q10At25to35.toFixed(2), "—"],
      ["R²", fit.rSquared.toFixed(5), "—"],
    ],
  };

  return { eaKjPerMol, eaKcalPerMol, preExponentialA, rSquared: fit.rSquared, q10At25to35, table };
}

export interface VantHoffResult {
  deltaHKjPerMol: number;
  deltaSJPerMolK: number;
  deltaG25KjPerMol: number;
  kd25NanoMolar: number;
  rSquared: number;
  driver: "Enthalpy-driven" | "Entropy-driven" | "Enthalpy + Entropy" | "Neither (ΔH≥0, ΔS≤0)";
  table: TableData;
}

export function fitVantHoff(
  points: readonly { tempC: number; kdMolar: number }[],
): VantHoffResult | { error: string } {
  if (!Array.isArray(points) || points.length < 2) {
    return { error: "van 't Hoff fit requires at least 2 temperature points." };
  }
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;
    if (!Number.isFinite(p.tempC) || !Number.isFinite(p.kdMolar)) {
      return { error: `Point ${i + 1} contains a non-finite value.` };
    }
    if (p.tempC <= -273.15) return { error: `Point ${i + 1} temperature must be > -273.15°C.` };
    if (p.kdMolar <= 0) return { error: `Point ${i + 1} Kd must be > 0.` };
    xs.push(1 / (p.tempC + 273.15));
    ys.push(Math.log(1 / p.kdMolar)); // ln(Ka)
  }
  const fit = ols(xs, ys);
  if (!fit) return { error: "Need at least 2 distinct temperatures." };

  const deltaHJ = -fit.slope * R_GAS;
  const deltaHKjPerMol = deltaHJ / 1000;
  const deltaSJPerMolK = fit.intercept * R_GAS;
  const tRef = 298.15;
  const deltaG25KjPerMol = (deltaHJ - tRef * deltaSJPerMolK) / 1000;
  const kd25NanoMolar = Math.exp(deltaG25KjPerMol * 1000 / (R_GAS * tRef)) * 1e9;
  // kd25 underflows to exactly 0 for very negative dG; 0.00 nM is not a
  // measurement (sibling of the sweep-182 ITC log(0) refusal).
  if (!Number.isFinite(kd25NanoMolar) || kd25NanoMolar <= 0 || !Number.isFinite(deltaHKjPerMol) || !Number.isFinite(deltaSJPerMolK) || !Number.isFinite(deltaG25KjPerMol)) {
    return { error: "van 't Hoff result is out of range (overflow); check Kd magnitudes." };
  }

  let driver: VantHoffResult["driver"];
  if (deltaHKjPerMol < 0 && deltaSJPerMolK > 0) driver = "Enthalpy + Entropy";
  else if (deltaHKjPerMol < 0) driver = "Enthalpy-driven";
  else if (deltaSJPerMolK > 0) driver = "Entropy-driven";
  else driver = "Neither (ΔH≥0, ΔS≤0)";

  const table: TableData = {
    columns: ["Parameter", "Value", "Units"],
    rows: [
      ["ΔH°", deltaHKjPerMol.toFixed(2), "kJ/mol"],
      ["ΔS°", deltaSJPerMolK.toFixed(2), "J/(mol·K)"],
      ["ΔG° (25°C)", deltaG25KjPerMol.toFixed(2), "kJ/mol"],
      ["Predicted Kd (25°C)", kd25NanoMolar.toFixed(2), "nM"],
      ["Binding Driver", driver, "—"],
      ["R²", fit.rSquared.toFixed(5), "—"],
    ],
  };

  return {
    deltaHKjPerMol,
    deltaSJPerMolK,
    deltaG25KjPerMol,
    kd25NanoMolar,
    rSquared: fit.rSquared,
    driver,
    table,
  };
}

export interface NernstGhkInput {
  tempC?: number;
  kIn: number;
  kOut: number;
  naIn: number;
  naOut: number;
  clIn: number;
  clOut: number;
  pK?: number;
  pNa?: number;
  pCl?: number;
}

export interface NernstGhkResult {
  rtOverFMv: number;
  eKMv: number;
  eNaMv: number;
  eClMv: number;
  ghkVmMv: number;
  table: TableData;
}

export function computeNernstGhk(input: NernstGhkInput): NernstGhkResult | { error: string } {
  const tempC = input.tempC ?? 37;
  const pK = input.pK ?? 1.0;
  const pNa = input.pNa ?? 0.04;
  const pCl = input.pCl ?? 0.45;

  if (!Number.isFinite(tempC) || tempC <= -273.15) {
    return { error: "Temperature must be > -273.15°C." };
  }
  const concs = [input.kIn, input.kOut, input.naIn, input.naOut, input.clIn, input.clOut];
  if (concs.some((c) => !Number.isFinite(c) || c <= 0)) {
    return { error: "All intracellular and extracellular ion concentrations must be positive." };
  }
  if (
    !Number.isFinite(pK) || !Number.isFinite(pNa) || !Number.isFinite(pCl) ||
    pK < 0 || pNa < 0 || pCl < 0 || pK + pNa + pCl <= 0
  ) {
    return { error: "Permeabilities must be non-negative with a positive sum." };
  }

  const rtOverFMv = ((R_GAS * (tempC + 273.15)) / FARADAY) * 1000;
  const eKMv = rtOverFMv * Math.log(input.kOut / input.kIn);
  const eNaMv = rtOverFMv * Math.log(input.naOut / input.naIn);
  const eClMv = -rtOverFMv * Math.log(input.clOut / input.clIn);

  const num = pK * input.kOut + pNa * input.naOut + pCl * input.clIn;
  const den = pK * input.kIn + pNa * input.naIn + pCl * input.clOut;
  const ghkVmMv = rtOverFMv * Math.log(num / den);
  if (![rtOverFMv, eKMv, eNaMv, eClMv, ghkVmMv].every(Number.isFinite)) {
    return { error: "Nernst/GHK result is out of range (overflow); check magnitudes." };
  }

  const table: TableData = {
    columns: ["Ion / Model", "Potential (mV)", "Notes"],
    rows: [
      ["E_K⁺", eKMv.toFixed(1), `Out ${input.kOut} / In ${input.kIn} mM`],
      ["E_Na⁺", eNaMv.toFixed(1), `Out ${input.naOut} / In ${input.naIn} mM`],
      ["E_Cl⁻", eClMv.toFixed(1), `Out ${input.clOut} / In ${input.clIn} mM`],
      ["GHK Membrane Vm", ghkVmMv.toFixed(1), `P = ${pK}:${pNa}:${pCl} at ${tempC}°C`],
    ],
  };

  return { rtOverFMv, eKMv, eNaMv, eClMv, ghkVmMv, table };
}
