// Comet assay (single-cell gel electrophoresis) DNA damage calculator (Roadmap D4-234).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface CometTailDnaResult {
  tailDnaPct: number;
  headDnaPct: number;
  damageClass: string;
  tableData: TableData;
}

export function computeCometTailDnaPct(input: {
  headIntensity: number;
  tailIntensity: number;
}): Result<CometTailDnaResult> {
  const { headIntensity, tailIntensity } = input ?? {};
  if (!Number.isFinite(headIntensity) || !Number.isFinite(tailIntensity) || headIntensity < 0 || tailIntensity < 0) {
    return { ok: false, error: "Head and tail fluorescence intensities must be finite and >= 0." };
  }
  const scale = Math.max(headIntensity, tailIntensity);
  if (scale <= 0) {
    return { ok: false, error: "Total comet intensity (head + tail) must be > 0." };
  }
  // Scale before summing so 1e308-scale intensities do not overflow to
  // Infinity and collapse the percentage to 0.
  const tailDnaPct = ((tailIntensity / scale) / (headIntensity / scale + tailIntensity / scale)) * 100;
  const headDnaPct = 100 - tailDnaPct;
  const damageClass =
    tailDnaPct < 5
      ? "Class 0 (Minimal, <5%)"
      : tailDnaPct < 20
        ? "Class 1 (Low, 5–20%)"
        : tailDnaPct < 40
          ? "Class 2 (Medium, 20–40%)"
          : tailDnaPct < 80
            ? "Class 3 (High, 40–80%)"
            : "Class 4 (Extreme, ≥80%)";

  const tableData: TableData = {
    columns: ["Comet % Tail DNA", "Value"],
    rows: [
      ["Head DNA (%)", `${headDnaPct.toFixed(2)}%`],
      ["Tail DNA (%)", `${tailDnaPct.toFixed(2)}%`],
      ["Damage Tier", damageClass],
    ],
  };

  return finiteOk({ ok: true, tailDnaPct, headDnaPct, damageClass, tableData });
}

export interface OliveTailMomentResult {
  oliveTailMoment: number;
  centerSeparationUm: number;
  tailDnaPct: number;
  tableData: TableData;
}

export function computeOliveTailMoment(input: {
  tailDnaPct: number;
  headMeanPosUm: number;
  tailMeanPosUm: number;
}): Result<OliveTailMomentResult> {
  const { tailDnaPct, headMeanPosUm, tailMeanPosUm } = input ?? {};
  if (
    !Number.isFinite(tailDnaPct) ||
    tailDnaPct < 0 ||
    tailDnaPct > 100 ||
    !Number.isFinite(headMeanPosUm) ||
    !Number.isFinite(tailMeanPosUm)
  ) {
    return { ok: false, error: "Require %Tail DNA in [0, 100] and finite centroid positions (µm)." };
  }
  const centerSeparationUm = Math.abs(tailMeanPosUm - headMeanPosUm);
  const oliveTailMoment = (tailDnaPct / 100) * centerSeparationUm;
  if (!Number.isFinite(centerSeparationUm) || !Number.isFinite(oliveTailMoment)) {
    return { ok: false, error: "Centroid separation is too large to represent (overflow)." };
  }

  const tableData: TableData = {
    columns: ["Olive Tail Moment (OTM)", "Value"],
    rows: [
      ["Centroid Separation |x_tail − x_head|", `${centerSeparationUm.toFixed(2)} µm`],
      ["Tail DNA (%)", `${tailDnaPct.toFixed(2)}%`],
      ["Olive Tail Moment", `${oliveTailMoment.toFixed(3)} µm`],
    ],
  };

  return finiteOk({ ok: true, oliveTailMoment, centerSeparationUm, tailDnaPct, tableData });
}

export interface CometMigrationResult {
  netTailLengthUm: number;
  tailToHeadRatio: number;
  tableData: TableData;
}

export function computeCometMigrationIndex(input: {
  totalLengthUm: number;
  headDiameterUm: number;
}): Result<CometMigrationResult> {
  const { totalLengthUm, headDiameterUm } = input ?? {};
  if (
    !Number.isFinite(totalLengthUm) ||
    !Number.isFinite(headDiameterUm) ||
    headDiameterUm <= 0 ||
    totalLengthUm < headDiameterUm
  ) {
    return { ok: false, error: "Require head diameter > 0 µm and total length >= head diameter." };
  }
  const netTailLengthUm = totalLengthUm - headDiameterUm;
  const tailToHeadRatio = totalLengthUm / headDiameterUm;
  if (!Number.isFinite(netTailLengthUm) || !Number.isFinite(tailToHeadRatio)) {
    return { ok: false, error: "Lengths are too extreme to represent the migration ratio (overflow)." };
  }

  const tableData: TableData = {
    columns: ["Comet Migration Index", "Value"],
    rows: [
      ["Net Tail Length", `${netTailLengthUm.toFixed(2)} µm`],
      ["Total-to-Head Length Ratio", `${tailToHeadRatio.toFixed(3)}×`],
    ],
  };

  return finiteOk({ ok: true, netTailLengthUm, tailToHeadRatio, tableData });
}
