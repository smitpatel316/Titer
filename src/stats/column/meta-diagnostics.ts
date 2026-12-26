// Meta-analysis sensitivity & influence diagnostics: Leave-One-Out, Baujat, Fail-Safe N (Roadmap S2-5b).
import { normalQuantile } from "../distributions";
import {
  runMetaAnalysis,
  type MetaAnalysisResult,
  type MetaMethod,
  type MetaStudy,
} from "./meta-analysis";

export interface LeaveOneOutRow {
  omittedStudy: string;
  estimate: number;
  se: number;
  ciLow: number;
  ciHigh: number;
  pValue: number;
  i2: number;
  tau2: number;
  deltaEstimate: number;
}

export interface BaujatPoint {
  study: string;
  qContribution: number;
  influence: number;
}

export interface FailSafeNResult {
  rosenthalN: number;
  rosenthalThreshold: number;
  orwinN: number | null;
}

export interface MetaDiagnosticsResult {
  base: MetaAnalysisResult;
  leaveOneOut: LeaveOneOutRow[];
  baujat: BaujatPoint[];
  failSafeN: FailSafeNResult;
  mostInfluentialStudy: string | null;
}

export function computeMetaDiagnostics(
  studies: readonly MetaStudy[],
  method: MetaMethod = "reml",
  opts?: { alpha?: number; targetEffect?: number },
): MetaDiagnosticsResult | { error: string } {
  const valid = studies.filter(
    (s) =>
      typeof s.effect === "number" &&
      Number.isFinite(s.effect) &&
      typeof s.se === "number" &&
      Number.isFinite(s.se) &&
      s.se > 0,
  );

  if (valid.length < 3) {
    return { error: "At least 3 valid studies (finite effect and SE > 0) are required for diagnostics." };
  }

  const alpha = opts?.alpha ?? 0.05;
  const base = runMetaAnalysis(valid, { method, alpha });
  if ("error" in base) return base;
  // Rosenthal's fail-safe N is defined against the one-tailed critical
  // value (1.645 at alpha = 0.05), not the two-sided 1.96 (sweep 176 A3).
  const zCritOneTailed = normalQuantile(1 - alpha);
  // Baujat's x-axis is each study's contribution to Cochran's Q, centred
  // on the fixed-effects pooled estimate whatever pooling method was
  // selected for the base result, so the contributions sum to Q (A2).
  let sumW = 0;
  let sumWE = 0;
  for (const s of valid) {
    const w = 1 / (s.se * s.se);
    sumW += w;
    sumWE += w * s.effect;
  }
  const fixedEstimate = sumWE / sumW;

  const leaveOneOut: LeaveOneOutRow[] = [];
  const baujat: BaujatPoint[] = [];
  let maxInfluence = -1;
  let mostInfluentialStudy: string | null = null;

  for (let i = 0; i < valid.length; i++) {
    const omitted = valid[i]!;
    const sub = valid.filter((_, idx) => idx !== i);
    const subRes = runMetaAnalysis(sub, { method, alpha });
    if ("error" in subRes) return subRes;
    const deltaEstimate = subRes.estimate - base.estimate;

    leaveOneOut.push({
      omittedStudy: omitted.name,
      estimate: subRes.estimate,
      se: subRes.se,
      ciLow: subRes.ciLow,
      ciHigh: subRes.ciHigh,
      pValue: subRes.pValue,
      i2: subRes.i2,
      tau2: subRes.tau2,
      deltaEstimate,
    });

    // Baujat coordinates: Q contribution under fixed weights vs standardized shift.
    const wFixed = 1 / (omitted.se * omitted.se);
    const qContribution = wFixed * (omitted.effect - fixedEstimate) ** 2;
    const varSub = subRes.se * subRes.se;
    const influence = varSub > 0 ? (deltaEstimate * deltaEstimate) / varSub : 0;

    baujat.push({ study: omitted.name, qContribution, influence });
    if (influence > maxInfluence) {
      maxInfluence = influence;
      mostInfluentialStudy = omitted.name;
    }
  }

  // Rosenthal's Fail-Safe N: max(0, ceil((sum(z_i) / z_{alpha})^2 - k))
  // with the one-tailed z_alpha (1.645 at alpha = 0.05).
  const k = valid.length;
  const sumZ = valid.reduce((acc, s) => acc + s.effect / s.se, 0);
  const rawN = (sumZ / zCritOneTailed) ** 2 - k;
  const rosenthalN = rawN > 0 ? Math.ceil(rawN) : 0;
  const rosenthalThreshold = 5 * k + 10;

  let orwinN: number | null = null;
  if (opts?.targetEffect !== undefined && Number.isFinite(opts.targetEffect) && opts.targetEffect > 0) {
    const meanEffect = Math.abs(base.estimate);
    orwinN =
      meanEffect > opts.targetEffect
        ? Math.ceil((k * (meanEffect - opts.targetEffect)) / opts.targetEffect)
        : 0;
  }

  return {
    base,
    leaveOneOut,
    baujat,
    failSafeN: { rosenthalN, rosenthalThreshold, orwinN },
    mostInfluentialStudy,
  };
}
