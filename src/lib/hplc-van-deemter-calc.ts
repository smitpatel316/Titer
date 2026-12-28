// HPLC Van Deemter Plate Height, Purnell Resolution & Kozeny-Carman Backpressure (Roadmap D4-94).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type VanDeemterResult =
  | {
      ok: true;
      hUm: number;
      platesN: number;
      uOptMmS: number;
      hMinUm: number;
      maxPlatesN: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeVanDeemter(input: {
  aUm: number;
  bUmMmS: number;
  cS: number;
  linearVelMmS: number;
  columnLengthMm: number;
}): VanDeemterResult {
  const { aUm, bUmMmS, cS, linearVelMmS, columnLengthMm } = input;
  if (![aUm, bUmMmS, cS, linearVelMmS, columnLengthMm].every(Number.isFinite)) {
    return { ok: false, error: "All Van Deemter inputs must be finite numbers." };
  }
  if (aUm < 0 || bUmMmS <= 0 || cS <= 0 || linearVelMmS <= 0 || columnLengthMm <= 0) {
    return { ok: false, error: "A must be >= 0; B, C, linear velocity, and column length must be > 0." };
  }
  // H (um) = A + B/u + C*u (u in mm/s, C in um/(mm/s) = ms)
  const hUm = aUm + bUmMmS / linearVelMmS + cS * linearVelMmS;
  const uOptMmS = Math.sqrt(bUmMmS / cS);
  const hMinUm = aUm + 2 * Math.sqrt(bUmMmS * cS);
  const platesN = (columnLengthMm * 1000) / hUm;
  const maxPlatesN = (columnLengthMm * 1000) / hMinUm;

  return {
    ok: true,
    hUm,
    platesN,
    uOptMmS,
    hMinUm,
    maxPlatesN,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Plate Height (H)", hUm.toFixed(2), "µm"],
        ["Theoretical Plates (N)", Math.round(platesN).toString(), "plates"],
        ["Optimal Velocity (u_opt)", uOptMmS.toFixed(2), "mm/s"],
        ["Min Plate Height (H_min)", hMinUm.toFixed(2), "µm"],
        ["Max Plates (N_max)", Math.round(maxPlatesN).toString(), "plates"],
      ],
    },
  };
}

export type PurnellResult =
  | {
      ok: true;
      resolutionRs: number;
      requiredPlatesN: number | null;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computePurnellResolution(input: {
  platesN: number;
  selectivityAlpha: number;
  retentionK2: number;
  targetRs?: number;
}): PurnellResult {
  const { platesN, selectivityAlpha, retentionK2, targetRs = 1.5 } = input;
  if (![platesN, selectivityAlpha, retentionK2, targetRs].every(Number.isFinite)) {
    return { ok: false, error: "All Purnell parameters must be finite numbers." };
  }
  if (platesN <= 0 || selectivityAlpha <= 1 || retentionK2 <= 0 || targetRs <= 0) {
    return { ok: false, error: "N, k2, and targetRs must be > 0; selectivity α must be > 1." };
  }
  const factor = ((selectivityAlpha - 1) / selectivityAlpha) * (retentionK2 / (1 + retentionK2));
  const resolutionRs = 0.25 * Math.sqrt(platesN) * factor;
  const requiredPlatesN = (4 * targetRs / factor) ** 2;

  return {
    ok: true,
    resolutionRs,
    requiredPlatesN,
    tableData: {
      columns: ["Metric", "Value", "Note"],
      rows: [
        ["Resolution (Rs)", resolutionRs.toFixed(2), resolutionRs >= 1.5 ? "Baseline resolved" : "Partial overlap"],
        [`N for Rs = ${targetRs.toFixed(1)}`, Math.ceil(requiredPlatesN).toString(), "Purnell equation"],
      ],
    },
  };
}

export type BackpressureResult =
  | {
      ok: true;
      pressureBar: number;
      pressurePsi: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeColumnBackpressure(input: {
  viscosityCp: number;
  columnLengthMm: number;
  linearVelMmS: number;
  particleSizeUm: number;
  flowResistancePhi?: number;
}): BackpressureResult {
  const { viscosityCp, columnLengthMm, linearVelMmS, particleSizeUm, flowResistancePhi = 500 } = input;
  if (![viscosityCp, columnLengthMm, linearVelMmS, particleSizeUm, flowResistancePhi].every(Number.isFinite)) {
    return { ok: false, error: "All backpressure inputs must be finite numbers." };
  }
  if (viscosityCp <= 0 || columnLengthMm <= 0 || linearVelMmS <= 0 || particleSizeUm <= 0 || flowResistancePhi <= 0) {
    return { ok: false, error: "All backpressure parameters must be > 0." };
  }
  // SI: eta [Pa*s] = cP*1e-3, L [m] = mm*1e-3, u [m/s] = mm/s*1e-3, dp [m] = um*1e-6
  const eta = viscosityCp * 1e-3;
  const L = columnLengthMm * 1e-3;
  const u = linearVelMmS * 1e-3;
  const dp = particleSizeUm * 1e-6;
  const deltaPa = (flowResistancePhi * eta * L * u) / (dp * dp);
  const pressureBar = deltaPa / 1e5;
  const pressurePsi = pressureBar * 14.5037738;

  return {
    ok: true,
    pressureBar,
    pressurePsi,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Pressure Drop (ΔP)", pressureBar.toFixed(1), "bar"],
        ["Pressure Drop (ΔP)", pressurePsi.toFixed(0), "psi"],
        ["Flow Resistance (φ)", flowResistancePhi.toFixed(0), "dimensionless"],
      ],
    },
  };
}
