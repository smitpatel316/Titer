// Michaelis-Menten Enzyme Inhibition Types, Dixon Ki & Mixed Velocity (Roadmap D4-98).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type ApparentInhibitionResult =
  | {
      ok: true;
      mechanism: "competitive" | "uncompetitive" | "noncompetitive" | "mixed";
      kmApp: number;
      vmaxApp: number;
      alphaTerm: number;
      alphaPrimeTerm: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeApparentInhibition(input: {
  vmax: number;
  km: number;
  inhibitorConc: number;
  ki: number;
  alphaFactor?: number;
  mechanism: "competitive" | "uncompetitive" | "noncompetitive" | "mixed";
}): ApparentInhibitionResult {
  const { vmax, km, inhibitorConc, ki, alphaFactor = 2, mechanism } = input;
  if (
    mechanism !== "competitive" &&
    mechanism !== "uncompetitive" &&
    mechanism !== "noncompetitive" &&
    mechanism !== "mixed"
  ) {
    return { ok: false, error: 'mechanism must be "competitive", "uncompetitive", "noncompetitive", or "mixed".' };
  }
  if (![vmax, km, inhibitorConc, ki, alphaFactor].every(Number.isFinite)) {
    return { ok: false, error: "All inhibition inputs must be finite." };
  }
  if (vmax <= 0 || km <= 0 || inhibitorConc < 0 || ki <= 0 || alphaFactor <= 0) {
    return { ok: false, error: "Vmax, Km, Ki, alphaFactor > 0 and [I] >= 0 required." };
  }
  const ratio = inhibitorConc / ki;
  let alphaTerm = 1;
  let alphaPrimeTerm = 1;
  if (mechanism === "competitive") {
    alphaTerm = 1 + ratio;
  } else if (mechanism === "uncompetitive") {
    alphaPrimeTerm = 1 + ratio;
  } else if (mechanism === "noncompetitive") {
    alphaTerm = 1 + ratio;
    alphaPrimeTerm = 1 + ratio;
  } else {
    alphaTerm = 1 + ratio;
    alphaPrimeTerm = 1 + ratio / alphaFactor;
  }
  const vmaxApp = vmax / alphaPrimeTerm;
  const kmApp = (km * alphaTerm) / alphaPrimeTerm;

  return {
    ok: true,
    mechanism,
    kmApp,
    vmaxApp,
    alphaTerm,
    alphaPrimeTerm,
    tableData: {
      columns: ["Parameter", "Value", "Note"],
      rows: [
        ["Mechanism", mechanism, `α = ${alphaTerm.toFixed(2)}, α' = ${alphaPrimeTerm.toFixed(2)}`],
        ["Apparent Km", kmApp.toFixed(3), `Baseline Km = ${km}`],
        ["Apparent Vmax", vmaxApp.toFixed(3), `Baseline Vmax = ${vmax}`],
      ],
    },
  };
}

export type DixonKiResult =
  | { ok: true; ki: number; intersectionI: number; intersectionInvV: number; tableData: TableData }
  | { ok: false; error: string };

export function computeDixonKi(input: {
  s1: number;
  v1AtZero: number;
  v1AtI: number;
  s2: number;
  v2AtZero: number;
  v2AtI: number;
  inhibitorConc: number;
}): DixonKiResult {
  const { s1, v1AtZero, v1AtI, s2, v2AtZero, v2AtI, inhibitorConc } = input;
  if (![s1, v1AtZero, v1AtI, s2, v2AtZero, v2AtI, inhibitorConc].every(Number.isFinite)) {
    return { ok: false, error: "All Dixon Ki inputs must be finite." };
  }
  if (s1 <= 0 || s2 <= 0 || s1 === s2 || v1AtZero <= 0 || v1AtI <= 0 || v2AtZero <= 0 || v2AtI <= 0 || inhibitorConc <= 0) {
    return { ok: false, error: "Distinct positive [S], positive velocities, and [I] > 0 required." };
  }
  const b1 = 1 / v1AtZero;
  const m1 = (1 / v1AtI - b1) / inhibitorConc;
  const b2 = 1 / v2AtZero;
  const m2 = (1 / v2AtI - b2) / inhibitorConc;
  if (Math.abs(m1 - m2) < 1e-12) return { ok: false, error: "Dixon lines are parallel; cannot determine unique intersection." };
  const intersectionI = (b2 - b1) / (m1 - m2);
  const intersectionInvV = m1 * intersectionI + b1;
  const ki = -intersectionI;
  if (!(ki > 0)) return { ok: false, error: `Lines intersect at [I] = ${intersectionI.toFixed(3)} (non-positive Ki).` };

  return {
    ok: true,
    ki,
    intersectionI,
    intersectionInvV,
    tableData: {
      columns: ["Metric", "Value", "Note"],
      rows: [
        ["Dixon Ki", ki.toFixed(4), `Intersection at [I] = ${intersectionI.toFixed(4)}`],
        ["1/v at intersection", intersectionInvV.toFixed(4), "Line 1 & Line 2"],
      ],
    },
  };
}

export type MixedVelocityResult =
  | { ok: true; vInhibited: number; vUninhibited: number; pctInhibition: number; tableData: TableData }
  | { ok: false; error: string };

export function computeMixedVelocity(input: {
  vmax: number;
  km: number;
  substrateConc: number;
  inhibitorConc: number;
  ki: number;
  alphaFactor: number;
}): MixedVelocityResult {
  const { vmax, km, substrateConc, inhibitorConc, ki, alphaFactor } = input;
  if (![vmax, km, substrateConc, inhibitorConc, ki, alphaFactor].every(Number.isFinite)) {
    return { ok: false, error: "All mixed velocity inputs must be finite." };
  }
  if (vmax <= 0 || km <= 0 || substrateConc <= 0 || inhibitorConc < 0 || ki <= 0 || alphaFactor <= 0) {
    return { ok: false, error: "Vmax, Km, [S], Ki, α > 0 and [I] >= 0 required." };
  }
  const vUninhibited = (vmax * substrateConc) / (km + substrateConc);
  const denom = km * (1 + inhibitorConc / ki) + substrateConc * (1 + inhibitorConc / (alphaFactor * ki));
  const vInhibited = (vmax * substrateConc) / denom;
  const pctInhibition = 100 * (1 - vInhibited / vUninhibited);

  return {
    ok: true,
    vInhibited,
    vUninhibited,
    pctInhibition,
    tableData: {
      columns: ["Metric", "Value", "Note"],
      rows: [
        ["Uninhibited v₀", vUninhibited.toFixed(3), `[S] = ${substrateConc}`],
        ["Inhibited v", vInhibited.toFixed(3), `[I] = ${inhibitorConc}, α = ${alphaFactor}`],
        ["% Inhibition", `${pctInhibition.toFixed(1)}%`, "Mixed-model velocity"],
      ],
    },
  };
}
