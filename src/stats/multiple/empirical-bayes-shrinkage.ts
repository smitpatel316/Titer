// Normal-Normal Empirical Bayes Shrinkage (Roadmap S2-126).
// DerSimonian-Laird tau^2 across k estimates with known standard errors;
// posterior (shrunken) means and conditional credible intervals.
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseEstimateText(
  text: string,
): { ok: true; estimates: number[]; ses: number[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const estimates: number[] = [];
  const ses: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\s;\t]+/).filter((s) => s.length > 0);
    if (parts.length !== 2) {
      if (i === 0 && estimates.length === 0 && parts.every((t) => parseStrictFinite(t) === null)) continue;
      return { ok: false, error: `Line ${i + 1} must have exactly 2 numeric values (estimate, SE).` };
    }
    const est = parseStrictFinite(parts[0]);
    const se = parseStrictFinite(parts[1]);
    if (est === null || se === null) {
      if (i === 0 && estimates.length === 0 && parts.every((t) => parseStrictFinite(t) === null)) continue;
      return { ok: false, error: `Line ${i + 1} contains non-finite or invalid numbers.` };
    }
    estimates.push(est);
    ses.push(se);
  }
  if (estimates.length === 0) return { ok: false, error: "No valid (estimate, SE) rows found." };
  return { ok: true, estimates, ses };
}

export interface EbUnit {
  estimate: number;
  se: number;
  shrinkage: number; // B_i = tau^2 / (tau^2 + se_i^2), weight on own estimate
  posteriorMean: number;
  posteriorSd: number;
  ciLow: number;
  ciHigh: number;
}

export type EmpiricalBayesResult =
  | {
      ok: true;
      k: number;
      mu: number;
      seMu: number;
      tau2: number;
      tau: number;
      q: number;
      i2Pct: number;
      units: EbUnit[];
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeEmpiricalBayes(
  estimates: number[],
  ses: number[],
): EmpiricalBayesResult {
  if (!Array.isArray(estimates) || !Array.isArray(ses) || estimates.length !== ses.length)
    return { ok: false, error: "Estimates and standard errors must be arrays of equal length." };
  const k = estimates.length;
  if (k < 3) return { ok: false, error: "At least 3 estimates are required to estimate tau^2." };
  for (let i = 0; i < k; i++) {
    if (!Number.isFinite(estimates[i]))
      return { ok: false, error: `Estimate ${i + 1} is not finite.` };
    if (!Number.isFinite(ses[i]) || ses[i] <= 0)
      return { ok: false, error: `Standard error ${i + 1} must be finite and > 0.` };
  }
  const variances = ses.map((se) => se * se);
  if (variances.some((v) => !(v > 0) || !Number.isFinite(v)))
    return { ok: false, error: "Standard errors are outside the representable range; rescale the estimates." };

  const w = variances.map((v) => 1 / v);
  const sumW = w.reduce((s, v) => s + v, 0);
  const muFixed = w.reduce((s, wi, i) => s + wi * estimates[i], 0) / sumW;
  const q = w.reduce((s, wi, i) => s + wi * (estimates[i] - muFixed) ** 2, 0);
  const c = sumW - w.reduce((s, wi) => s + wi * wi, 0) / sumW;
  if (!Number.isFinite(q) || !Number.isFinite(c) || !(c > 0))
    return { ok: false, error: "Heterogeneity statistic overflowed; rescale the estimates." };
  const tau2 = Math.max(0, (q - (k - 1)) / c);
  const i2Pct = q > 0 ? Math.max(0, ((q - (k - 1)) / q) * 100) : 0;

  const wStar = variances.map((v) => 1 / (v + tau2));
  const sumWStar = wStar.reduce((s, v) => s + v, 0);
  const mu = wStar.reduce((s, wi, i) => s + wi * estimates[i], 0) / sumWStar;
  const seMu = Math.sqrt(1 / sumWStar);
  if (!Number.isFinite(mu) || !Number.isFinite(seMu))
    return { ok: false, error: "Pooled mean overflowed; rescale the estimates." };

  const units: EbUnit[] = estimates.map((est, i) => {
    const b = tau2 / (tau2 + variances[i]);
    const posteriorMean = mu + b * (est - mu);
    // Conditional posterior variance (mu, tau^2 treated as known).
    const posteriorSd = Math.sqrt(b * variances[i]);
    return {
      estimate: est,
      se: ses[i],
      shrinkage: b,
      posteriorMean,
      posteriorSd,
      ciLow: posteriorMean - 1.959964 * posteriorSd,
      ciHigh: posteriorMean + 1.959964 * posteriorSd,
    };
  });

  return {
    ok: true,
    k,
    mu,
    seMu,
    tau2,
    tau: Math.sqrt(tau2),
    q,
    i2Pct,
    units,
    tableData: {
      columns: ["Unit", "Estimate", "SE", "Shrinkage B", "Posterior mean", "95% CI low", "95% CI high"],
      rows: units.map((u, i) => [
        String(i + 1),
        u.estimate.toFixed(4),
        u.se.toFixed(4),
        u.shrinkage.toFixed(3),
        u.posteriorMean.toFixed(4),
        u.ciLow.toFixed(4),
        u.ciHigh.toFixed(4),
      ]),
    },
  };
}
