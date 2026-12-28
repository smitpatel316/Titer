// Brier Score / IPA, Newton-Raphson Logistic Recalibration & Quantile-Binned ECE (Roadmap S2-166).
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export interface CalibPair { prob: number; outcome: 0 | 1 }

export function parseCalibrationPairsText(text: string): { ok: true; pairs: CalibPair[] } | { ok: false; error: string } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return { ok: false, error: "Enter >= 10 rows of (probability, outcome 0/1)." };
  const pairs: CalibPair[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\t;]+/).map((p) => p.trim());
    if (i === 0 && !/^-?\d/.test(parts[0] ?? "") && /[a-zA-Z]/.test(parts[0] ?? "") && !/^(nan|inf)/i.test(parts[0] ?? "")) continue;
    if (parts.length < 2) return { ok: false, error: `Row ${i + 1}: expected "prob, outcome".` };
    const prob = parseStrictFinite(parts[0]);
    const y = parseStrictFinite(parts[1]);
    if (prob === null || prob <= 0 || prob >= 1) return { ok: false, error: `Row ${i + 1}: prob must lie strictly in (0, 1).` };
    if (y !== 0 && y !== 1) return { ok: false, error: `Row ${i + 1}: outcome must be 0 or 1.` };
    pairs.push({ prob, outcome: y });
  }
  return { ok: true, pairs };
}

const logit = (p: number) => Math.log(p / (1 - p));
const sigmoid = (z: number) => (z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z)));

export type RecalibrationResult =
  | {
      ok: true;
      n: number;
      brier: number;
      brierNull: number;
      ipaPct: number;
      citlIntercept: number;
      calibIntercept: number;
      calibSlope: number;
      ece: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeCalibrationRecalibration(input: { pairs: CalibPair[]; bins?: number }): RecalibrationResult {
  const { pairs, bins = 5 } = input;
  if (!Array.isArray(pairs) || pairs.length < 10) return { ok: false, error: "At least 10 (prob, outcome) pairs are required." };
  if (!Number.isInteger(bins) || bins < 2 || bins > 20) return { ok: false, error: "bins must be an integer in [2, 20]." };
  let sumY = 0;
  let brierSum = 0;
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < pairs.length; i++) {
    const p = pairs[i];
    if (!p || !Number.isFinite(p.prob) || p.prob <= 0 || p.prob >= 1 || (p.outcome !== 0 && p.outcome !== 1)) {
      return { ok: false, error: `Pair ${i + 1}: prob in (0, 1) and outcome 0/1 required.` };
    }
    sumY += p.outcome;
    brierSum += (p.prob - p.outcome) ** 2;
    xs.push(logit(p.prob));
    ys.push(p.outcome);
  }
  const n = pairs.length;
  const pBar = sumY / n;
  if (pBar <= 0 || pBar >= 1) return { ok: false, error: "Both outcome 0 and outcome 1 must be present." };

  const brier = brierSum / n;
  const brierNull = pBar * (1 - pBar);
  const ipaPct = 100 * (1 - brier / brierNull);

  // CITL (calibration-in-the-large intercept with slope fixed at 1)
  let citl = 0;
  for (let it = 0; it < 25; it++) {
    let g = 0; let h = 0;
    for (let i = 0; i < n; i++) {
      const pr = sigmoid(citl + xs[i]);
      g += ys[i] - pr;
      h += pr * (1 - pr);
    }
    if (h < 1e-12) break;
    const step = g / h;
    citl += step;
    if (Math.abs(step) < 1e-9) break;
  }

  if (xs.every((v) => v === xs[0]))
    return { ok: false, error: "All predicted probabilities are identical; the calibration slope is not identifiable." };
  const maxX0 = Math.max(...xs.filter((_, i) => ys[i] === 0));
  const minX0 = Math.min(...xs.filter((_, i) => ys[i] === 0));
  const maxX1 = Math.max(...xs.filter((_, i) => ys[i] === 1));
  const minX1 = Math.min(...xs.filter((_, i) => ys[i] === 1));
  // <=, not <: touching ranges (maxX0 == minX1) are quasi-separation and
  // the slope still diverges (sweep-186; all-identical x refused above).
  if (maxX0 <= minX1 || maxX1 <= minX0)
    return { ok: false, error: "Predicted probabilities (quasi-)separate outcomes; the calibration slope diverges (separation)." };
  // Logistic recalibration slope & intercept: logit(Y) = a + b * logit(p)
  let a = 0; let b = 1; let slopeConverged = false;
  for (let it = 0; it < 30; it++) {
    let g0 = 0; let g1 = 0; let h00 = 0; let h01 = 0; let h11 = 0;
    for (let i = 0; i < n; i++) {
      const pr = sigmoid(a + b * xs[i]);
      const r = ys[i] - pr;
      const w = pr * (1 - pr);
      g0 += r; g1 += r * xs[i];
      h00 += w; h01 += w * xs[i]; h11 += w * xs[i] * xs[i];
    }
    const det = h00 * h11 - h01 * h01;
    if (Math.abs(det) < 1e-12) break;
    const da = (h11 * g0 - h01 * g1) / det;
    const db = (-h01 * g0 + h00 * g1) / det;
    a += Math.max(-2, Math.min(2, da));
    b += Math.max(-2, Math.min(2, db));
    if (Math.abs(da) + Math.abs(db) < 1e-8) { slopeConverged = true; break; }
  }

  if (!slopeConverged || !Number.isFinite(a) || !Number.isFinite(b))
    return { ok: false, error: "Calibration slope fit did not converge (possible separation); no finite slope to report." };
  // Quantile-binned Expected Calibration Error (ECE)
  const sorted = [...pairs].sort((u, v) => u.prob - v.prob);
  let ece = 0;
  const effBins = Math.min(bins, n);
  for (let bi = 0; bi < effBins; bi++) {
    const start = Math.floor((bi * n) / effBins);
    const end = Math.floor(((bi + 1) * n) / effBins);
    if (end <= start) continue;
    let mp = 0; let my = 0;
    for (let j = start; j < end; j++) { mp += sorted[j].prob; my += sorted[j].outcome; }
    const len = end - start;
    ece += (len / n) * Math.abs(my / len - mp / len);
  }

  return {
    ok: true,
    n,
    brier,
    brierNull,
    ipaPct,
    citlIntercept: citl,
    calibIntercept: a,
    calibSlope: b,
    ece,
    tableData: {
      columns: ["Metric", "Value", "Ideal"],
      rows: [
        ["Brier Score / Null", `${brier.toFixed(4)} / ${brierNull.toFixed(4)}`, "Lower is better"],
        ["Scaled Brier (IPA)", `${ipaPct.toFixed(1)}%`, "Higher (>0%)"],
        ["CITL Intercept", citl.toFixed(3), "0.000"],
        ["Calibration Slope / Int.", `${b.toFixed(3)} / ${a.toFixed(3)}`, "1.000 / 0.000"],
        ["Expected Calib. Error (ECE)", ece.toFixed(4), "0.000"],
      ],
    },
  };
}
