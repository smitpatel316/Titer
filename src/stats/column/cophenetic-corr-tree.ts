// Cophenetic Correlation Coefficient (c) for Dendrogram Fidelity (Roadmap S2-516).
// Reference: Sokal & Rohlf (1962), Taxon 11(2):33-40.
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

export interface CopheneticCorrInput {
  originalDistances: number[];
  copheneticDistances: number[];
}

export interface CopheneticCorrResult {
  pairCount: number;
  copheneticR: number;
  rSquared: number;
  rmse: number;
  meanAbsDiff: number;
  band: string;
  tableData: TableData;
}

export type CopheneticCorrOutput =
  | ({ ok: true } & CopheneticCorrResult)
  | { ok: false; error: string };

export function parseCopheneticPairsText(text: string): { ok: true; originalDistances: number[]; copheneticDistances: number[] } | { ok: false; error: string } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 3 || lines.length > 2000) return { ok: false, error: "Provide 3-2000 distance pairs (one 'original, cophenetic' pair per line)." };
  const originalDistances: number[] = [];
  const copheneticDistances: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\s,;\t]+/).filter(Boolean);
    if (parts.length !== 2) return { ok: false, error: `Line ${i + 1} must have exactly 2 finite non-negative distances.` };
    const a = /^[+-]?0[xXbBoO]/.test(parts[0]) ? NaN : Number(parts[0]);
    const b = /^[+-]?0[xXbBoO]/.test(parts[1]) ? NaN : Number(parts[1]);
    if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b < 0) {
      return { ok: false, error: `Line ${i + 1} has invalid distance values.` };
    }
    originalDistances.push(a);
    copheneticDistances.push(b);
  }
  return { ok: true, originalDistances, copheneticDistances };
}

export function computeCopheneticCorr(input: CopheneticCorrInput): CopheneticCorrOutput {
  const { originalDistances, copheneticDistances } = input;
  if (!Array.isArray(originalDistances) || !Array.isArray(copheneticDistances) || originalDistances.length !== copheneticDistances.length || originalDistances.length < 3 || originalDistances.length > 2000) {
    return { ok: false, error: "originalDistances and copheneticDistances must be equal-length arrays with 3-2000 pairs." };
  }
  const m = originalDistances.length;
  let maxD = 0;
  for (let i = 0; i < m; i++) {
    const a = originalDistances[i];
    const b = copheneticDistances[i];
    if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b < 0) {
      return { ok: false, error: "All distances must be finite and >= 0." };
    }
    if (a > maxD) maxD = a;
    if (b > maxD) maxD = b;
  }
  if (maxD === 0) return { ok: false, error: "All distances are zero; cophenetic correlation is undefined." };

  let meanX = 0;
  let meanY = 0;
  for (let i = 0; i < m; i++) {
    meanX += originalDistances[i] / maxD;
    meanY += copheneticDistances[i] / maxD;
  }
  meanX /= m;
  meanY /= m;

  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  let sseS = 0;
  let saeS = 0;
  for (let i = 0; i < m; i++) {
    const xs = originalDistances[i] / maxD;
    const ys = copheneticDistances[i] / maxD;
    const dx = xs - meanX;
    const dy = ys - meanY;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
    const diff = xs - ys;
    sseS += diff * diff;
    saeS += Math.abs(diff);
  }
  if (sxx <= 0 || syy <= 0) {
    return { ok: false, error: "At least one distance vector is constant; cophenetic correlation is undefined." };
  }

  const copheneticR = Math.max(-1, Math.min(1, sxy / Math.sqrt(sxx * syy)));
  const rSquared = copheneticR * copheneticR;
  const rmse = Math.sqrt(sseS / m) * maxD;
  const meanAbsDiff = (saeS / m) * maxD;

  const band = copheneticR >= 0.85
    ? "High dendrogram fidelity (c >= 0.85; Rohlf benchmark)"
    : copheneticR >= 0.70
      ? "Acceptable tree representation (0.70 <= c < 0.85)"
      : "Substantial ultrametric distortion (c < 0.70)";

  return finiteOk({
    ok: true,
    pairCount: m,
    copheneticR,
    rSquared,
    rmse,
    meanAbsDiff,
    band,
    tableData: {
      columns: ["Cophenetic Tree Fidelity Metric", "Value", "Notes"],
      rows: [
        ["Pairwise distances compared (m)", String(m), "Upper-triangle pairs C(n, 2)"],
        ["Cophenetic correlation (c)", copheneticR.toFixed(6), band],
        ["Explained distance variance (c^2)", rSquared.toFixed(6), "Proportion of pairwise distance variance preserved"],
        ["Ultrametric RMSE / MAE", `${rmse.toPrecision(5)} / ${meanAbsDiff.toPrecision(5)}`, "Scale-matched original vs dendrogram distance error"],
      ],
    },
  });
}
