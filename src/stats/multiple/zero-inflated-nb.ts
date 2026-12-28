// Zero-Inflated Negative Binomial Count Model (Roadmap S2-133).
// P(Y=0) = pi + (1-pi) NB(0; mu, k); P(Y=y>0) = (1-pi) NB(y; mu, k)
// with Var = mu + mu^2/k. Fitted by Nelder-Mead on (logit pi, log mu,
// log k) with bounded iterations; compared with Poisson and plain NB
// by AIC. Log-factorials use a Lanczos lgamma (bounded work per count).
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

const LANCZOS = [0.9999999999998099, 676.5203681218851, -1259.1392167224028,
  771.3234287776531, -176.6150291621406, 12.507343278686905,
  -0.13857109526572012, 9.984369578019572e-6, 1.5056327351493116e-7];
export function lgamma(z: number): number {
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lgamma(1 - z);
  const zz = z - 1;
  let x = LANCZOS[0];
  for (let i = 1; i < LANCZOS.length; i++) x += LANCZOS[i] / (zz + i);
  const t = zz + LANCZOS.length - 1.5;
  return 0.5 * Math.log(2 * Math.PI) + (zz + 0.5) * Math.log(t) - t + Math.log(x);
}

function nbLogPmf(y: number, mu: number, k: number): number {
  return lgamma(y + k) - lgamma(k) - lgamma(y + 1)
    + k * Math.log(k / (k + mu)) + (y > 0 ? y * Math.log(mu / (k + mu)) : 0);
}

/** Nelder-Mead minimizer, bounded iterations, deterministic. */
function nelderMead(fn: (x: number[]) => number, x0: number[], step: number[]): number[] {
  const n = x0.length;
  let simplex = [x0.slice(), ...x0.map((_, i) => x0.map((v, j) => (j === i ? v + step[i] : v)))];
  let vals = simplex.map(fn);
  for (let iter = 0; iter < 600; iter++) {
    const order = vals.map((_, i) => i).sort((a, b) => vals[a] - vals[b]);
    simplex = order.map((i) => simplex[i]); vals = order.map((i) => vals[i]);
    if (Math.abs(vals[n] - vals[0]) < 1e-10) break;
    const centroid = Array.from({ length: n }, (_, j) =>
      simplex.slice(0, n).reduce((s, p) => s + p[j], 0) / n);
    const reflect = centroid.map((c, j) => c + (c - simplex[n][j]));
    const fr = fn(reflect);
    if (fr < vals[0]) {
      const expand = centroid.map((c, j) => c + 2 * (c - simplex[n][j]));
      if (fn(expand) < fr) { simplex[n] = expand; vals[n] = fn(expand); }
      else { simplex[n] = reflect; vals[n] = fr; }
    } else if (fr < vals[n - 1]) {
      simplex[n] = reflect; vals[n] = fr;
    } else {
      const contract = centroid.map((c, j) => c + 0.5 * (simplex[n][j] - c));
      if (fn(contract) < vals[n]) { simplex[n] = contract; vals[n] = fn(contract); }
      else {
        for (let i = 1; i <= n; i++) {
          simplex[i] = simplex[i].map((v, j) => simplex[0][j] + 0.5 * (v - simplex[0][j]));
          vals[i] = fn(simplex[i]);
        }
      }
    }
  }
  const best = vals.indexOf(Math.min(...vals));
  return simplex[best];
}

export type ZinbResult =
  | {
      ok: true; n: number; zeros: number; pi: number; mu: number; sizeK: number;
      overallMean: number; variance: number; expectedZeros: number;
      logLikZinb: number; aicZinb: number; aicNb: number; aicPoisson: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeZeroInflatedNb(counts: number[]): ZinbResult {
  if (!Array.isArray(counts) || counts.length < 10)
    return { ok: false, error: "At least 10 counts are required." };
  for (let i = 0; i < counts.length; i++)
    if (!Number.isInteger(counts[i]) || counts[i] < 0)
      return { ok: false, error: `Count ${i + 1} must be a non-negative integer.` };
  const n = counts.length;
  const zeros = counts.filter((v) => v === 0).length;
  if (zeros === n) return { ok: false, error: "All counts are zero; the NB part is undefined." };
  const overallMean = counts.reduce((s, v) => s + v, 0) / n;
  const variance = counts.reduce((s, v) => s + (v - overallMean) ** 2, 0) / (n - 1);
  if (!(variance > 0)) return { ok: false, error: "All counts are identical; pi, mu and k are not jointly identifiable (k diverges)." };
  const negLogLik = (theta: number[]) => {
    const pi = 1 / (1 + Math.exp(-theta[0]));
    const mu = Math.exp(theta[1]); const k = Math.exp(theta[2]);
    if (!(mu > 0) || !(k > 0) || !Number.isFinite(mu + k)) return 1e18;
    let ll = 0;
    for (const y of counts) {
      if (y === 0) ll += Math.log(pi + (1 - pi) * Math.exp(nbLogPmf(0, mu, k)));
      else ll += Math.log(1 - pi) + nbLogPmf(y, mu, k);
    }
    return Number.isFinite(ll) ? -ll : 1e18;
  };
  const pi0 = Math.min(Math.max(zeros / n - Math.exp(-overallMean), 0.01), 0.9);
  const theta = nelderMead(negLogLik,
    [Math.log(pi0 / (1 - pi0)), Math.log(Math.max(overallMean, 0.1)), Math.log(1)],
    [0.5, 0.3, 0.5]);
  const pi = 1 / (1 + Math.exp(-theta[0]));
  const mu = Math.exp(theta[1]); const sizeK = Math.exp(theta[2]);
  const logLikZinb = -negLogLik(theta);
  // Plain NB (pi = 0) and Poisson references.
  const nbTheta = nelderMead((t) => {
    const m = Math.exp(t[0]); const k = Math.exp(t[1]);
    let ll = 0; for (const y of counts) ll += nbLogPmf(y, m, k);
    return Number.isFinite(ll) ? -ll : 1e18;
  }, [Math.log(Math.max(overallMean, 0.1)), Math.log(1)], [0.3, 0.5]);
  let llPoisson = 0;
  for (const y of counts)
    llPoisson += -overallMean + (y > 0 ? y * Math.log(overallMean) : 0) - lgamma(y + 1);
  const expectedZeros = n * (pi + (1 - pi) * Math.exp(nbLogPmf(0, mu, sizeK)));
  const f = (v: number) => v.toFixed(4);
  return {
    ok: true, n, zeros, pi, mu, sizeK, overallMean, variance, expectedZeros,
    logLikZinb, aicZinb: 2 * 3 - 2 * logLikZinb,
    aicNb: 2 * 2 + 2 * (() => { const m = Math.exp(nbTheta[0]); const k = Math.exp(nbTheta[1]); let ll = 0; for (const y of counts) ll += nbLogPmf(y, m, k); return -ll; })(),
    aicPoisson: 2 * 1 - 2 * llPoisson,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Structural-zero fraction pi", f(pi), `${zeros} of ${n} counts are zero, expected ${f(expectedZeros)}`],
        ["NB mean mu / size k", `${f(mu)} / ${f(sizeK)}`, "Var = mu + mu^2/k in the count part"],
        ["Overall mean / variance", `${f(overallMean)} / ${f(variance)}`, ""],
        ["ZINB AIC", f(2 * 3 - 2 * logLikZinb), "3 parameters (pi, mu, k)"],
        ["NB / Poisson AIC", `${f(2 * 2 + 2 * (() => { const m = Math.exp(nbTheta[0]); const k = Math.exp(nbTheta[1]); let ll = 0; for (const y of counts) ll += nbLogPmf(y, m, k); return -ll; })())} / ${f(2 - 2 * llPoisson)}`, "lower is better"],
      ],
    },
  };
}
