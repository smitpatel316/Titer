// Enzyme progress curve depletion, linear velocity window, and first-order kcat/Km (Roadmap D4-215).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface SubstrateDepletionResult {
  depletionPct: number;
  remainingUm: number;
  initialRateValid: boolean;
  tableData: TableData;
}

export function computeSubstrateDepletionPct(input: {
  s0Um: number;
  productFormedUm: number;
}): Result<SubstrateDepletionResult> {
  const { s0Um, productFormedUm } = input ?? {};
  if (!Number.isFinite(s0Um) || !Number.isFinite(productFormedUm) || s0Um <= 0 || productFormedUm < 0 || productFormedUm > s0Um) {
    return { ok: false, error: "Require [S]₀ > 0 µM and 0 <= [P] <= [S]₀." };
  }
  const depletionPct = (productFormedUm / s0Um) * 100;
  const remainingUm = s0Um - productFormedUm;
  const initialRateValid = depletionPct <= 10;

  const tableData: TableData = {
    columns: ["Substrate Depletion", "Value"],
    rows: [
      ["Initial Substrate [S]₀", `${s0Um.toFixed(3)} µM`],
      ["Product Formed [P]", `${productFormedUm.toFixed(3)} µM`],
      ["Remaining Substrate [S]", `${remainingUm.toFixed(3)} µM`],
      ["Depletion (%)", `${depletionPct.toFixed(2)}%`],
      ["Initial Velocity Criterion (≤10%)", initialRateValid ? "VALID" : "EXCEEDS 10%"],
    ],
  };

  return finiteOk({ ok: true, depletionPct, remainingUm, initialRateValid, tableData });
}

export interface LinearWindowResult {
  maxProductUm: number;
  maxWindowMin: number;
  tableData: TableData;
}

export function computeLinearVelocityWindow(input: {
  s0Um: number;
  velocityUmPerMin: number;
  maxDepletionPct?: number;
}): Result<LinearWindowResult> {
  const s0Um = input?.s0Um;
  const velocityUmPerMin = input?.velocityUmPerMin;
  const maxDepletionPct = input?.maxDepletionPct ?? 10;
  if (!Number.isFinite(s0Um) || !Number.isFinite(velocityUmPerMin) || !Number.isFinite(maxDepletionPct) ||
      s0Um <= 0 || velocityUmPerMin <= 0 || maxDepletionPct <= 0 || maxDepletionPct > 50) {
    return { ok: false, error: "Require [S]₀ > 0, velocity > 0 µM/min, and max depletion in (0, 50]%." };
  }
  const maxProductUm = s0Um * (maxDepletionPct / 100);
  const maxWindowMin = maxProductUm / velocityUmPerMin;
  if (!Number.isFinite(maxProductUm) || !Number.isFinite(maxWindowMin)) {
    return { ok: false, error: "Linear window overflowed (inputs too disparate to represent)." };
  }

  const tableData: TableData = {
    columns: ["Linear Velocity Window", "Value"],
    rows: [
      ["Initial Substrate [S]₀", `${s0Um.toFixed(3)} µM`],
      ["Allowed Depletion", `${maxDepletionPct.toFixed(1)}%`],
      ["Max Product [P]_max", `${maxProductUm.toFixed(3)} µM`],
      ["Initial Velocity v₀", `${velocityUmPerMin.toFixed(4)} µM/min`],
      ["Max Linear Assay Window", `${maxWindowMin.toFixed(2)} min`],
    ],
  };

  return finiteOk({ ok: true, maxProductUm, maxWindowMin, tableData });
}

export interface FirstOrderKcatKmResult {
  kcatOverKmPerMPerS: number;
  halfLifeS: number;
  log10Efficiency: number;
  tableData: TableData;
}

export function computeFirstOrderKcatKm(input: {
  kObsPerS: number;
  enzymeConcM: number;
}): Result<FirstOrderKcatKmResult> {
  const { kObsPerS, enzymeConcM } = input ?? {};
  if (!Number.isFinite(kObsPerS) || !Number.isFinite(enzymeConcM) || kObsPerS <= 0 || enzymeConcM <= 0) {
    return { ok: false, error: "Require observed k_obs > 0 s⁻¹ and enzyme [E] > 0 M." };
  }
  const kcatOverKmPerMPerS = kObsPerS / enzymeConcM;
  const halfLifeS = Math.LN2 / kObsPerS;
  const log10Efficiency = Math.log10(kcatOverKmPerMPerS);
  if (![kcatOverKmPerMPerS, halfLifeS, log10Efficiency].every(Number.isFinite)) {
    return { ok: false, error: "kcat/Km or half-life overflowed (inputs too disparate to represent)." };
  }

  const tableData: TableData = {
    columns: ["First-Order kcat/Km ([S] << Km)", "Value"],
    rows: [
      ["Observed Rate k_obs", `${kObsPerS.toExponential(3)} s⁻¹`],
      ["Enzyme Concentration [E]", `${enzymeConcM.toExponential(3)} M`],
      ["Catalytic Efficiency k_cat/K_m", `${kcatOverKmPerMPerS.toExponential(3)} M⁻¹·s⁻¹`],
      ["log₁₀(k_cat/K_m)", log10Efficiency.toFixed(3)],
      ["Substrate Half-Life t₁/₂", `${halfLifeS.toFixed(2)} s`],
    ],
  };

  return finiteOk({ ok: true, kcatOverKmPerMPerS, halfLifeS, log10Efficiency, tableData });
}
