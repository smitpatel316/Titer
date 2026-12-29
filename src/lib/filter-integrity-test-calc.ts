// Sterilizing-filter integrity tests: theoretical bubble point
// (Young-Laplace), diffusive-flow limit scaled by membrane area,
// and pressure-hold decay converted to a leak rate (Roadmap D4-168).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const NOT_FINITE = "Result is not finite; check input magnitudes.";

export interface BubbleResult { bubblePointBar: number; tableData: TableData }
export function computeBubblePoint(input: {
  poreUm: number; surfaceTensionMnM?: number; contactAngleDeg?: number;
}): Result<BubbleResult> {
  const pore = input?.poreUm;
  const gamma = input?.surfaceTensionMnM ?? 72.8; // water, mN/m
  const angle = input?.contactAngleDeg ?? 0;
  if (![pore, gamma].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "Pore size and surface tension must be positive." };
  }
  if (!Number.isFinite(angle) || angle < 0 || angle >= 90) {
    return { ok: false, error: "Contact angle must be in [0, 90) degrees." };
  }
  // Young-Laplace: P = 4 gamma cos(theta) / d. gamma mN/m -> N/m,
  // pore um -> m, Pa -> bar.
  const bubblePointBar = (4 * (gamma / 1000) * Math.cos((angle * Math.PI) / 180)) / (pore * 1e-6) / 1e5;
  if (!Number.isFinite(bubblePointBar)) return { ok: false, error: NOT_FINITE };
  return { ok: true, bubblePointBar, tableData: {
    columns: ["Filter bubble point (Young-Laplace)", "Value"],
    rows: [["Theoretical bubble point", `${bubblePointBar.toPrecision(4)} bar`],
           ["Assumptions", `Cylindrical pore ${pore} um; wetting fluid ${gamma} mN/m; contact angle ${angle} deg. Real membranes read lower (pore distribution/shape factor) — use the vendor spec for release.`]],
  } };
}

export interface DiffusiveResult { limitMlMin: number; tableData: TableData }
export function computeDiffusiveFlowLimit(input: {
  areaM2: number; limitPerM2MlMin?: number;
}): Result<DiffusiveResult> {
  const area = input?.areaM2;
  const per = input?.limitPerM2MlMin ?? 25;
  if (![area, per].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "Membrane area and per-area limit must be positive." };
  }
  const limitMlMin = area * per;
  if (!Number.isFinite(limitMlMin)) return { ok: false, error: NOT_FINITE };
  return { ok: true, limitMlMin, tableData: {
    columns: ["Filter diffusive-flow limit", "Value"],
    rows: [["Diffusive-flow limit", `${limitMlMin.toPrecision(4)} mL/min`],
           ["Assumptions", `${per} mL/min per m2 over ${area} m2 at the vendor test pressure`]],
  } };
}

export interface PressureHoldResult { leakMlMin: number; tableData: TableData }
export function computePressureHoldLeak(input: {
  decayMbarMin: number; upstreamVolumeMl?: number; atmosphericMbar?: number;
}): Result<PressureHoldResult> {
  const decay = input?.decayMbarMin;
  const volume = input?.upstreamVolumeMl ?? 1000;
  const atm = input?.atmosphericMbar ?? 1013;
  // Zero decay is a perfect hold (0 leak), not an error (sweep188).
  if (!Number.isFinite(decay) || decay < 0 || ![volume, atm].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "Decay rate must be non-negative; upstream volume and atmospheric pressure must be positive." };
  }
  const leakMlMin = (decay * volume) / atm;
  if (!Number.isFinite(leakMlMin)) return { ok: false, error: NOT_FINITE };
  return { ok: true, leakMlMin, tableData: {
    columns: ["Filter pressure-hold leak rate", "Value"],
    rows: [["Equivalent leak rate", `${leakMlMin.toPrecision(4)} mL/min`],
           ["Assumptions", `Decay ${decay} mbar/min; upstream volume ${volume} mL; isothermal, ideal gas`]],
  } };
}
