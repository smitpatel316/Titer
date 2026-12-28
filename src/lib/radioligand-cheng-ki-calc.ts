// Schild pA2 Regression, Leff-Dougall Functional Kb & Black-Leff Operational Model (Roadmap D4-103).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export interface SchildPoint { concM: number; doseRatio: number }

export function parseSchildPairsText(text: string): { ok: true; points: SchildPoint[] } | { ok: false; error: string } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return { ok: false, error: "Enter >= 2 Schild rows (concM, doseRatio > 1)." };
  const points: SchildPoint[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\t;]+/).map((p) => p.trim());
    // Sweep 185: only an all-non-numeric first row is a header; "bad, 2"
    // is a corrupt data row and must not be silently dropped.
    if (i === 0 && parts.every((p) => parseStrictFinite(p) === null) && /[a-zA-Z]/.test(lines[i])) continue;
    if (parts.length < 2) return { ok: false, error: `Row ${i + 1}: expected "concM, doseRatio".` };
    const concM = parseStrictFinite(parts[0]);
    const doseRatio = parseStrictFinite(parts[1]);
    if (concM === null || concM <= 0 || doseRatio === null || doseRatio <= 1) {
      return { ok: false, error: `Row ${i + 1}: concM > 0 and doseRatio > 1 required.` };
    }
    points.push({ concM, doseRatio });
  }
  if (points.length < 2) return { ok: false, error: "At least 2 Schild points are required." };
  return { ok: true, points };
}

export function computeSchildRegression(input: { points: SchildPoint[] }): {
  ok: true; slope: number; intercept: number; pA2: number; pKb: number; rSquared: number; verdict: string; tableData: TableData;
} | { ok: false; error: string } {
  const { points } = input;
  if (!Array.isArray(points) || points.length < 2) return { ok: false, error: "At least 2 Schild points are required." };
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (!p || !Number.isFinite(p.concM) || p.concM <= 0 || !Number.isFinite(p.doseRatio) || p.doseRatio <= 1) {
      return { ok: false, error: `Point ${i + 1}: concM > 0 and doseRatio > 1 required.` };
    }
    xs.push(Math.log10(p.concM));
    ys.push(Math.log10(p.doseRatio - 1));
  }
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0; let sxy = 0; let syy = 0;
  for (let i = 0; i < n; i++) { sxx += (xs[i] - mx) ** 2; sxy += (xs[i] - mx) * (ys[i] - my); syy += (ys[i] - my) ** 2; }
  if (sxx < 1e-12) return { ok: false, error: "Antagonist concentrations must vary." };
  const slope = sxy / sxx;
  if (Math.abs(slope) < 1e-12) return { ok: false, error: "Schild slope is zero; cannot compute pA2." };
  const intercept = my - slope * mx;
  const pA2 = intercept / slope;
  const pKb = my - mx; // unity-slope constrained pKB
  const rSquared = syy > 0 ? Math.min(1, (sxy * sxy) / (sxx * syy)) : 1;
  const verdict = slope >= 0.8 && slope <= 1.2 ? "Competitive" : "Non-ideal slope";

  return {
    ok: true,
    slope,
    intercept,
    pA2,
    pKb,
    rSquared,
    verdict,
    tableData: {
      columns: ["Parameter", "Value", "Note"],
      rows: [
        ["Schild Slope", slope.toFixed(3), verdict],
        ["pA₂ (x-intercept)", pA2.toFixed(3), "Free slope"],
        ["pK_B (slope = 1)", pKb.toFixed(3), "Constrained"],
        ["R²", rSquared.toFixed(4), `n = ${n} points`],
      ],
    },
  };
}

export function computeFunctionalKb(input: {
  ic50M: number;
  agonistConcM: number;
  ec50M: number;
  hillSlope?: number;
}): { ok: true; kbLeffDougallM: number; kbChengPrusoffM: number; pKb: number; tableData: TableData } | { ok: false; error: string } {
  const { ic50M, agonistConcM, ec50M, hillSlope = 1 } = input;
  if (![ic50M, agonistConcM, ec50M, hillSlope].every(Number.isFinite) || ic50M <= 0 || agonistConcM <= 0 || ec50M <= 0 || hillSlope <= 0) {
    return { ok: false, error: "IC50, [A], EC50, and Hill slope must be > 0." };
  }
  const ratio = agonistConcM / ec50M;
  const kbChengPrusoffM = ic50M / (1 + ratio);
  const denom = (2 + ratio ** hillSlope) ** (1 / hillSlope) - 1;
  const kbLeffDougallM = ic50M / denom;
  const pKb = -Math.log10(kbLeffDougallM);

  return {
    ok: true,
    kbLeffDougallM,
    kbChengPrusoffM,
    pKb,
    tableData: {
      columns: ["Method", "Kb (nM)", "pKb"],
      rows: [
        ["Leff–Dougall", (kbLeffDougallM * 1e9).toFixed(3), pKb.toFixed(2)],
        ["Cheng–Prusoff", (kbChengPrusoffM * 1e9).toFixed(3), (-Math.log10(kbChengPrusoffM)).toFixed(2)],
      ],
    },
  };
}

export function computeBlackLeffResponse(input: {
  emax: number;
  kaM: number;
  tau: number;
  agonistConcM: number;
  hillN?: number;
}): { ok: true; response: number; apparentEc50M: number; tableData: TableData } | { ok: false; error: string } {
  const { emax, kaM, tau, agonistConcM, hillN = 1 } = input;
  if (![emax, kaM, tau, agonistConcM, hillN].every(Number.isFinite) || emax <= 0 || kaM <= 0 || tau <= 0 || agonistConcM < 0 || hillN <= 0) {
    return { ok: false, error: "Emax, Ka, τ, n > 0 and [A] >= 0 required." };
  }
  const tnAn = (tau * agonistConcM) ** hillN;
  const response = (emax * tnAn) / ((kaM + agonistConcM) ** hillN + tnAn);
  // Sweep 185: half of the asymptote Em*tau^n/(1+tau^n) is reached at
  // Ka / ((2 + tau^n)^(1/n) - 1); the old Ka/(1+tau^n)^(1/n) coincides
  // only at n = 1 and understates EC50 for n != 1 (tau=3, n=2: 27% low).
  const apparentEc50M = kaM / ((2 + tau ** hillN) ** (1 / hillN) - 1);
  return {
    ok: true,
    response,
    apparentEc50M,
    tableData: {
      columns: ["Metric", "Value", "Note"],
      rows: [
        ["Predicted Response", response.toFixed(2), `τ = ${tau}, n = ${hillN}`],
        ["Apparent EC₅₀ (nM)", (apparentEc50M * 1e9).toFixed(3), "Black–Leff model"],
      ],
    },
  };
}
