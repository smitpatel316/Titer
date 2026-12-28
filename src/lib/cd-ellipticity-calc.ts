// Circular Dichroism (CD) MRE, Scholtz-Baldwin Helix & 222/208 Ratio Calculator (Roadmap D4-57).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type CdMreResult =
  | {
      ok: true;
      mrwDa: number;
      mre: number;
      molarEllipticity: number;
      deltaEpsilon: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeCdMre(input: {
  thetaMdeg: number;
  mwDa: number;
  nResidues: number;
  concMgMl: number;
  pathCm: number;
}): CdMreResult {
  const { thetaMdeg, mwDa, nResidues, concMgMl, pathCm } = input;
  if (![thetaMdeg, mwDa, nResidues, concMgMl, pathCm].every((v) => Number.isFinite(v))) {
    return { ok: false, error: "All CD ellipticity inputs must be finite numbers." };
  }
  if (mwDa <= 0 || concMgMl <= 0 || pathCm <= 0 || !Number.isInteger(nResidues) || nResidues <= 0) {
    return { ok: false, error: "MW, concentration, and pathlength must be > 0; residue count a positive integer." };
  }
  const mrwDa = mwDa / nResidues;
  const denom = 10 * concMgMl * pathCm;
  const mre = (thetaMdeg * mrwDa) / denom;
  const molarEllipticity = (thetaMdeg * mwDa) / denom;
  // Per-residue Δε (from MRE, not molar ellipticity): [θ]mrw = 3298·Δεmrw.
  // Labelling this plain Δε invites a factor-of-n error vs molar Δε.
  const deltaEpsilon = mre / 3298;
  if (![mrwDa, mre, molarEllipticity, deltaEpsilon].every(Number.isFinite)) {
    return { ok: false, error: "CD ellipticity result is out of range (overflow); check input magnitudes." };
  }

  return {
    ok: true,
    mrwDa,
    mre,
    molarEllipticity,
    deltaEpsilon,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Mean residue weight (MRW)", mrwDa.toFixed(2), "Da/res"],
        ["Mean residue ellipticity [θ]", mre.toFixed(1), "deg·cm²·dmol⁻¹"],
        ["Molar ellipticity", molarEllipticity.toFixed(0), "deg·cm²·dmol⁻¹"],
        ["Δε (per residue)", deltaEpsilon.toFixed(3), "M⁻¹·cm⁻¹ per residue"],
      ],
    },
  };
}

export type CdHelixResult =
  | {
      ok: true;
      mre100: number;
      mre0: number;
      rawPct: number;
      clampedPct: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeHelixScholtzBaldwin(input: {
  mre222: number;
  nResidues: number;
  tempC: number;
}): CdHelixResult {
  const { mre222, nResidues, tempC } = input;
  if (![mre222, nResidues, tempC].every((v) => Number.isFinite(v))) {
    return { ok: false, error: "MRE(222), residue count, and temperature must be finite." };
  }
  if (!Number.isInteger(nResidues) || nResidues < 3) {
    return { ok: false, error: "Residue count must be an integer ≥ 3 for the Scholtz–Baldwin formula." };
  }
  if (tempC <= -273.15) {
    return { ok: false, error: "Temperature must be > -273.15 °C." };
  }
  const mre100 = -40000 * (1 - 2.5 / nResidues);
  const mre0 = 640 - 45 * tempC;
  if (!(mre0 > mre100)) {
    // At extreme temperatures the coil reference crosses the helix
    // reference and the interpolation inverts (more negative MRE then
    // reads as less helix); equality was the only case refused before.
    return { ok: false, error: "Degenerate reference ellipticity bounds: coil reference must exceed helix reference (check temperature)." };
  }
  const rawPct = (100 * (mre222 - mre0)) / (mre100 - mre0);
  if (!Number.isFinite(rawPct)) {
    return { ok: false, error: "Helix result is out of range (overflow); check MRE magnitude." };
  }
  const clampedPct = Math.min(100, Math.max(0, rawPct));

  return {
    ok: true,
    mre100,
    mre0,
    rawPct,
    clampedPct,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["α-helix content (clamped)", clampedPct.toFixed(1), "%"],
        ["α-helix content (raw)", rawPct.toFixed(1), "%"],
        ["[θ]100% reference", mre100.toFixed(0), "deg·cm²·dmol⁻¹"],
        ["[θ]0% reference", mre0.toFixed(0), "deg·cm²·dmol⁻¹"],
      ],
    },
  };
}

export type CdRatioResult =
  | {
      ok: true;
      ratio222To208: number;
      conformation:
        | "Coiled-coil / interacting helices"
        | "Isolated α-helix"
        | "Low / mixed helicity";
      htStatus: "Optimal (<600 V)" | "Caution (600–700 V)" | "Saturated (>700 V)";
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeCdRatio222To208(input: {
  theta222: number;
  theta208: number;
  htVoltageV: number;
}): CdRatioResult {
  const { theta222, theta208, htVoltageV } = input;
  if (![theta222, theta208, htVoltageV].every((v) => Number.isFinite(v))) {
    return { ok: false, error: "CD signals and HT voltage must be finite numbers." };
  }
  if (theta208 === 0 || htVoltageV <= 0) {
    return { ok: false, error: "θ(208 nm) must be non-zero and HT voltage must be > 0 V (0 V is detector-off, not optimal)." };
  }
  if (theta208 > 0 || theta222 > 0) {
    // The 222/208 conformation bands are both negative for α-helix;
    // a positive pair (e.g. +21/+20 = 1.05) was classified coiled-coil.
    return { ok: false, error: "θ(222 nm) and θ(208 nm) must both be ≤ 0 (helix bands are negative) for the 222/208 conformation ratio." };
  }
  const ratio222To208 = theta222 / theta208;
  if (!Number.isFinite(ratio222To208)) {
    return { ok: false, error: "222/208 ratio is out of range (overflow); check signal magnitudes." };
  }
  const conformation =
    ratio222To208 >= 1.0
      ? "Coiled-coil / interacting helices"
      : ratio222To208 >= 0.75
        ? "Isolated α-helix"
        : "Low / mixed helicity";
  const htStatus =
    htVoltageV < 600
      ? "Optimal (<600 V)"
      : htVoltageV <= 700
        ? "Caution (600–700 V)"
        : "Saturated (>700 V)";

  return {
    ok: true,
    ratio222To208,
    conformation,
    htStatus,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["θ(222) / θ(208) ratio", ratio222To208.toFixed(3), conformation],
        ["HT voltage", `${htVoltageV.toFixed(0)} V`, htStatus],
      ],
    },
  };
}
