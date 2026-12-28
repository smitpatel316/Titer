// Hurdle Poisson Count Model (Roadmap S2-129).
// Two-part model: P(Y=0)=pi0 (observed zero fraction, the MLE for the
// hurdle part) and a zero-truncated Poisson for positives, fitted by
// matching the positive mean. Compared with plain Poisson by AIC.
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseCountsText(
  text: string,
): { ok: true; values: number[] } | { ok: false; error: string } {
  const parts = text.split(/[,\s;\t]+/).map((s) => s.trim()).filter((s) => s.length > 0);
  const values: number[] = [];
  for (const p of parts) {
    const v = parseStrictFinite(p);
    if (v === null) return { ok: false, error: `Invalid number "${p}" in counts.` };
    values.push(v);
  }
  if (values.length === 0) return { ok: false, error: "No valid counts found." };
  return { ok: true, values };
}

export type HurdlePoissonResult =
  | {
      ok: true; n: number; zeros: number; pi0: number;
      lambdaTruncated: number; positiveMean: number;
      overallMean: number; variance: number;
      logLikHurdle: number; aicHurdle: number;
      poissonLambda: number; logLikPoisson: number; aicPoisson: number;
      expectedZerosPoisson: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

// Bounded-work log-factorial via Lanczos lgamma(n+1): a count-sized
// loop froze the panel on large valid counts (CR #817).
const LANCZOS = [0.9999999999998099, 676.5203681218851, -1259.1392167224028,
  771.3234287776531, -176.6150291621406, 12.507343278686905,
  -0.13857109526572012, 9.984369578019572e-6, 1.5056327351493116e-7];
function logFactorial(n: number): number {
  const z = n + 1;
  const zz = z - 1;
  let x = LANCZOS[0];
  for (let i = 1; i < LANCZOS.length; i++) x += LANCZOS[i] / (zz + i);
  const t = zz + LANCZOS.length - 1.5;
  return 0.5 * Math.log(2 * Math.PI) + (zz + 0.5) * Math.log(t) - t + Math.log(x);
}

export function computeHurdlePoisson(counts: number[]): HurdlePoissonResult {
  if (!Array.isArray(counts) || counts.length < 5)
    return { ok: false, error: "At least 5 counts are required." };
  for (let i = 0; i < counts.length; i++) {
    const v = counts[i];
    if (!Number.isInteger(v) || v < 0)
      return { ok: false, error: `Count ${i + 1} must be a non-negative integer.` };
  }
  const n = counts.length;
  const zeros = counts.filter((v) => v === 0).length;
  const positives = counts.filter((v) => v > 0);
  if (positives.length === 0)
    return { ok: false, error: "All counts are zero; the truncated-Poisson part is undefined." };
  if (positives.every((v) => v === 1))
    return { ok: false, error: "All positive counts are 1; truncated Poisson lambda tends to 0 (boundary fit refused)." };
  const pi0 = zeros / n;
  const positiveMean = positives.reduce((s, v) => s + v, 0) / positives.length;
  const overallMean = counts.reduce((s, v) => s + v, 0) / n;
  const variance = counts.reduce((s, v) => s + (v - overallMean) ** 2, 0) / (n - 1);
  // Solve lambda / (1 - exp(-lambda)) = positiveMean by bisection.
  let lo = 1e-9; let hi = Math.max(positiveMean, 1);
  const g = (lam: number) => lam / (1 - Math.exp(-lam)) - positiveMean;
  while (g(hi) < 0) hi *= 2;
  for (let it = 0; it < 200; it++) {
    const mid = (lo + hi) / 2;
    if (g(mid) > 0) hi = mid; else lo = mid;
  }
  const lambdaTruncated = (lo + hi) / 2;
  const truncNorm = 1 - Math.exp(-lambdaTruncated);
  let logLikHurdle = 0;
  if (zeros > 0) logLikHurdle += zeros * Math.log(pi0);
  if (positives.length > 0) logLikHurdle += positives.length * Math.log(1 - pi0);
  for (const y of positives)
    logLikHurdle += -lambdaTruncated + y * Math.log(lambdaTruncated) - logFactorial(y) - Math.log(truncNorm);
  const poissonLambda = overallMean;
  let logLikPoisson = 0;
  for (const y of counts)
    logLikPoisson += -poissonLambda + (y > 0 ? y * Math.log(poissonLambda) : 0) - logFactorial(y);
  if (![lambdaTruncated, variance, logLikHurdle].every(Number.isFinite))
    return { ok: false, error: "Counts overflow double precision; rescale and retry." };
  const aicHurdle = 2 * 2 - 2 * logLikHurdle;
  const aicPoisson = 2 * 1 - 2 * logLikPoisson;
  const expectedZerosPoisson = n * Math.exp(-poissonLambda);
  const f = (v: number) => v.toFixed(4);
  return {
    ok: true, n, zeros, pi0, lambdaTruncated, positiveMean, overallMean, variance,
    logLikHurdle, aicHurdle, poissonLambda, logLikPoisson, aicPoisson, expectedZerosPoisson,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Zero fraction (hurdle pi0)", f(pi0), `${zeros} of ${n} counts are zero`],
        ["Truncated Poisson lambda", f(lambdaTruncated), `positive mean ${f(positiveMean)}`],
        ["Overall mean / variance", `${f(overallMean)} / ${f(variance)}`, "variance > mean signals overdispersion"],
        ["Hurdle AIC", f(aicHurdle), "2 parameters (pi0, lambda)"],
        ["Poisson AIC", f(aicPoisson), `lambda ${f(poissonLambda)}, expected zeros ${f(expectedZerosPoisson)}`],
      ],
    },
  };
}
