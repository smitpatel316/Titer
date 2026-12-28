// Cell Viability IC50 with Replicate Weighting (Roadmap D4-69).
// Four-parameter log-logistic viability curve
//   v(dose) = bottom + (top - bottom) / (1 + (dose/IC50)^hill)
// fitted by weighted least squares (Nelder-Mead, bounded). Replicate
// weighting: each dose group's weight is n_group / var_group (capped
// relative to the median weight so one tight group cannot dominate);
// singleton doses get the median group weight. Unweighted fit is
// available with weighting: "none" for comparison.
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseDoseResponseText(
  text: string,
): { ok: true; points: Array<{ dose: number; response: number }> } | { ok: false; error: string } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
  const points: Array<{ dose: number; response: number }> = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\s;\t]+/).filter((s) => s.length > 0);
    if (parts.length !== 2) return { ok: false, error: `Row ${i + 1} must have exactly two numbers (dose, viability).` };
    const dose = parseStrictFinite(parts[0]);
    const response = parseStrictFinite(parts[1]);
    if (dose === null || response === null) return { ok: false, error: `Row ${i + 1} contains non-finite numbers.` };
    points.push({ dose, response });
  }
  if (points.length === 0) return { ok: false, error: "No valid dose/response rows found." };
  return { ok: true, points };
}

function nelderMead(fn: (x: number[]) => number, x0: number[], step: number[]): number[] {
  const n = x0.length;
  let simplex = [x0.slice(), ...x0.map((_, i) => x0.map((v, j) => (j === i ? v + step[i] : v)))];
  let vals = simplex.map(fn);
  for (let iter = 0; iter < 800; iter++) {
    const order = vals.map((_, i) => i).sort((a, b) => vals[a] - vals[b]);
    simplex = order.map((i) => simplex[i]); vals = order.map((i) => vals[i]);
    if (Math.abs(vals[n] - vals[0]) < 1e-12) break;
    const centroid = Array.from({ length: n }, (_, j) =>
      simplex.slice(0, n).reduce((s, p) => s + p[j], 0) / n);
    const reflect = centroid.map((c, j) => c + (c - simplex[n][j]));
    const fr = fn(reflect);
    if (fr < vals[0]) {
      const expand = centroid.map((c, j) => c + 2 * (c - simplex[n][j]));
      const fe = fn(expand);
      if (fe < fr) { simplex[n] = expand; vals[n] = fe; } else { simplex[n] = reflect; vals[n] = fr; }
    } else if (fr < vals[n - 1]) {
      simplex[n] = reflect; vals[n] = fr;
    } else {
      const contract = centroid.map((c, j) => c + 0.5 * (simplex[n][j] - c));
      const fc = fn(contract);
      if (fc < vals[n]) { simplex[n] = contract; vals[n] = fc; }
      else {
        for (let i = 1; i <= n; i++) {
          simplex[i] = simplex[i].map((v, j) => simplex[0][j] + 0.5 * (v - simplex[0][j]));
          vals[i] = fn(simplex[i]);
        }
      }
    }
  }
  return simplex[vals.indexOf(Math.min(...vals))];
}

export type ViabilityIc50Result =
  | {
      ok: true; ic50: number; hill: number; top: number; bottom: number;
      weightedRSquared: number; nPoints: number; nDoses: number;
      weights: Array<{ dose: number; n: number; weight: number }>;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeViabilityIc50(input: {
  points: Array<{ dose: number; response: number }>;
  weighting?: "replicate" | "none";
}): ViabilityIc50Result {
  const points = input.points;
  if (!Array.isArray(points) || points.length < 6)
    return { ok: false, error: "At least 6 dose/response points are required." };
  for (let i = 0; i < points.length; i++) {
    if (!Number.isFinite(points[i].dose) || !(points[i].dose > 0))
      return { ok: false, error: `Dose ${i + 1} must be finite and > 0 (log-dose fit).` };
    if (!Number.isFinite(points[i].response))
      return { ok: false, error: `Viability ${i + 1} is not finite.` };
  }
  const doses = [...new Set(points.map((p) => p.dose))];
  if (doses.length < 4) return { ok: false, error: "At least 4 distinct doses are required." };
  // Replicate weights per dose group.
  const groupWeight = new Map<number, { n: number; weight: number }>();
  const rawWeights: number[] = [];
  for (const dose of doses) {
    const rs = points.filter((p) => p.dose === dose).map((p) => p.response);
    if (rs.length >= 2) {
      const m = rs.reduce((s, v) => s + v, 0) / rs.length;
      const variance = rs.reduce((s, v) => s + (v - m) ** 2, 0) / (rs.length - 1);
      const w = variance > 0 ? rs.length / variance : Number.NaN;
      groupWeight.set(dose, { n: rs.length, weight: w });
      if (Number.isFinite(w)) rawWeights.push(w);
    } else {
      groupWeight.set(dose, { n: 1, weight: Number.NaN });
    }
  }
  const sortedW = rawWeights.slice().sort((a, b) => a - b);
  const medianW = sortedW.length > 0 ? sortedW[Math.floor(sortedW.length / 2)] : 1;
  const useWeights = (input.weighting ?? "replicate") === "replicate";
  const weights = doses.map((dose) => {
    const g = groupWeight.get(dose)!;
    const capped = Number.isFinite(g.weight)
      ? Math.min(Math.max(g.weight, medianW / 10), medianW * 10)
      : medianW;
    return { dose, n: g.n, weight: useWeights ? capped : 1 };
  });
  const weightOf = new Map(weights.map((w) => [w.dose, w.weight]));
  const responses = points.map((p) => p.response);
  const top0 = Math.max(...responses); const bottom0 = Math.min(...responses);
  if (!(top0 > bottom0)) return { ok: false, error: "Viability responses do not vary." };
  const midDose = doses.slice().sort((a, b) => a - b)[Math.floor(doses.length / 2)];
  const sse = (theta: number[]) => {
    const [top, bottom, logIc50, logHill] = theta;
    const ic50 = Math.exp(logIc50); const hill = Math.exp(logHill);
    let s = 0;
    for (const p of points) {
      const pred = bottom + (top - bottom) / (1 + (p.dose / ic50) ** hill);
      s += (weightOf.get(p.dose) ?? 1) * (p.response - pred) ** 2;
    }
    return Number.isFinite(s) ? s : 1e18;
  };
  const theta = nelderMead(sse, [top0, bottom0, Math.log(midDose), Math.log(1)],
    [(top0 - bottom0) * 0.1, (top0 - bottom0) * 0.1, 0.5, 0.3]);
  const [top, bottom, logIc50, logHill] = theta;
  const ic50 = Math.exp(logIc50); const hill = Math.exp(logHill);
  if (![top, bottom, ic50, hill].every(Number.isFinite))
    return { ok: false, error: "Viability fit diverged outside the finite range; check dose/response scaling." };
  const wMean = points.reduce((s, p) => s + (weightOf.get(p.dose) ?? 1) * p.response, 0)
    / points.reduce((s, p) => s + (weightOf.get(p.dose) ?? 1), 0);
  const ssTot = points.reduce((s, p) => s + (weightOf.get(p.dose) ?? 1) * (p.response - wMean) ** 2, 0);
  const weightedRSquared = ssTot > 0 ? 1 - sse(theta) / ssTot : 0;
  return {
    ok: true, ic50, hill, top, bottom, weightedRSquared,
    nPoints: points.length, nDoses: doses.length, weights,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["IC50", ic50.toPrecision(5), "same units as dose"],
        ["Hill slope", hill.toFixed(3), ""],
        ["Top / bottom plateau", `${top.toFixed(2)} / ${bottom.toFixed(2)}`, "viability units as entered"],
        ["Weighted R^2", weightedRSquared.toFixed(4), useWeights ? "replicate (n/var) weights, capped 10x median" : "unweighted"],
        ["Points / doses", `${points.length} / ${doses.length}`, ""],
      ],
    },
  };
}
