// Fluorescence Quantum Yield, Stern-Volmer Quenching & Inner-Filter Correction (Roadmap D4-114).
import type { TableData } from "../store/types";

export type Result<T> = { ok: true } & T | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface QuantumYieldResult {
  phiSample: number;
  warnings: string[];
  tableData: TableData;
}

export function computeQuantumYield(input: {
  phiRef: number;
  areaSample: number;
  areaRef: number;
  absSample: number;
  absRef: number;
  nSample?: number;
  nRef?: number;
}): Result<QuantumYieldResult> {
  const { phiRef, areaSample, areaRef, absSample, absRef, nSample = 1.333, nRef = 1.333 } = input ?? {};
  if (!Number.isFinite(phiRef) || phiRef <= 0 || phiRef > 1) return { ok: false, error: "phiRef must be in (0, 1]." };
  for (const [k, v] of [["areaSample", areaSample], ["areaRef", areaRef], ["absSample", absSample], ["absRef", absRef], ["nSample", nSample], ["nRef", nRef]] as const) {
    if (!Number.isFinite(v) || v <= 0) return { ok: false, error: `${k} must be finite and > 0.` };
  }
  const phiSample = phiRef * (areaSample / areaRef) * (absRef / absSample) * ((nSample / nRef) ** 2);
  const warnings: string[] = [];
  if (absSample > 0.1 || absRef > 0.1) warnings.push("Absorbance > 0.1: inner-filter distortion likely.");
  if (phiSample > 1) warnings.push("Calculated Φ > 1.0: verify areas and absorbances.");
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Sample Quantum Yield (Φ)", phiSample.toFixed(4)],
      ["Reference Φ", phiRef.toFixed(4)],
      ["Warnings", warnings.length ? warnings.join("; ") : "None"],
    ],
  };
  return { ok: true, phiSample, warnings, tableData };
}

export interface SternVolmerPoint {
  qM: number;
  f0OverF: number;
}

export function parseSternVolmerText(text: string): Result<{ points: SternVolmerPoint[] }> {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const points: SternVolmerPoint[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\t;]+/).map((p) => p.trim());
    if (parts.length !== 2) return { ok: false, error: `Row ${i + 1}: expected 2 columns (qM, F0/F).` };
    if (i === 0 && parseStrictFinite(parts[0]) === null && parseStrictFinite(parts[1]) === null) continue;
    const qM = parseStrictFinite(parts[0]);
    const f0OverF = parseStrictFinite(parts[1]);
    if (qM === null || f0OverF === null || qM < 0 || f0OverF <= 0) {
      return { ok: false, error: `Row ${i + 1}: qM >= 0 and F0/F > 0 required.` };
    }
    points.push({ qM, f0OverF });
  }
  if (points.length < 3) return { ok: false, error: "Need at least 3 Stern-Volmer points." };
  return { ok: true, points };
}

export interface SternVolmerResult {
  kSvM1: number;
  intercept: number;
  r2: number;
  kqM1S1: number;
  staticFlag: boolean;
  tableData: TableData;
}

export function computeSternVolmer(input: { points: SternVolmerPoint[]; tau0Ns?: number }): Result<SternVolmerResult> {
  const { points, tau0Ns = 4 } = input ?? {};
  if (!Array.isArray(points) || points.length < 3) return { ok: false, error: "Need at least 3 points." };
  if (!Number.isFinite(tau0Ns) || tau0Ns <= 0) return { ok: false, error: "tau0Ns must be > 0." };
  for (const p of points) {
    if (!Number.isFinite(p.qM) || !Number.isFinite(p.f0OverF) || p.qM < 0 || p.f0OverF <= 0) {
      return { ok: false, error: "All points require qM >= 0 and F0/F > 0." };
    }
  }
  const n = points.length;
  const mx = points.reduce((s, p) => s + p.qM, 0) / n;
  const my = points.reduce((s, p) => s + p.f0OverF, 0) / n;
  let sxx = 0; let sxy = 0; let syy = 0;
  for (const p of points) {
    const dx = p.qM - mx;
    const dy = p.f0OverF - my;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  if (sxx === 0) return { ok: false, error: "Quencher concentrations [Q] cannot be identical." };
  const kSvM1 = sxy / sxx;
  // Sweep 185: F0/F falling with [Q] is not quenching; it was labelled
  // "Dynamic / collisional" with a negative k_q.
  if (kSvM1 < 0) return { ok: false, error: "Stern-Volmer slope is negative (F0/F falls as [Q] rises); check for swapped F/F0 or enhancement, not quenching." };
  const intercept = my - kSvM1 * mx;
  const r2 = syy > 0 ? (sxy * sxy) / (sxx * syy) : 1;
  const kqM1S1 = kSvM1 / (tau0Ns * 1e-9);
  const staticFlag = kqM1S1 > 1e10;
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["K_SV (M⁻¹)", kSvM1.toFixed(2)],
      ["Intercept", intercept.toFixed(4)],
      ["R²", r2.toFixed(4)],
      ["k_q (M⁻¹s⁻¹)", kqM1S1.toExponential(3)],
      ["Quenching regime", staticFlag ? "Static / complexation (k_q > 1e10)" : "Dynamic / collisional"],
    ],
  };
  return { ok: true, kSvM1, intercept, r2, kqM1S1, staticFlag, tableData };
}

export interface InnerFilterResult {
  correctionFactor: number;
  fCorrected: number;
  warning: boolean;
  tableData: TableData;
}

export function computeInnerFilter(input: {
  fObs: number;
  aEx: number;
  aEm: number;
  dExCm?: number;
  dEmCm?: number;
}): Result<InnerFilterResult> {
  const { fObs, aEx, aEm, dExCm = 1, dEmCm = 1 } = input ?? {};
  if (!Number.isFinite(fObs) || fObs < 0 || !Number.isFinite(aEx) || aEx < 0 || !Number.isFinite(aEm) || aEm < 0) {
    return { ok: false, error: "fObs, aEx, and aEm must be finite and >= 0." };
  }
  if (!Number.isFinite(dExCm) || dExCm <= 0 || !Number.isFinite(dEmCm) || dEmCm <= 0) {
    return { ok: false, error: "Pathlengths dExCm and dEmCm must be > 0." };
  }
  const correctionFactor = Math.pow(10, 0.5 * (aEx * dExCm + aEm * dEmCm));
  const fCorrected = fObs * correctionFactor;
  const warning = aEx + aEm > 0.3;
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Correction factor", correctionFactor.toFixed(4)],
      ["Corrected fluorescence", fCorrected.toFixed(2)],
      ["High-absorbance flag", warning ? "Yes (A_ex+A_em > 0.3)" : "No"],
    ],
  };
  return { ok: true, correctionFactor, fCorrected, warning, tableData };
}
