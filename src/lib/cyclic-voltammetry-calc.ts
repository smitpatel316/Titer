// Cyclic Voltammetry: Randles-Ševčík, Reversibility & Cottrell Diffusion (Roadmap D4-84).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

const F_CONST = 96485.33212; // C/mol
const R_CONST = 8.314462618; // J/(mol·K)

export type RandlesResult =
  | {
      ok: true;
      diffusionCm2S: number;
      ipOverSqrtNu: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeRandlesSevcik(input: {
  peakCurrentUa: number;
  electronsN: number;
  areaCm2: number;
  concMm: number;
  scanRateVs: number;
  tempC?: number;
}): RandlesResult {
  const { peakCurrentUa, electronsN, areaCm2, concMm, scanRateVs, tempC = 25 } = input;
  if (![peakCurrentUa, electronsN, areaCm2, concMm, scanRateVs, tempC].every(Number.isFinite)) {
    return { ok: false, error: "All Randles–Ševčík inputs must be finite numbers." };
  }
  if (!Number.isInteger(electronsN) || electronsN < 1) {
    return { ok: false, error: "Electrons transferred (n) must be an integer ≥ 1." };
  }
  if (peakCurrentUa <= 0 || areaCm2 <= 0 || concMm <= 0 || scanRateVs <= 0 || tempC <= -273.15) {
    return { ok: false, error: "Current, area, concentration, and scan rate must be > 0; T > −273.15 °C." };
  }
  const ipA = peakCurrentUa * 1e-6;
  const cMolCm3 = concMm * 1e-6;
  const T = tempC + 273.15;
  const k = 0.4463 * electronsN * F_CONST * areaCm2 * cMolCm3;
  const sqrtTerm = ipA / k;
  const diffusionCm2S = (sqrtTerm * sqrtTerm * R_CONST * T) / (electronsN * F_CONST * scanRateVs);
  const ipOverSqrtNu = peakCurrentUa / Math.sqrt(scanRateVs);

    if (![diffusionCm2S, ipOverSqrtNu].every(Number.isFinite)) {
    return { ok: false, error: "Result is out of range (overflow); check input magnitudes." };
  }
  return {
    ok: true,
    diffusionCm2S,
    ipOverSqrtNu,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Diffusion Coeff. (D)", diffusionCm2S.toExponential(3), "cm²/s"],
        ["ip / √ν", ipOverSqrtNu.toFixed(2), "µA·(s/V)^½"],
      ],
    },
  };
}

export type CvReversibilityResult =
  | {
      ok: true;
      eHalfMv: number;
      deltaEpMv: number;
      deltaEpIdealMv: number;
      peakCurrentRatio: number;
      verdict: string;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeCvReversibility(input: {
  epaMv: number;
  epcMv: number;
  ipaUa: number;
  ipcUa: number;
  electronsN: number;
  tempC?: number;
}): CvReversibilityResult {
  const { epaMv, epcMv, ipaUa, ipcUa, electronsN, tempC = 25 } = input;
  if (![epaMv, epcMv, ipaUa, ipcUa, electronsN, tempC].every(Number.isFinite)) {
    return { ok: false, error: "All CV reversibility inputs must be finite numbers." };
  }
  if (!Number.isInteger(electronsN) || electronsN < 1) {
    return { ok: false, error: "Electrons transferred (n) must be an integer ≥ 1." };
  }
  if (ipcUa === 0 || ipaUa === 0 || tempC <= -273.15) {
    return { ok: false, error: "Peak currents must be non-zero and T > −273.15 °C." };
  }
  const T = tempC + 273.15;
  const eHalfMv = (epaMv + epcMv) / 2;
  const deltaEpMv = Math.abs(epaMv - epcMv);
  const deltaEpIdealMv = (1000 * 2.218 * R_CONST * T) / (electronsN * F_CONST);
  const peakCurrentRatio = Math.abs(ipaUa / ipcUa);
  const isRev = deltaEpMv <= deltaEpIdealMv * 1.25 && peakCurrentRatio >= 0.85 && peakCurrentRatio <= 1.15;
  const verdict = isRev
    ? "Reversible (Nernstian)"
    : deltaEpMv <= deltaEpIdealMv * 2.5
      ? "Quasi-reversible"
      : "Irreversible";

    if (![eHalfMv, deltaEpMv, deltaEpIdealMv, peakCurrentRatio].every(Number.isFinite)) {
    return { ok: false, error: "Result is out of range (overflow); check input magnitudes." };
  }
  return {
    ok: true,
    eHalfMv,
    deltaEpMv,
    deltaEpIdealMv,
    peakCurrentRatio,
    verdict,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Half-Wave Potential (E₁/₂)", `${eHalfMv.toFixed(1)} mV`, "avg of Epa & Epc"],
        ["Peak Separation (ΔEp)", `${deltaEpMv.toFixed(1)} mV`, `ideal ~${deltaEpIdealMv.toFixed(1)} mV`],
        ["|ipa / ipc|", peakCurrentRatio.toFixed(3), "ideal = 1.00"],
        ["Reversibility", verdict, `n = ${electronsN}`],
      ],
    },
  };
}

export type CottrellResult =
  | {
      ok: true;
      diffusionCm2S: number;
      currentAt1sUa: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeCottrellDiffusion(input: {
  slopeUaSqrtS: number;
  electronsN: number;
  areaCm2: number;
  concMm: number;
}): CottrellResult {
  const { slopeUaSqrtS, electronsN, areaCm2, concMm } = input;
  if (![slopeUaSqrtS, electronsN, areaCm2, concMm].every(Number.isFinite)) {
    return { ok: false, error: "All Cottrell inputs must be finite numbers." };
  }
  if (!Number.isInteger(electronsN) || electronsN < 1) {
    return { ok: false, error: "Electrons transferred (n) must be an integer ≥ 1." };
  }
  if (slopeUaSqrtS <= 0 || areaCm2 <= 0 || concMm <= 0) {
    return { ok: false, error: "Slope, area, and concentration must be > 0." };
  }
  const m = slopeUaSqrtS * 1e-6;
  const cMolCm3 = concMm * 1e-6;
  const ratio = m / (electronsN * F_CONST * areaCm2 * cMolCm3);
  const diffusionCm2S = Math.PI * ratio * ratio;

    if (![diffusionCm2S].every(Number.isFinite)) {
    return { ok: false, error: "Result is out of range (overflow); check input magnitudes." };
  }
  return {
    ok: true,
    diffusionCm2S,
    currentAt1sUa: slopeUaSqrtS,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Cottrell D", diffusionCm2S.toExponential(3), "cm²/s"],
        ["Current at t = 1 s", slopeUaSqrtS.toFixed(2), "µA"],
      ],
    },
  };
}
