// Deming / Passing-Bablok Error-Ratio Sensitivity (Roadmap S2-130).
// Deming regression slope/intercept across a grid of error-variance
// ratios lambda = Var(y err)/Var(x err), with the Passing-Bablok
// median-pairwise-slope estimate as the robust reference.
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parsePairsText(
  text: string,
): { ok: true; xs: number[]; ys: number[] } | { ok: false; error: string } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
  const xs: number[] = []; const ys: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\s;\t]+/).filter((s) => s.length > 0);
    if (parts.length !== 2) return { ok: false, error: `Row ${i + 1} must have exactly two numbers (x, y).` };
    const x = parseStrictFinite(parts[0]);
    const y = parseStrictFinite(parts[1]);
    if (x === null || y === null) return { ok: false, error: `Row ${i + 1} contains non-finite numbers.` };
    xs.push(x); ys.push(y);
  }
  if (xs.length === 0) return { ok: false, error: "No valid pairs found." };
  return { ok: true, xs, ys };
}

export type DemingPbResult =
  | {
      ok: true; n: number;
      deming: Array<{ lambda: number; slope: number; intercept: number }>;
      passingBablokSlope: number; passingBablokIntercept: number;
      olsSlope: number; olsIntercept: number;
      slopeRange: [number, number];
      tableData: TableData;
    }
  | { ok: false; error: string };

function median(sorted: number[]): number {
  const m = sorted.length;
  return m % 2 === 1 ? sorted[(m - 1) / 2] : (sorted[m / 2 - 1] + sorted[m / 2]) / 2;
}

export function computeDemingPassingBablok(
  xs: number[], ys: number[], lambdas: number[] = [0.25, 0.5, 1, 2, 4],
): DemingPbResult {
  if (!Array.isArray(xs) || !Array.isArray(ys) || xs.length !== ys.length || xs.length < 3)
    return { ok: false, error: "At least 3 paired (x, y) observations are required." };
  for (let i = 0; i < xs.length; i++)
    if (!Number.isFinite(xs[i]) || !Number.isFinite(ys[i]))
      return { ok: false, error: `Pair ${i + 1} is not finite.` };
  if (!Array.isArray(lambdas) || lambdas.length === 0 || lambdas.some((l) => !(l > 0) || !Number.isFinite(l)))
    return { ok: false, error: "Error-variance ratios (lambda) must all be > 0." };
  const n = xs.length;
  if (n > 2000) return { ok: false, error: "Passing-Bablok pairwise slopes are capped at n <= 2000." };
  const mx = xs.reduce((s, v) => s + v, 0) / n;
  const my = ys.reduce((s, v) => s + v, 0) / n;
  let sxx = 0; let syy = 0; let sxy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; sxy += (xs[i] - mx) * (ys[i] - my);
  }
  if (![sxx, syy, sxy].every(Number.isFinite))
    return { ok: false, error: "Pairs overflow double precision; rescale units and retry." };
  if (!(sxx > 0) || !(syy > 0))
    return { ok: false, error: "Both x and y must have positive variance." };
  if (sxy === 0)
    return { ok: false, error: "x and y are uncorrelated (Sxy = 0); Deming slope is undefined." };
  const deming = lambdas.map((lambda) => {
    // Numerically stable root: rationalize when syy - lambda*sxx < 0
    // so the sqrt term does not cancel it (CR #817).
    const d = syy - lambda * sxx;
    const root = Math.sqrt(d ** 2 + 4 * lambda * sxy ** 2);
    const slope = d >= 0
      ? (d + root) / (2 * sxy)
      : (2 * lambda * sxy) / (root - d);
    return { lambda, slope, intercept: my - slope * mx };
  });
  // Passing-Bablok per Passing & Bablok (1983), matching the XY
  // engine: exclude slopes of exactly -1, retain signed-infinite
  // slopes for vertical pairs (skip identical points), shifted
  // median averaging both central slopes for even counts (CR #817).
  const pairSlopes: number[] = [];
  let K = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const dx = xs[j] - xs[i]; const dy = ys[j] - ys[i];
    if (dx === 0 && dy === 0) continue;
    if (dx === 0) {
      pairSlopes.push(dy > 0 ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY);
      if (dy < 0) K++;
      continue;
    }
    const s = dy / dx;
    if (Math.abs(s + 1) < 1e-12) continue;
    pairSlopes.push(s);
    if (s < -1) K++;
  }
  if (pairSlopes.length === 0)
    return { ok: false, error: "No valid pairwise slopes remain after exclusions." };
  pairSlopes.sort((a, b) => a - b);
  const m = pairSlopes.length;
  // Shifted median: odd m single order stat; even m mean of the two shifted middle stats.
  let pbSlope: number;
  if (m % 2 === 1) {
    const idx = (m + 1) / 2 + K - 1;
    if (idx < 0 || idx >= m) return { ok: false, error: "Passing-Bablok shifted median is out of range (most pairwise slopes < -1)." };
    pbSlope = pairSlopes[idx];
  } else {
    const idx = m / 2 + K - 1;
    if (idx < 0 || idx + 1 >= m) return { ok: false, error: "Passing-Bablok shifted median is out of range (most pairwise slopes < -1)." };
    pbSlope = (pairSlopes[idx] + pairSlopes[idx + 1]) / 2;
  }
  if (!Number.isFinite(pbSlope) || deming.some((d) => !Number.isFinite(d.slope) || !Number.isFinite(d.intercept)))
    return { ok: false, error: "Pairs overflow double precision; rescale units and retry." };
  const pbIntercept = median(ys.map((y, i) => y - pbSlope * xs[i]).sort((a, b) => a - b));
  const olsSlope = sxy / sxx;
  const slopes = deming.map((d) => d.slope);
  const f = (v: number) => v.toFixed(4);
  return {
    ok: true, n, deming,
    passingBablokSlope: pbSlope, passingBablokIntercept: pbIntercept,
    olsSlope, olsIntercept: my - olsSlope * mx,
    slopeRange: [Math.min(...slopes), Math.max(...slopes)],
    tableData: {
      columns: ["Method", "Slope", "Intercept", "Notes"],
      rows: [
        ...deming.map((d) => [`Deming lambda=${d.lambda}`, f(d.slope), f(d.intercept), "error-variance ratio sensitivity"]),
        ["Passing-Bablok", f(pbSlope), f(pbIntercept), "robust median pairwise slope"],
        ["OLS y|x", f(olsSlope), f(my - olsSlope * mx), "attenuated if x has error"],
      ],
    },
  };
}
