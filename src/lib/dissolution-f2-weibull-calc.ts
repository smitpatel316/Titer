// Dissolution Similarity (FDA f1/f2), Korsmeyer-Peppas / Higuchi & BCS Dose Number (Roadmap D4-127).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function parseDissolutionPairsText(raw: string): Result<{ refPct: number[]; testPct: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 3) return { ok: false, error: "Provide at least 3 paired (ref%, test%) rows." };
  const splitRow = (l: string) => { const t = l.split(/[,\t;]/).map((s) => s.trim()); while (t.length && t[t.length - 1] === "") t.pop(); return t; };
  const first = splitRow(lines[0]);
  // Header only when BOTH cells are labels; a mixed first row is data
  // with a typo and must error, not be silently swallowed.
  const hasHeader = first.length === 2 && first.every((tok) => tok !== "" && !Number.isFinite(Number(tok)));
  const dataLines = hasHeader ? lines.slice(1) : lines;
  const refPct: number[] = [];
  const testPct: number[] = [];
  for (let i = 0; i < dataLines.length; i++) {
    const toks = splitRow(dataLines[i]);
    if (toks.length !== 2) return { ok: false, error: `Row ${i + 1} must have 2 values (ref%, test%).` };
    const r = Number(toks[0]);
    const t = Number(toks[1]);
    if (!Number.isFinite(r) || !Number.isFinite(t) || r < 0 || r > 120 || t < 0 || t > 120) {
      return { ok: false, error: `Row ${i + 1} values must be finite in [0, 120].` };
    }
    refPct.push(r);
    testPct.push(t);
  }
  if (refPct.length < 3) return { ok: false, error: "Provide at least 3 valid dissolution timepoints." };
  return { ok: true, refPct, testPct };
}

export interface F1F2SimilarityResult {
  f1Difference: number;
  f2Similarity: number;
  similar: boolean;
  pointsOver85PctWarning: boolean;
  tableData: TableData;
}

export function computeFdaF1F2Similarity(input: {
  refPct: number[];
  testPct: number[];
}): Result<F1F2SimilarityResult> {
  const { refPct, testPct } = input ?? {};
  if (!Array.isArray(refPct) || !Array.isArray(testPct) || refPct.length < 3 || refPct.length !== testPct.length) {
    return { ok: false, error: "Provide equal-length refPct and testPct arrays (>= 3 points)." };
  }
  if (refPct.some((v) => !Number.isFinite(v) || v < 0 || v > 120) || testPct.some((v) => !Number.isFinite(v) || v < 0 || v > 120)) {
    return { ok: false, error: "Dissolution percentages must be in [0, 120]." };
  }
  const n = refPct.length;
  const sumRef = refPct.reduce((a, b) => a + b, 0);
  if (sumRef <= 0) return { ok: false, error: "Reference dissolution sum must be > 0." };
  const sumAbsDiff = refPct.reduce((s, r, i) => s + Math.abs(r - testPct[i]), 0);
  const sumSqDiff = refPct.reduce((s, r, i) => s + (r - testPct[i]) ** 2, 0);
  const f1Difference = (sumAbsDiff / sumRef) * 100;
  const f2Similarity = 50 * Math.log10(Math.pow(1 + sumSqDiff / n, -0.5) * 100);
  const similar = f2Similarity >= 50 && f1Difference <= 15;
  const pointsOver85PctWarning = refPct.filter((v) => v >= 85).length > 1 || testPct.filter((v) => v >= 85).length > 1;

  const tableData: TableData = {
    columns: ["Metric", "Value", "FDA/EMA Criterion"],
    rows: [
      ["f1 Difference factor", f1Difference.toFixed(2), f1Difference <= 15 ? "PASS (<= 15)" : "FAIL (> 15)"],
      ["f2 Similarity factor", f2Similarity.toFixed(2), f2Similarity >= 50 ? "SIMILAR (>= 50)" : "DISSIMILAR (< 50)"],
      [">85% QC check", pointsOver85PctWarning ? "WARN (>1 pt >= 85%)" : "OK", "Max 1 pt above 85%"],
    ],
  };

  return { ok: true, f1Difference, f2Similarity, similar, pointsOver85PctWarning, tableData };
}

export interface PeppasKineticsResult {
  exponentN: number;
  rateK: number;
  mechanism: string;
  higuchiKh: number;
  r2Peppas: number;
  tableData: TableData;
}

export function computePeppasReleaseKinetics(input: {
  times: number[];
  pctReleased: number[];
}): Result<PeppasKineticsResult> {
  const { times, pctReleased } = input ?? {};
  if (!Array.isArray(times) || !Array.isArray(pctReleased) || times.length < 3 || times.length !== pctReleased.length) {
    return { ok: false, error: "Provide >= 3 matching (time > 0, pctReleased) points." };
  }
  if (times.some((t) => !Number.isFinite(t) || t <= 0) || pctReleased.some((q) => !Number.isFinite(q) || q <= 0 || q > 100)) {
    return { ok: false, error: "Times must be > 0 and % released in (0, 100]." };
  }
  // Korsmeyer-Peppas is only valid for the first <=60% released;
  // fitting plateau points biases n. Fit that subset only.
  const fitIdx = pctReleased.map((q, i) => (q <= 60 ? i : -1)).filter((i) => i >= 0);
  if (fitIdx.length < 3) return { ok: false, error: "Provide >= 3 points at <= 60% released for the Peppas fit." };
  const fitTimes = fitIdx.map((i) => times[i]);
  const fitPct = fitIdx.map((i) => pctReleased[i]);
  const n = fitTimes.length;
  const lx = fitTimes.map((t) => Math.log(t));
  const ly = fitPct.map((q) => Math.log(q));
  const mx = lx.reduce((a, b) => a + b, 0) / n;
  const my = ly.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  let ssTot = 0;
  for (let i = 0; i < n; i++) {
    num += (lx[i] - mx) * (ly[i] - my);
    den += (lx[i] - mx) ** 2;
    ssTot += (ly[i] - my) ** 2;
  }
  if (den <= 0) return { ok: false, error: "Times must not be identical." };
  const exponentN = num / den;
  // A decreasing profile fits n <= 0, which is not Fickian release
  // (the nanoparticle Peppas sibling already refuses n <= 0).
  if (!(exponentN > 0)) return { ok: false, error: "Fitted Peppas exponent n must be positive; check the profile increases with time." };
  const intercept = my - exponentN * mx;
  const rateK = Math.exp(intercept);
  const ssRes = lx.reduce((s, x, i) => s + (ly[i] - (intercept + exponentN * x)) ** 2, 0);
  const r2Peppas = ssTot > 0 ? 1 - ssRes / ssTot : 1;
  const mechanism = exponentN <= 0.45 ? "Fickian diffusion" : exponentN < 0.89 ? "Anomalous (non-Fickian)" : "Case-II transport";

  const st = fitTimes.map((t) => Math.sqrt(t));
  const higuchiKh = st.reduce((s, x, i) => s + x * fitPct[i], 0) / st.reduce((s, x) => s + x * x, 0);

  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Korsmeyer-Peppas exponent n", exponentN.toFixed(3)],
      ["Rate constant k (%/t^n)", rateK.toFixed(3)],
      ["Points fitted (<=60% released)", `${n} of ${times.length}`],
      ["Mechanism thresholds", "Cylinder geometry (n=0.45 / 0.89)"],
      ["Release mechanism", mechanism],
      ["Peppas R²", r2Peppas.toFixed(4)],
      ["Higuchi k_H (%/√t)", higuchiKh.toFixed(3)],
    ],
  };

  return { ok: true, exponentN, rateK, mechanism, higuchiKh, r2Peppas, tableData };
}

export interface BcsDoseNumberResult {
  doseNumber: number;
  highSolubility: boolean;
  highPermeability: boolean;
  bcsClass: "Class I" | "Class II" | "Class III" | "Class IV";
  tableData: TableData;
}

export function computeBcsDoseNumber(input: {
  doseMg: number;
  solubilityMgMl: number;
  peff1e4CmS: number;
}): Result<BcsDoseNumberResult> {
  const { doseMg, solubilityMgMl, peff1e4CmS } = input ?? {};
  if ([doseMg, solubilityMgMl, peff1e4CmS].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Dose, solubility, and permeability must be positive finite numbers." };
  }
  const doseNumber = (doseMg / 250) / solubilityMgMl;
  const highSolubility = doseNumber <= 1;
  const highPermeability = peff1e4CmS >= 2.0;
  const bcsClass = highSolubility && highPermeability
    ? "Class I"
    : !highSolubility && highPermeability
      ? "Class II"
      : highSolubility && !highPermeability
        ? "Class III"
        : "Class IV";
  const tableData: TableData = {
    columns: ["BCS Metric", "Value"],
    rows: [
      ["Dose number (D_o)", doseNumber.toFixed(3)],
      ["Solubility", highSolubility ? "High (D_o <= 1)" : "Low (D_o > 1)"],
      ["Permeability", highPermeability ? "High (>= 2.0)" : "Low (< 2.0)"],
      ["BCS Classification", bcsClass],
    ],
  };
  return { ok: true, doseNumber, highSolubility, highPermeability, bcsClass, tableData };
}
