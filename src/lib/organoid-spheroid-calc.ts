// 3D Organoid & Spheroid Volume, TGI & Matrigel Dome Calculator (Roadmap D4-49).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type SpheroidVolumeResult =
  | {
      ok: true;
      volumeNl: number;
      equivDiamUm: number;
      aspectRatio: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeSpheroidVolume(input: {
  lengthUm: number;
  widthUm: number;
}): SpheroidVolumeResult {
  const { lengthUm, widthUm } = input;
  if (!Number.isFinite(lengthUm) || !Number.isFinite(widthUm)) {
    return { ok: false, error: "Length and width must be finite numbers." };
  }
  if (lengthUm <= 0 || widthUm <= 0) {
    return { ok: false, error: "Length and width must be strictly positive (µm)." };
  }
  // Prolate ellipsoid: V = (pi/6) * major * minor^2; 1e6 µm³ = 1 nL.
  // Sweep 181: length is not guaranteed the major axis; L=100,W=200
  // previously doubled the volume vs the same spheroid entered L=200,W=100.
  const majorUm = Math.max(lengthUm, widthUm);
  const minorUm = Math.min(lengthUm, widthUm);
  const volumeNl = (Math.PI / 6) * majorUm * minorUm * minorUm * 1e-6;
  const equivDiamUm = Math.cbrt(majorUm * minorUm * minorUm);
  const aspectRatio = majorUm / minorUm;
  if (![volumeNl, equivDiamUm, aspectRatio].every(Number.isFinite)) {
    return { ok: false, error: "Spheroid volume is out of range (overflow); check magnitudes." };
  }

  return {
    ok: true,
    volumeNl,
    equivDiamUm,
    aspectRatio,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Prolate volume", volumeNl.toFixed(4), "nL"],
        ["Equivalent diameter", equivDiamUm.toFixed(1), "µm"],
        ["Aspect ratio", aspectRatio.toFixed(2), "major / minor"],
      ],
    },
  };
}

export type GrowthTgiResult =
  | {
      ok: true;
      controlDoublingDays: number;
      tgiPct: number;
      treatedFold: number;
      controlFold: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeGrowthTgi(input: {
  treatedV0: number;
  treatedVf: number;
  controlV0: number;
  controlVf: number;
  days: number;
}): GrowthTgiResult {
  const { treatedV0, treatedVf, controlV0, controlVf, days } = input;
  if (
    !Number.isFinite(treatedV0) ||
    !Number.isFinite(treatedVf) ||
    !Number.isFinite(controlV0) ||
    !Number.isFinite(controlVf) ||
    !Number.isFinite(days)
  ) {
    return { ok: false, error: "All growth/TGI inputs must be finite numbers." };
  }
  // Treated final volume may be 0 (complete regression; TGI > 100%),
  // sibling of the sweep-182 zero-activity purification fix.
  if (treatedV0 <= 0 || treatedVf < 0 || controlV0 <= 0 || controlVf <= controlV0 || days <= 0) {
    return {
      ok: false,
      error: "Baseline volumes/days must be > 0, treated final volume ≥ 0, and control final volume must exceed baseline.",
    };
  }
  const controlFold = controlVf / controlV0;
  const treatedFold = treatedVf / treatedV0;
  const controlDoublingDays = (days * Math.LN2) / Math.log(controlFold);
  const tgiPct = 100 * (1 - (treatedVf - treatedV0) / (controlVf - controlV0));
  if (![controlFold, treatedFold, controlDoublingDays, tgiPct].every(Number.isFinite)) {
    return { ok: false, error: "Growth/TGI result is out of range (overflow); check magnitudes." };
  }

  return {
    ok: true,
    controlDoublingDays,
    tgiPct,
    treatedFold,
    controlFold,
    tableData: {
      columns: ["Metric", "Value", "Units / Notes"],
      rows: [
        ["TGI", `${tgiPct.toFixed(1)}%`, "Tumor/organoid growth inhibition"],
        ["Control doubling time", controlDoublingDays.toFixed(2), "days"],
        ["Treated fold growth", `${treatedFold.toFixed(2)}×`, `${days} days`],
        ["Control fold growth", `${controlFold.toFixed(2)}×`, `${days} days`],
      ],
    },
  };
}

export type MatrigelDomeResult =
  | {
      ok: true;
      totalMatrigelUl: number;
      totalOrganoids: number;
      concPerMl: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeMatrigelDomes(input: {
  domes: number;
  domeVolUl: number;
  organoidsPerDome: number;
  overagePct?: number;
}): MatrigelDomeResult {
  const { domes, domeVolUl, organoidsPerDome, overagePct = 10 } = input;
  if (
    !Number.isFinite(domes) ||
    !Number.isFinite(domeVolUl) ||
    !Number.isFinite(organoidsPerDome) ||
    !Number.isFinite(overagePct)
  ) {
    return { ok: false, error: "All Matrigel dome inputs must be finite numbers." };
  }
  if (!Number.isInteger(domes) || domes < 1 || domeVolUl <= 0 || !Number.isInteger(organoidsPerDome) || organoidsPerDome < 1 || overagePct < 0) {
    return { ok: false, error: "Domes ≥ 1, vol > 0, integer organoids/dome ≥ 1, and overage ≥ 0 required." };
  }
  const factor = 1 + overagePct / 100;
  const totalMatrigelUl = domes * domeVolUl * factor;
  const totalOrganoids = Math.ceil(domes * organoidsPerDome * factor);
  const concPerMl = (organoidsPerDome / domeVolUl) * 1000;

  return {
    ok: true,
    totalMatrigelUl,
    totalOrganoids,
    concPerMl,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Total Matrigel", totalMatrigelUl.toFixed(1), `µL (+${overagePct}% overage)`],
        ["Total organoids", String(totalOrganoids), "organoids"],
        ["Suspension density", concPerMl.toFixed(0), "organoids/mL"],
      ],
    },
  };
}
