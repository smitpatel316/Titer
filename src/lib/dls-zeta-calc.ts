// DLS Stokes–Einstein Hydrodynamic Diameter, PDI & Zeta Potential Calculator (Roadmap D4-52).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type StokesResult =
  | {
      ok: true;
      dhNm: number;
      rhNm: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeStokesEinstein(input: {
  diffusionUm2Sec: number;
  tempC?: number;
  viscosityCp?: number;
}): StokesResult {
  const { diffusionUm2Sec, tempC = 25, viscosityCp = 0.89 } = input;
  if (!Number.isFinite(diffusionUm2Sec) || !Number.isFinite(tempC) || !Number.isFinite(viscosityCp)) {
    return { ok: false, error: "Diffusion coefficient, temperature, and viscosity must be finite." };
  }
  const tempK = tempC + 273.15;
  if (diffusionUm2Sec <= 0 || tempK <= 0 || viscosityCp <= 0) {
    return { ok: false, error: "D > 0, T > −273.15 °C, and viscosity > 0 are required." };
  }
  const kB = 1.380649e-23;
  const eta = viscosityCp * 1e-3;
  const dM2s = diffusionUm2Sec * 1e-12;
  const dhNm = ((kB * tempK) / (3 * Math.PI * eta * dM2s)) * 1e9;
  const rhNm = dhNm / 2;

  return {
    ok: true,
    dhNm,
    rhNm,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Hydrodynamic diameter (D_h)", dhNm.toFixed(2), "nm"],
        ["Hydrodynamic radius (R_h)", rhNm.toFixed(2), "nm"],
        ["Temperature", tempC.toFixed(1), "°C"],
        ["Viscosity", viscosityCp.toFixed(3), "cP"],
      ],
    },
  };
}

export type PdiResult =
  | {
      ok: true;
      pdi: number;
      cvPct: number;
      grade: "Monodisperse" | "Moderately Polydisperse" | "Broad / Polydisperse";
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeDlsPdi(input: { zAvgNm: number; peakSdNm: number }): PdiResult {
  const { zAvgNm, peakSdNm } = input;
  if (!Number.isFinite(zAvgNm) || !Number.isFinite(peakSdNm)) {
    return { ok: false, error: "Z-average and SD must be finite numbers." };
  }
  if (zAvgNm <= 0 || peakSdNm < 0) {
    return { ok: false, error: "Z-average must be > 0 nm and SD must be ≥ 0 nm." };
  }
  const ratio = peakSdNm / zAvgNm;
  const pdi = ratio * ratio;
  const cvPct = 100 * ratio;
  const grade =
    pdi < 0.1
      ? "Monodisperse"
      : pdi <= 0.25
        ? "Moderately Polydisperse"
        : "Broad / Polydisperse";

  return {
    ok: true,
    pdi,
    cvPct,
    grade,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["PDI", pdi.toFixed(4), grade],
        ["%CV", `${cvPct.toFixed(1)}%`, "SD / Z-average"],
      ],
    },
  };
}

export type ZetaResult =
  | {
      ok: true;
      zetaMv: number;
      fKa: 1.5 | 1.0;
      stability:
        | "Colloidally Stable (≥30 mV)"
        | "Moderate Stability"
        | "Aggregation Risk (<15 mV)";
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeZetaPotential(input: {
  mobilityUmCmVs: number;
  viscosityCp?: number;
  dielectricConst?: number;
  model?: "smoluchowski" | "huckel";
}): ZetaResult {
  const {
    mobilityUmCmVs,
    viscosityCp = 0.89,
    dielectricConst = 78.36,
    model = "smoluchowski",
  } = input;
  if (
    !Number.isFinite(mobilityUmCmVs) ||
    !Number.isFinite(viscosityCp) ||
    !Number.isFinite(dielectricConst)
  ) {
    return { ok: false, error: "Mobility, viscosity, and dielectric constant must be finite." };
  }
  if (viscosityCp <= 0 || dielectricConst <= 0) {
    return { ok: false, error: "Viscosity and dielectric constant must be positive." };
  }

  const eps0 = 8.8541878128e-12;
  const eta = viscosityCp * 1e-3;
  const muM2Vs = mobilityUmCmVs * 1e-8;
  const fKa: 1.5 | 1.0 = model === "smoluchowski" ? 1.5 : 1.0;
  // Henry equation: zeta = (3 * eta * mu_e) / (2 * eps0 * eps_r * f(ka))
  const zetaV = (3 * eta * muM2Vs) / (2 * eps0 * dielectricConst * fKa);
  const zetaMv = zetaV * 1000;
  const absZ = Math.abs(zetaMv);
  const stability =
    absZ >= 30
      ? "Colloidally Stable (≥30 mV)"
      : absZ >= 15
        ? "Moderate Stability"
        : "Aggregation Risk (<15 mV)";

  return {
    ok: true,
    zetaMv,
    fKa,
    stability,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Zeta potential (ζ)", `${zetaMv.toFixed(2)} mV`, `${model} (f(κa)=${fKa})`],
        ["Colloidal stability", stability, "|ζ| criterion"],
      ],
    },
  };
}
