// Weighted Cohen's Kappa, PABAK & Gwet's AC1/AC2 (Roadmap S2-60).
import { normalCdf, normalQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export type KappaWeighting = "unweighted" | "linear" | "quadratic";

export interface WeightedKappaInput {
  matrix: number[][];
  weighting?: KappaWeighting;
  alpha?: number;
  labels?: string[];
}

export interface WeightedKappaSuccess {
  ok: true;
  n: number;
  k: number;
  weighting: KappaWeighting;
  observedAgreement: number;
  expectedAgreement: number;
  kappa: number;
  se: number;
  seNull: number;
  z: number;
  pValue: number;
  ciLow: number;
  ciHigh: number;
  gwetExpectedAgreement: number;
  gwetAc: number;
  pabak: number;
  grade: string;
  labels: string[];
  tableData: TableData;
}

export interface WeightedKappaError {
  ok: false;
  error: string;
}

export type WeightedKappaResult = WeightedKappaSuccess | WeightedKappaError;

function landisKochGrade(k: number): string {
  if (k < 0) return "Poor";
  if (k < 0.2) return "Slight";
  if (k < 0.4) return "Fair";
  if (k < 0.6) return "Moderate";
  if (k < 0.8) return "Substantial";
  return "Almost Perfect";
}

function buildWeightMatrix(k: number, weighting: KappaWeighting): number[][] {
  const w: number[][] = [];
  const span = k - 1;
  for (let i = 0; i < k; i++) {
    const row: number[] = [];
    for (let j = 0; j < k; j++) {
      if (weighting === "unweighted") {
        row.push(i === j ? 1 : 0);
      } else if (weighting === "linear") {
        row.push(1 - Math.abs(i - j) / span);
      } else {
        const ratio = (i - j) / span;
        row.push(1 - ratio * ratio);
      }
    }
    w.push(row);
  }
  return w;
}

export function parseConfusionMatrix(
  text: string,
): { ok: true; matrix: number[][] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length < 2) {
    return { ok: false, error: "Enter at least 2 rows for a square confusion matrix." };
  }
  const matrix: number[][] = [];
  const k = lines.length;
  for (let r = 0; r < k; r++) {
    const tokens = lines[r].split(/[,\t;\s]+/);
    if (tokens.some((t) => t.trim() === "")) {
      return { ok: false, error: `Row ${r + 1} contains an empty value.` };
    }
    if (tokens.length !== k) {
      return {
        ok: false,
        error: `Matrix must be square: expected ${k} columns in row ${r + 1}, got ${tokens.length}.`,
      };
    }
    const vals: number[] = [];
    for (let c = 0; c < k; c++) {
      const n = Number(tokens[c]);
      if (!Number.isFinite(n) || n < 0) {
        return {
          ok: false,
          error: `Row ${r + 1}, column ${c + 1} must be a finite number >= 0.`,
        };
      }
      vals.push(n);
    }
    matrix.push(vals);
  }
  return { ok: true, matrix };
}

export function computeWeightedKappa(input: WeightedKappaInput): WeightedKappaResult {
  const { matrix, weighting = "quadratic", alpha = 0.05 } = input;
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Alpha must be strictly between 0 and 1." };
  }
  if (!Array.isArray(matrix) || matrix.length < 2) {
    return { ok: false, error: "Confusion matrix must have at least 2 categories (k >= 2)." };
  }
  const k = matrix.length;
  let total = 0;
  for (let i = 0; i < k; i++) {
    if (!Array.isArray(matrix[i]) || matrix[i].length !== k) {
      return { ok: false, error: `Confusion matrix must be square (${k}×${k}).` };
    }
    for (let j = 0; j < k; j++) {
      const val = matrix[i][j];
      if (!Number.isFinite(val) || val < 0) {
        return { ok: false, error: "All matrix counts must be finite numbers >= 0." };
      }
      total += val;
    }
  }
  if (total < 2) {
    return { ok: false, error: "Total count N must be at least 2." };
  }

  const labels =
    input.labels && input.labels.length === k
      ? input.labels
      : Array.from({ length: k }, (_, i) => `Cat ${i + 1}`);
  const w = buildWeightMatrix(k, weighting);

  const p: number[][] = matrix.map((row) => row.map((v) => v / total));
  const pRow = new Array<number>(k).fill(0);
  const pCol = new Array<number>(k).fill(0);
  for (let i = 0; i < k; i++) {
    for (let j = 0; j < k; j++) {
      pRow[i] += p[i][j];
      pCol[j] += p[i][j];
    }
  }

  let pO = 0;
  let pE = 0;
  let tW = 0;
  for (let i = 0; i < k; i++) {
    for (let j = 0; j < k; j++) {
      pO += w[i][j] * p[i][j];
      pE += w[i][j] * pRow[i] * pCol[j];
      tW += w[i][j];
    }
  }

  const denom = 1 - pE;
  if (denom <= 1e-15) {
    // Both raters used a single category: kappa is undefined (0/0), not 1.
    return { ok: false, error: "Kappa is undefined when both raters use a single category (expected agreement = 1)." };
  }
  const kappa = (pO - pE) / denom;

  // Fleiss-Cohen-Everitt (1969) asymptotic variance & null variance
  const wBarIDot = new Array<number>(k).fill(0);
  const wBarDotJ = new Array<number>(k).fill(0);
  for (let i = 0; i < k; i++) {
    for (let j = 0; j < k; j++) {
      wBarIDot[i] += w[i][j] * pCol[j];
      wBarDotJ[j] += w[i][j] * pRow[i];
    }
  }

  let varKappa = 0;
  let varNull = 0;
  if (denom > 1e-15 && pO < 1 - 1e-15) {
    let sumK = 0;
    for (let i = 0; i < k; i++) {
      for (let j = 0; j < k; j++) {
        const termK = w[i][j] - (wBarIDot[i] + wBarDotJ[j]) * (1 - kappa);
        sumK += p[i][j] * termK * termK;
      }
    }
    const offsetK = kappa - pE * (1 - kappa);
    varKappa = Math.max(0, (sumK - offsetK * offsetK) / (total * denom * denom));
  }
  if (denom > 1e-15) {
    let sum0 = 0;
    for (let i = 0; i < k; i++) {
      for (let j = 0; j < k; j++) {
        const term0 = w[i][j] - (wBarIDot[i] + wBarDotJ[j]);
        sum0 += pRow[i] * pCol[j] * term0 * term0;
      }
    }
    varNull = Math.max(0, (sum0 - pE * pE) / (total * denom * denom));
  }

  const se = Math.sqrt(varKappa);
  const seNull = Math.sqrt(varNull);
  const z = seNull > 0 ? kappa / seNull : 0;
  const pValue =
    seNull > 0 ? Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(z))))) : 1;
  const zCrit = normalQuantile(1 - alpha / 2);
  const ciLow = Math.max(-1, kappa - zCrit * se);
  const ciHigh = Math.min(1, kappa + zCrit * se);

  // Gwet's AC1 (unweighted) / AC2 (weighted)
  let sumPi = 0;
  for (let m = 0; m < k; m++) {
    const piM = (pRow[m] + pCol[m]) / 2;
    sumPi += piM * (1 - piM);
  }
  const gwetExpectedAgreement = (tW / (k * (k - 1))) * sumPi;
  const gwetDenom = 1 - gwetExpectedAgreement;
  const gwetAc = gwetDenom > 1e-15 ? (pO - gwetExpectedAgreement) / gwetDenom : 1;

  // Brennan-Prediger / PABAK
  const pEBp = tW / (k * k);
  const bpDenom = 1 - pEBp;
  const pabak = bpDenom > 1e-15 ? (pO - pEBp) / bpDenom : 1;

  const grade = landisKochGrade(kappa);
  const ciPct = Math.round((1 - alpha) * 100);
  const weightingLabel =
    weighting === "unweighted"
      ? "Unweighted (AC1)"
      : weighting === "linear"
        ? "Linear (AC2)"
        : "Quadratic (AC2)";

  const tableData: TableData = {
    columns: ["Metric", "Value", "Notes"],
    rows: [
      ["Weighting", weighting, `${k}×${k} matrix, N = ${total}`],
      ["Observed Agreement (p_o)", pO.toFixed(4), "Weighted observed proportion"],
      ["Expected Agreement (p_e)", pE.toFixed(4), "Marginal chance expectation"],
      ["Cohen's Kappa (κ)", kappa.toFixed(4), `Landis & Koch: ${grade}`],
      ["Asymptotic SE (κ)", se.toFixed(4), "Fleiss-Cohen-Everitt (1969)"],
      [`${ciPct}% CI`, `[${ciLow.toFixed(4)}, ${ciHigh.toFixed(4)}]`, `z = ${z.toFixed(3)}, p = ${pValue < 1e-4 ? pValue.toExponential(2) : pValue.toFixed(4)}`],
      ["Null SE (κ = 0)", seNull.toFixed(4), "For two-sided hypothesis test"],
      ["Gwet's AC", gwetAc.toFixed(4), `${weightingLabel}, p_e(Gwet) = ${gwetExpectedAgreement.toFixed(4)}`],
      ["PABAK / Brennan-Prediger", pabak.toFixed(4), "Prevalence- & bias-adjusted"],
    ],
  };

  return {
    ok: true,
    n: total,
    k,
    weighting,
    observedAgreement: pO,
    expectedAgreement: pE,
    kappa,
    se,
    seNull,
    z,
    pValue,
    ciLow,
    ciHigh,
    gwetExpectedAgreement,
    gwetAc,
    pabak,
    grade,
    labels,
    tableData,
  };
}
