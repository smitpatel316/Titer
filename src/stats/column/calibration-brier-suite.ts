// Clinical Risk Model Calibration & Brier Score Suite (Roadmap S2-85).
import { centralChiSquareCdf, normalCdf } from "../distributions";
import type { TableData } from "../../store/types";

export interface CalibrationObs {
  y: 0 | 1;
  p: number;
}

export interface CalibrationSuccess {
  ok: true;
  n: number;
  events: number;
  prevalence: number;
  brierScore: number;
  brierNull: number;
  brierSkill: number;
  zSpiegel: number;
  pSpiegel: number;
  hlChiSq: number;
  hlDf: number;
  pHl: number;
  ece: number;
  citl: number;
  citlConverged: boolean;
  calSlope: number;
  calSlopeConverged: boolean;
  calibrated: boolean;
  tableData: TableData;
}

export interface CalibrationError {
  ok: false;
  error: string;
}

export type CalibrationResult = CalibrationSuccess | CalibrationError;

function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function sigmoid(z: number): number {
  if (z >= 35) return 1 - 1e-15;
  if (z <= -35) return 1e-15;
  return 1 / (1 + Math.exp(-z));
}

export function parseCalibrationRows(
  text: string,
): { ok: true; rows: CalibrationObs[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 10) {
    return { ok: false, error: "Enter at least 10 (y, p) observations." };
  }

  let start = 0;
  const first = lines[0].split(/[,\t;\s]+/);
  if (first.every((t) => parseStrictFinite(t) === null)) {
    if (first.length !== 2) {
      return { ok: false, error: "Header must have 2 columns (y, p)." };
    }
    start = 1;
  }

  const dataLines = lines.slice(start);
  if (dataLines.length < 10) {
    return { ok: false, error: "Enter at least 10 numeric (y, p) rows." };
  }

  const rows: CalibrationObs[] = [];
  for (let i = 0; i < dataLines.length; i++) {
    const tokens = dataLines[i].split(/[,\t;\s]+/);
    if (tokens.length !== 2) {
      return { ok: false, error: `Row ${i + 1} expected 2 columns (y, p), got ${tokens.length}.` };
    }
    const y = parseStrictFinite(tokens[0]);
    const p = parseStrictFinite(tokens[1]);
    if (y !== 0 && y !== 1) {
      return { ok: false, error: `Row ${i + 1} outcome y must be 0 or 1.` };
    }
    if (p === null || p < 0 || p > 1) {
      return { ok: false, error: `Row ${i + 1} probability p must be between 0 and 1.` };
    }
    rows.push({ y, p });
  }
  return { ok: true, rows };
}

export function analyzeCalibrationBrier(input: {
  rows: CalibrationObs[];
  nBins?: number;
  alpha?: number;
}): CalibrationResult {
  const { rows, nBins = 5, alpha = 0.05 } = input;
  if (!Array.isArray(rows) || rows.length < 10) {
    return { ok: false, error: "Calibration analysis requires at least 10 observations." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Alpha must be strictly between 0 and 1." };
  }
  const n = rows.length;
  const maxBins = Math.floor(n / 2);
  if (!Number.isInteger(nBins) || nBins < 3 || nBins > maxBins) {
    return { ok: false, error: `Bins must be an integer between 3 and ${maxBins}.` };
  }

  let events = 0;
  for (let i = 0; i < n; i++) {
    const r = rows[i];
    if (r.y !== 0 && r.y !== 1) {
      return { ok: false, error: `Row ${i + 1} outcome y must be 0 or 1.` };
    }
    if (!Number.isFinite(r.p) || r.p < 0 || r.p > 1) {
      return { ok: false, error: `Row ${i + 1} probability p must be in [0, 1].` };
    }
    events += r.y;
  }
  if (events === 0 || events === n) {
    return { ok: false, error: "Data must contain at least one event (y=1) and one non-event (y=0)." };
  }

  const prevalence = events / n;
  const brierNull = prevalence * (1 - prevalence);
  let brierSum = 0;
  let spNum = 0;
  let spVar = 0;
  for (const r of rows) {
    brierSum += (r.y - r.p) ** 2;
    const oneMinus2p = 1 - 2 * r.p;
    spNum += (r.y - r.p) * oneMinus2p;
    spVar += oneMinus2p * oneMinus2p * r.p * (1 - r.p);
  }
  const brierScore = brierSum / n;
  const brierSkill = brierNull > 0 ? 1 - brierScore / brierNull : 0;
  // spVar = 0 only when every p is 0 or 1; then spNum counts the
  // misclassified rows, so spNum > 0 is maximal miscalibration
  // (z = +Infinity, p = 0), not z = 0 / p = 1.
  const zSpiegel =
    spVar > 0 ? spNum / Math.sqrt(spVar) : spNum === 0 ? 0 : Math.sign(spNum) * Infinity;
  const pSpiegel =
    spVar > 0
      ? Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(zSpiegel)))))
      : spNum === 0
        ? 1
        : 0;

  // Hosmer-Lemeshow & ECE on quantile bins sorted by p. Tied p values are
  // never split across bins: splitting ties makes HL/ECE depend on the
  // input row order for identical predictions (discrete risk scores).
  const sorted = [...rows].sort((a, b) => a.p - b.p);
  let hlChiSq = 0;
  let ece = 0;
  let actualBins = 0;
  let binStart = 0;
  for (let b = 0; b < nBins && binStart < n; b++) {
    const start = binStart;
    let end = Math.max(start + 1, Math.floor(((b + 1) * n) / nBins));
    while (end < n && sorted[end].p === sorted[end - 1].p) end++;
    binStart = end;
    actualBins++;
    const m = end - start;
    if (m <= 0) continue;
    let obs1 = 0;
    let exp1 = 0;
    for (let i = start; i < end; i++) {
      obs1 += sorted[i].y;
      exp1 += sorted[i].p;
    }
    const pBar = exp1 / m;
    const obsBar = obs1 / m;
    ece += (m / n) * Math.abs(obsBar - pBar);
    const denom = exp1 * (1 - pBar);
    if (denom > 0) {
      hlChiSq += (obs1 - exp1) ** 2 / denom;
    } else if (obs1 !== exp1) {
      // Bin predicted with certainty (all p = 0 or all p = 1) yet the
      // outcomes disagree: expected variance is 0, so the HL
      // contribution is infinite, not silently skipped.
      hlChiSq = Infinity;
    }
  }
  // With < 3 distinct risk groups (tied predictions collapse the bins)
  // Hosmer-Lemeshow has no degrees of freedom; do not fabricate df = 1.
  const hlDf = Math.max(0, actualBins - 2);
  const pHl =
    hlDf > 0 ? Math.min(1, Math.max(0, 1 - centralChiSquareCdf(hlChiSq, hlDf))) : 1;

  // Calibration-in-the-large (CITL): 1D Newton-Raphson with offset lp = logit(p)
  // Logit for CITL/slope only; p = 0/1 are valid predictions for the
  // Brier/HL/ECE calculations above and are clamped just for the logit.
  const lps = rows.map((r) => {
    const pc = Math.min(1 - 1e-15, Math.max(1e-15, r.p));
    return Math.log(pc / (1 - pc));
  });
  let citl = 0;
  let citlConverged = false;
  for (let iter = 0; iter < 30; iter++) {
    let g = 0;
    let h = 0;
    for (let i = 0; i < n; i++) {
      const pi = sigmoid(citl + lps[i]);
      g += rows[i].y - pi;
      h += pi * (1 - pi);
    }
    if (h < 1e-12) {
      citlConverged = Math.abs(g) < 1e-9;
      break;
    }
    const step = g / h;
    citl += Math.max(-5, Math.min(5, step));
    if (Math.abs(step) < 1e-9) {
      citlConverged = true;
      break;
    }
  }

  // Calibration slope: 2D Newton-Raphson for y ~ b0 + b1 * lp
  let b0 = 0;
  let b1 = 1;
  let calSlopeConverged = false;
  for (let iter = 0; iter < 35; iter++) {
    let g0 = 0;
    let g1 = 0;
    let h00 = 0;
    let h01 = 0;
    let h11 = 0;
    for (let i = 0; i < n; i++) {
      const lp = lps[i];
      const pi = sigmoid(b0 + b1 * lp);
      const w = pi * (1 - pi);
      const diff = rows[i].y - pi;
      g0 += diff;
      g1 += diff * lp;
      h00 += w;
      h01 += w * lp;
      h11 += w * lp * lp;
    }
    // Small ridge damping when near separation
    h00 += 1e-6;
    h11 += 1e-6;
    const det = h00 * h11 - h01 * h01;
    if (Math.abs(det) < 1e-12) break;
    const d0 = (h11 * g0 - h01 * g1) / det;
    const d1 = (h00 * g1 - h01 * g0) / det;
    const scale = Math.min(1, 3 / Math.max(1e-9, Math.abs(d0), Math.abs(d1)));
    b0 += scale * d0;
    b1 += scale * d1;
    if (Math.abs(d0) < 1e-8 && Math.abs(d1) < 1e-8) {
      calSlopeConverged = true;
      break;
    }
  }
  const calSlope = b1;
  // Under separation the slope Newton iteration is capped/ridged and
  // the value is an iteration artefact; do not claim calibration then.
  const calibrated =
    citlConverged && calSlopeConverged && hlDf > 0 && Number.isFinite(hlChiSq) && pSpiegel >= alpha && pHl >= alpha;

  const fmtP = (p: number) => (p < 1e-4 && p > 0 ? p.toExponential(2) : p.toFixed(4));
  const tableData: TableData = {
    columns: ["Metric", "Value", "Notes"],
    rows: [
      ["Brier Score", brierScore.toFixed(4), `Null = ${brierNull.toFixed(4)}`],
      ["Brier Skill Score", brierSkill.toFixed(4), "1 − Brier / Null (>0 beats baseline)"],
      ["Spiegelhalter's z", Number.isFinite(zSpiegel) ? zSpiegel.toFixed(3) : "+Inf", `p = ${fmtP(pSpiegel)}`],
      ["Hosmer–Lemeshow χ²", Number.isFinite(hlChiSq) ? hlChiSq.toFixed(3) : "Inf", hlDf > 0 ? `df = ${hlDf} (bins-2), p = ${fmtP(pHl)}${n / actualBins < 5 ? "; WARNING: average bin size < 5, chi-square approximation is rough" : ""}` : "df = 0 (too few distinct risk groups); HL not applicable"],
      ["ECE", ece.toFixed(4), `${actualBins} quantile bins (ties kept together)`],
      ["CITL (Intercept)", citl.toFixed(4), citlConverged ? "Ideal = 0.00" : "Ideal = 0.00; WARNING: CITL fit did not converge (possible separation), value is iteration-dependent"],
      ["Calibration Slope", calSlope.toFixed(4), calSlopeConverged ? "Ideal = 1.00" : "Ideal = 1.00; WARNING: slope fit did not converge (possible separation), value is iteration-dependent"],
      ["Status", calibrated ? "Well-calibrated" : "Miscalibrated", `α = ${alpha}`],
    ],
  };

  return {
    ok: true,
    n,
    events,
    prevalence,
    brierScore,
    brierNull,
    brierSkill,
    zSpiegel,
    pSpiegel,
    hlChiSq,
    hlDf,
    pHl,
    ece,
    citl,
    citlConverged,
    calSlope,
    calSlopeConverged,
    calibrated,
    tableData,
  };
}
