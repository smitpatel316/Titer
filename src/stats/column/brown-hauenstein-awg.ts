// Brown & Hauenstein (2005) scale-invariant interrater agreement a_WG (Roadmap S2-486).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseBrownHauensteinRatingsText(raw: string): Result<{ ratings: number[] }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length < 2) return { ok: false, error: "Enter at least 2 rater scores (e.g. 4 4 5 4 3 4)." };
  if (tokens.length > 5000) return { ok: false, error: "At most 5000 rater scores supported." };
  const ratings: number[] = [];
  for (const tok of tokens) {
    const v = strictNum(tok);
    if (!Number.isFinite(v)) return { ok: false, error: "Every rater score must be a finite number." };
    ratings.push(v);
  }
  return { ok: true, ratings };
}

export interface BrownHauensteinAwgInput {
  ratings: number[];
  scaleMin: number;
  scaleMax: number;
}

export interface BrownHauensteinAwgResult {
  raterCount: number;
  scaleMin: number;
  scaleMax: number;
  meanRating: number;
  observedVariance: number;
  maxPossibleVariance: number;
  awg: number;
  feasibleMeanMin: number;
  feasibleMeanMax: number;
  inFeasibleMeanRange: boolean;
  interpretation: string;
  tableData: TableData;
}

export function computeBrownHauensteinAwg(input: BrownHauensteinAwgInput): Result<BrownHauensteinAwgResult> {
  const { ratings, scaleMin, scaleMax } = input;
  if (!Array.isArray(ratings) || ratings.length < 2 || ratings.length > 5000) {
    return { ok: false, error: "ratings must contain 2 to 5000 finite numbers." };
  }
  if (!Number.isFinite(scaleMin) || !Number.isFinite(scaleMax) || scaleMax <= scaleMin) {
    return { ok: false, error: "scaleMin and scaleMax must be finite with scaleMax > scaleMin." };
  }
  const span = scaleMax - scaleMin;
  if (!Number.isFinite(span) || span <= 0) return { ok: false, error: "Scale span overflows finite range." };

  const k = ratings.length;
  let meanU = 0;
  let m2U = 0;
  for (let i = 0; i < k; i++) {
    const x = ratings[i];
    if (!Number.isFinite(x) || x < scaleMin || x > scaleMax) {
      return { ok: false, error: `Rating ${x} lies outside [scaleMin, scaleMax] = [${scaleMin}, ${scaleMax}].` };
    }
    const u = (x - scaleMin) / span;
    const d1 = u - meanU;
    meanU += d1 / (i + 1);
    const d2 = u - meanU;
    m2U += d1 * d2;
  }

  const varU = m2U / (k - 1);
  const maxVarU = meanU * (1 - meanU) * (k / (k - 1));
  if (maxVarU <= 0) {
    return { ok: false, error: "a_WG is undefined when all ratings sit at a scale endpoint (mean equals scaleMin or scaleMax)." };
  }

  const awg = 1 - (2 * varU) / maxVarU;
  const meanRating = scaleMin + meanU * span;
  const observedVariance = varU * span * span;
  const maxPossibleVariance = maxVarU * span * span;
  const feasibleMeanMin = scaleMin + span / k;
  const feasibleMeanMax = scaleMax - span / k;
  const inFeasibleMeanRange = meanU >= 1 / k - 1e-12 && meanU <= 1 - 1 / k + 1e-12;

  const interpretation = awg >= 0.80
    ? "Strong agreement (>=0.80)"
    : awg >= 0.70
      ? "Acceptable agreement (0.70-0.79)"
      : awg >= 0.60
        ? "Moderate agreement (0.60-0.69)"
        : "Weak / unacceptable agreement (<0.60)";

  return finiteOk({
    ok: true,
    raterCount: k,
    scaleMin,
    scaleMax,
    meanRating,
    observedVariance,
    maxPossibleVariance,
    awg,
    feasibleMeanMin,
    feasibleMeanMax,
    inFeasibleMeanRange,
    interpretation,
    tableData: {
      columns: ["Brown-Hauenstein a_WG Metric", "Value", "Notes"],
      rows: [
        ["Raters (k)", String(k), "Number of raters"],
        ["Scale bounds [L, H]", `[${scaleMin.toFixed(3)}, ${scaleMax.toFixed(3)}]`, "Observed ratings must fall within bounds"],
        ["Mean rating", meanRating.toFixed(4), inFeasibleMeanRange ? "Inside feasible mean band" : "Outside feasible mean band (caution)"],
        ["Observed variance (s_x^2)", observedVariance.toFixed(4), "Sample variance (k - 1)"],
        ["Max possible variance (s_max^2)", maxPossibleVariance.toFixed(4), "(mean - L)(H - mean) * k / (k - 1)"],
        ["a_WG", awg.toFixed(4), interpretation],
        ["Feasible mean band", `[${feasibleMeanMin.toFixed(3)}, ${feasibleMeanMax.toFixed(3)}]`, "Brown & Hauenstein (2005) interpretability range"],
      ],
    },
  });
}
