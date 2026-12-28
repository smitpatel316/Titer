// X-ray Crystallography Matthews Coefficient, Bragg d-Spacing & Cryo-EM Grid Density (Roadmap D4-102).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function computeMatthewsCoeff(input: {
  unitCellVolumeA3: number;
  zSymmetryOps: number;
  mwDa: number;
  copiesInAsu: number;
}): { ok: true; vm: number; solventPct: number; verdict: string; tableData: TableData } | { ok: false; error: string } {
  const { unitCellVolumeA3, zSymmetryOps, mwDa, copiesInAsu } = input;
  if (![unitCellVolumeA3, zSymmetryOps, mwDa, copiesInAsu].every(Number.isFinite) || unitCellVolumeA3 <= 0 || mwDa <= 0 || !Number.isInteger(zSymmetryOps) || zSymmetryOps < 1 || !Number.isInteger(copiesInAsu) || copiesInAsu < 1) {
    return { ok: false, error: "Positive volume/MW and integer Z, copies >= 1 required." };
  }
  const vm = unitCellVolumeA3 / (zSymmetryOps * mwDa * copiesInAsu);
  const solventPct = Math.max(0, Math.min(100, 100 * (1 - 1.23 / vm)));
  const verdict = vm >= 1.6 && vm <= 4.0 ? "Plausible" : vm < 1.6 ? "Too tight" : "Very high solvent";
  return {
    ok: true,
    vm,
    solventPct,
    verdict,
    tableData: {
      columns: ["Metric", "Value", "Note"],
      rows: [
        ["Matthews V_M", vm.toFixed(2), "Å³/Da"],
        ["Solvent Content", `${solventPct.toFixed(1)}%`, verdict],
      ],
    },
  };
}

export function computeBraggResolution(input: {
  wavelengthA: number;
  twoThetaDeg: number;
}): { ok: true; dSpacingA: number; tableData: TableData } | { ok: false; error: string } {
  const { wavelengthA, twoThetaDeg } = input;
  if (![wavelengthA, twoThetaDeg].every(Number.isFinite) || wavelengthA <= 0 || twoThetaDeg <= 0 || twoThetaDeg >= 180) {
    return { ok: false, error: "wavelength > 0 Å and 0 < 2θ < 180° required." };
  }
  const thetaRad = (twoThetaDeg * Math.PI) / 360;
  const dSpacingA = wavelengthA / (2 * Math.sin(thetaRad));
  return {
    ok: true,
    dSpacingA,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Bragg Resolution (d)", dSpacingA.toFixed(3), "Å"],
        ["θ", (twoThetaDeg / 2).toFixed(2), "deg"],
      ],
    },
  };
}

export function computeCryoEmGridDensity(input: {
  concMgMl: number;
  mwKda: number;
  iceThicknessNm: number;
  fieldViewNm: number;
}): { ok: true; molarityUm: number; particlesPerUm3: number; particlesPerFov: number; tableData: TableData } | { ok: false; error: string } {
  const { concMgMl, mwKda, iceThicknessNm, fieldViewNm } = input;
  if (![concMgMl, mwKda, iceThicknessNm, fieldViewNm].every(Number.isFinite) || concMgMl <= 0 || mwKda <= 0 || iceThicknessNm <= 0 || fieldViewNm <= 0) {
    return { ok: false, error: "All cryo-EM grid inputs must be > 0." };
  }
  // c [mg/mL = g/L] / (MW [kDa] * 1000) -> M; * 1e6 -> uM
  const molarityUm = (concMgMl / mwKda) * 1000;
  // 1 M = 6.022e8 molecules / um^3; 1 uM = 602.214 molecules / um^3
  const particlesPerUm3 = molarityUm * 602.214;
  const fovVolUm3 = (fieldViewNm / 1000) ** 2 * (iceThicknessNm / 1000);
  const particlesPerFov = particlesPerUm3 * fovVolUm3;
  return {
    ok: true,
    molarityUm,
    particlesPerUm3,
    particlesPerFov,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Sample Molarity", molarityUm.toFixed(2), "µM"],
        ["Concentration", particlesPerUm3.toFixed(0), "particles/µm³"],
        ["Particles / FOV", particlesPerFov.toFixed(1), "per micrograph"],
      ],
    },
  };
}
