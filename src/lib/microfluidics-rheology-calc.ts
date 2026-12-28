// Microfluidics & Rheology Calculator (Roadmap D4-37).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type ShearResult =
  | {
      ok: true;
      tauPa: number;
      tauDynCm2: number;
      shearRatePerSec: number;
      velMmSec: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeChannelShear(input: {
  widthUm: number;
  heightUm: number;
  flowRateUlMin: number;
  viscosityCp: number;
}): ShearResult {
  const { widthUm, heightUm, flowRateUlMin, viscosityCp } = input;
  if (
    !Number.isFinite(widthUm) ||
    !Number.isFinite(heightUm) ||
    !Number.isFinite(flowRateUlMin) ||
    !Number.isFinite(viscosityCp)
  ) {
    return { ok: false, error: "All shear parameters must be finite numbers." };
  }
  if (widthUm <= 0 || heightUm <= 0 || flowRateUlMin <= 0 || viscosityCp <= 0) {
    return { ok: false, error: "Width, height, flow rate, and viscosity must be positive." };
  }

  const wM = widthUm * 1e-6;
  const hM = heightUm * 1e-6;
  const qM3s = (flowRateUlMin * 1e-9) / 60;
  const muPas = viscosityCp * 1e-3;

  // Rectangular slit wall shear stress: tau = 6 * mu * Q / (breadth * gap^2),
  // where gap is the SMALLER dimension (sweep 181: using height as gap when
  // height > width understated tau by width/height, e.g. 10x at 100x1000 um).
  const gapM = Math.min(wM, hM);
  const breadthM = Math.max(wM, hM);
  const tauPa = (6 * muPas * qM3s) / (breadthM * gapM * gapM);
  const tauDynCm2 = tauPa * 10;
  const shearRatePerSec = tauPa / muPas;
  const areaM2 = wM * hM;
  const velMmSec = (qM3s / areaM2) * 1000;
  if (![tauPa, tauDynCm2, shearRatePerSec, velMmSec].every(Number.isFinite)) {
    return { ok: false, error: "Shear result is out of range (overflow); check magnitudes." };
  }

  return {
    ok: true,
    tauPa,
    tauDynCm2,
    shearRatePerSec,
    velMmSec,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Channel width", widthUm.toFixed(1), "µm"],
        ["Channel height", heightUm.toFixed(1), "µm"],
        ["Flow rate", flowRateUlMin.toFixed(2), "µL/min"],
        ["Dynamic viscosity", viscosityCp.toFixed(3), "cP"],
        ["Wall shear stress", tauPa.toFixed(4), "Pa"],
        ["Wall shear stress", tauDynCm2.toFixed(3), "dyn/cm²"],
        ["Wall shear rate", shearRatePerSec.toFixed(1), "1/s"],
        ["Mean velocity", velMmSec.toFixed(3), "mm/s"],
      ],
    },
  };
}

export type FlowRegime = "Laminar" | "Transitional" | "Turbulent";

export type ReynoldsResult =
  | {
      ok: true;
      dhUm: number;
      velMmSec: number;
      reynolds: number;
      regime: FlowRegime;
      entryLengthMm: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeReynoldsFlow(input: {
  widthUm: number;
  heightUm: number;
  flowRateUlMin: number;
  viscosityCp: number;
  densityKgM3: number;
}): ReynoldsResult {
  const { widthUm, heightUm, flowRateUlMin, viscosityCp, densityKgM3 } = input;
  if (
    !Number.isFinite(widthUm) ||
    !Number.isFinite(heightUm) ||
    !Number.isFinite(flowRateUlMin) ||
    !Number.isFinite(viscosityCp) ||
    !Number.isFinite(densityKgM3)
  ) {
    return { ok: false, error: "All Reynolds parameters must be finite numbers." };
  }
  if (
    widthUm <= 0 ||
    heightUm <= 0 ||
    flowRateUlMin <= 0 ||
    viscosityCp <= 0 ||
    densityKgM3 <= 0
  ) {
    return { ok: false, error: "Dimensions, flow rate, viscosity, and density must be positive." };
  }

  const wM = widthUm * 1e-6;
  const hM = heightUm * 1e-6;
  const qM3s = (flowRateUlMin * 1e-9) / 60;
  const muPas = viscosityCp * 1e-3;
  const areaM2 = wM * hM;
  const dhM = (2 * wM * hM) / (wM + hM);
  const velMs = qM3s / areaM2;
  const reynolds = (densityKgM3 * velMs * dhM) / muPas;

  const regime: FlowRegime =
    reynolds < 2300 ? "Laminar" : reynolds < 4000 ? "Transitional" : "Turbulent";

  // Hydrodynamic entry length: laminar L_e ≈ 0.05 * Re * D_h; turbulent ≈ 10 * D_h
  const entryLengthM = regime === "Laminar" ? 0.05 * reynolds * dhM : 10 * dhM;
  const dhUm = dhM * 1e6;
  const velMmSec = velMs * 1000;
  const entryLengthMm = entryLengthM * 1000;
  if (![dhUm, velMmSec, reynolds, entryLengthMm].every(Number.isFinite)) {
    return { ok: false, error: "Reynolds result is out of range (overflow); check magnitudes." };
  }

  return {
    ok: true,
    dhUm,
    velMmSec,
    reynolds,
    regime,
    entryLengthMm,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Hydraulic diameter (D_h)", dhUm.toFixed(2), "µm"],
        ["Mean velocity", velMmSec.toFixed(3), "mm/s"],
        ["Reynolds number (Re)", reynolds.toFixed(3), "dimensionless"],
        ["Flow regime", regime, ""],
        ["Entry length (L_e)", entryLengthMm.toFixed(4), "mm"],
      ],
    },
  };
}

export type PecletResult =
  | {
      ok: true;
      dhUm: number;
      velMmSec: number;
      peclet: number;
      diffTimeSec: number;
      mixingLengthMm: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computePecletMixing(input: {
  widthUm: number;
  heightUm: number;
  flowRateUlMin: number;
  diffusivityUm2Sec: number;
}): PecletResult {
  const { widthUm, heightUm, flowRateUlMin, diffusivityUm2Sec } = input;
  if (
    !Number.isFinite(widthUm) ||
    !Number.isFinite(heightUm) ||
    !Number.isFinite(flowRateUlMin) ||
    !Number.isFinite(diffusivityUm2Sec)
  ) {
    return { ok: false, error: "All Péclet parameters must be finite numbers." };
  }
  if (widthUm <= 0 || heightUm <= 0 || flowRateUlMin <= 0 || diffusivityUm2Sec <= 0) {
    return { ok: false, error: "Width, height, flow rate, and diffusivity must be positive." };
  }

  const wM = widthUm * 1e-6;
  const hM = heightUm * 1e-6;
  const qM3s = (flowRateUlMin * 1e-9) / 60;
  const dM2s = diffusivityUm2Sec * 1e-12;
  const dhM = (2 * wM * hM) / (wM + hM);
  const velMs = qM3s / (wM * hM);

  const peclet = (velMs * dhM) / dM2s;
  // Characteristic lateral diffusion time across half-width: t_diff = (w/2)^2 / (2*D)
  const diffTimeSec = ((wM / 2) * (wM / 2)) / (2 * dM2s);
  const mixingLengthMm = velMs * diffTimeSec * 1000;
  if (![dhM, velMs, peclet, diffTimeSec, mixingLengthMm].every(Number.isFinite)) {
    return { ok: false, error: "Peclet result is out of range (overflow); check magnitudes." };
  }

  return {
    ok: true,
    dhUm: dhM * 1e6,
    velMmSec: velMs * 1000,
    peclet,
    diffTimeSec,
    mixingLengthMm,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Hydraulic diameter (D_h)", (dhM * 1e6).toFixed(2), "µm"],
        ["Mean velocity", (velMs * 1000).toFixed(3), "mm/s"],
        ["Diffusivity (D)", diffusivityUm2Sec.toFixed(1), "µm²/s"],
        ["Péclet number (Pe)", peclet.toFixed(1), "dimensionless"],
        ["Lateral diffusion time", diffTimeSec.toFixed(2), "s"],
        ["Mixing length (L_mix)", mixingLengthMm.toFixed(2), "mm"],
      ],
    },
  };
}
