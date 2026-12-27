// Restricted Mean Survival Time (RMST) Two-Arm Comparison (Uno et al. 2014, Roadmap S2-65).
import { normalCdf, normalQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export interface SurvivalObs {
  time: number;
  event: 0 | 1;
}

export interface RmstArmSummary {
  n: number;
  events: number;
  maxTime: number;
  rmst: number;
  rmtl: number;
  variance: number;
  se: number;
  ci: [number, number];
}

export interface RmstInput {
  armA: SurvivalObs[];
  armB: SurvivalObs[];
  tau?: number;
  alpha?: number;
  labelA?: string;
  labelB?: string;
}

export interface RmstSuccess {
  ok: true;
  tau: number;
  alpha: number;
  armA: RmstArmSummary;
  armB: RmstArmSummary;
  diff: number;
  seDiff: number;
  diffCi: [number, number];
  z: number;
  pValue: number;
  rmstRatio: number | null;
  rmstRatioCi: [number, number] | null;
  rmtlRatio: number | null;
  tableData: TableData;
}

export interface RmstError {
  ok: false;
  error: string;
}

export type RmstResult = RmstSuccess | RmstError;

function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function parseSurvivalArm(
  text: string,
): { ok: true; obs: SurvivalObs[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 2) {
    return { ok: false, error: "Each arm requires at least 2 observations (time,event)." };
  }
  const obs: SurvivalObs[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\t;\s]+/);
    if (parts.length !== 2) {
      return { ok: false, error: `Row ${i + 1} must have 2 values: time, event (0 or 1).` };
    }
    const time = parseStrictFinite(parts[0]);
    const ev = parseStrictFinite(parts[1]);
    if (time === null || time < 0) {
      return { ok: false, error: `Row ${i + 1} time must be a finite number >= 0.` };
    }
    if (ev !== 0 && ev !== 1) {
      return { ok: false, error: `Row ${i + 1} event indicator must be 0 (censored) or 1 (event).` };
    }
    obs.push({ time, event: ev });
  }
  return { ok: true, obs };
}

function computeArmRmst(obs: SurvivalObs[], tau: number, zCrit: number): RmstArmSummary {
  const n = obs.length;
  const eventsTotal = obs.filter((o) => o.event === 1 && o.time <= tau).length;
  const maxTime = obs.reduce((m, o) => Math.max(m, o.time), 0);

  // Collect unique event times <= tau
  const eventTimes = Array.from(
    new Set(obs.filter((o) => o.event === 1 && o.time <= tau).map((o) => o.time)),
  ).sort((a, b) => a - b);

  const times: number[] = [0, ...eventTimes, tau];
  const surv: number[] = [1];
  const atRisk: number[] = [];
  const dCount: number[] = [];

  let curSurv = 1;
  for (let i = 0; i < eventTimes.length; i++) {
    const t = eventTimes[i];
    const nAtRisk = obs.filter((o) => o.time >= t).length;
    const d = obs.filter((o) => o.time === t && o.event === 1).length;
    atRisk.push(nAtRisk);
    dCount.push(d);
    if (nAtRisk > 0) {
      curSurv *= 1 - d / nAtRisk;
    }
    surv.push(curSurv);
  }

  // Area under KM curve on [0, tau]: intervals are [times[k], times[k+1]] with survival surv[k]
  // Note: times has length D + 2, surv has length D + 1.
  let rmst = 0;
  const intervalAreas: number[] = [];
  for (let k = 0; k < surv.length; k++) {
    const dt = Math.max(0, times[k + 1] - times[k]);
    const area = surv[k] * dt;
    intervalAreas.push(area);
    rmst += area;
  }

  // Greenwood variance of RMST: sum_{j=0}^{D-1} (d_j / (n_j*(n_j-d_j))) * A_j^2
  // where A_j = integral from t_j to tau of S(u) du = sum_{k=j+1}^{D} intervalAreas[k]
  let suffixArea = 0;
  let variance = 0;
  for (let j = eventTimes.length - 1; j >= 0; j--) {
    suffixArea += intervalAreas[j + 1];
    const nj = atRisk[j];
    const dj = dCount[j];
    if (nj > dj && dj > 0) {
      variance += (dj / (nj * (nj - dj))) * suffixArea * suffixArea;
    }
  }

  const se = Math.sqrt(Math.max(0, variance));
  const rmtl = Math.max(0, tau - rmst);
  const ci: [number, number] = [Math.max(0, rmst - zCrit * se), Math.min(tau, rmst + zCrit * se)];

  return { n, events: eventsTotal, maxTime, rmst, rmtl, variance, se, ci };
}

export function computeRmstComparison(input: RmstInput): RmstResult {
  const { armA, armB, alpha = 0.05, labelA = "Control", labelB = "Treatment" } = input;
  if (!Array.isArray(armA) || armA.length < 2 || !Array.isArray(armB) || armB.length < 2) {
    return { ok: false, error: "Each arm must contain at least 2 observations." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Alpha must be strictly between 0 and 1." };
  }

  for (const [label, arm] of [[labelA, armA], [labelB, armB]] as const) {
    for (let i = 0; i < arm.length; i++) {
      if (!Number.isFinite(arm[i].time) || arm[i].time < 0) {
        return { ok: false, error: `${label} row ${i + 1} time must be finite and >= 0.` };
      }
      if (arm[i].event !== 0 && arm[i].event !== 1) {
        return { ok: false, error: `${label} row ${i + 1} event must be 0 or 1.` };
      }
    }
  }

  const maxA = armA.reduce((m, o) => Math.max(m, o.time), 0);
  const maxB = armB.reduce((m, o) => Math.max(m, o.time), 0);
  // If an arm's Kaplan-Meier curve reaches 0 (everyone still at risk at
  // the last event time has the event), survival beyond that time is
  // known to be 0, so RMST is defined for any larger tau; the
  // no-extrapolation limit only binds arms whose KM is still > 0.
  const tauLimit = (arm: SurvivalObs[], maxTime: number): number => {
    const eventTimes = arm.filter((o) => o.event === 1).map((o) => o.time);
    if (eventTimes.length === 0) return maxTime;
    const lastEvent = Math.max(...eventTimes);
    const atRisk = arm.filter((o) => o.time >= lastEvent).length;
    const eventsAtLast = arm.filter((o) => o.event === 1 && o.time === lastEvent).length;
    return eventsAtLast === atRisk ? Infinity : maxTime;
  };
  const maxTau = Math.min(tauLimit(armA, maxA), tauLimit(armB, maxB));
  if (maxTau <= 0) {
    return { ok: false, error: "Both arms must have follow-up time > 0." };
  }

  const tau = input.tau !== undefined ? input.tau : Math.min(maxTau, Math.max(maxA, maxB));
  if (!Number.isFinite(tau) || tau <= 0) {
    return { ok: false, error: "Truncation time τ must be a finite number > 0." };
  }
  if (tau > maxTau + 1e-12) {
    return {
      ok: false,
      error: `τ (${tau}) exceeds minimum arm follow-up (${maxTau.toFixed(2)}); cannot extrapolate.`,
    };
  }

  const zCrit = normalQuantile(1 - alpha / 2);
  const resA = computeArmRmst(armA, tau, zCrit);
  const resB = computeArmRmst(armB, tau, zCrit);

  const diff = resB.rmst - resA.rmst;
  const seDiff = Math.sqrt(resA.variance + resB.variance);
  // SE = 0 with a nonzero difference (both arms deterministic) is maximal
  // evidence against diff = 0, not p = 1.
  const z = seDiff > 0 ? diff / seDiff : diff === 0 ? 0 : Math.sign(diff) * Infinity;
  const pValue =
    seDiff > 0
      ? Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(z)))))
      : diff === 0
        ? 1
        : 0;
  const diffCi: [number, number] = [Math.max(-tau, diff - zCrit * seDiff), Math.min(tau, diff + zCrit * seDiff)];

  let rmstRatio: number | null = null;
  let rmstRatioCi: [number, number] | null = null;
  if (resA.rmst > 0) {
    rmstRatio = resB.rmst / resA.rmst;
    if (resB.rmst > 0) {
      const seLogRatio = Math.sqrt(
        resA.variance / (resA.rmst * resA.rmst) + resB.variance / (resB.rmst * resB.rmst),
      );
      rmstRatioCi = [
        Math.exp(Math.log(rmstRatio) - zCrit * seLogRatio),
        Math.exp(Math.log(rmstRatio) + zCrit * seLogRatio),
      ];
    }
  }

  const rmtlRatio = resA.rmtl > 0 ? resB.rmtl / resA.rmtl : null;
  const fmtP = pValue < 1e-4 && pValue > 0 ? pValue.toExponential(2) : pValue.toFixed(4);

  const tableData: TableData = {
    columns: ["Metric", "Estimate", "SE", "CI Low", "CI High", "Notes"],
    rows: [
      [
        `RMST (${labelA})`,
        resA.rmst.toFixed(3),
        resA.se.toFixed(3),
        resA.ci[0].toFixed(3),
        resA.ci[1].toFixed(3),
        `n=${resA.n}, events=${resA.events}, τ=${tau}`,
      ],
      [
        `RMST (${labelB})`,
        resB.rmst.toFixed(3),
        resB.se.toFixed(3),
        resB.ci[0].toFixed(3),
        resB.ci[1].toFixed(3),
        `n=${resB.n}, events=${resB.events}, τ=${tau}`,
      ],
      [
        `Δ RMST (${labelB} − ${labelA})`,
        diff.toFixed(3),
        seDiff.toFixed(3),
        diffCi[0].toFixed(3),
        diffCi[1].toFixed(3),
        `z=${z.toFixed(3)}, p=${fmtP}`,
      ],
      [
        `RMST Ratio (${labelB}/${labelA})`,
        rmstRatio !== null ? rmstRatio.toFixed(3) : "—",
        "—",
        rmstRatioCi ? rmstRatioCi[0].toFixed(3) : "—",
        rmstRatioCi ? rmstRatioCi[1].toFixed(3) : "—",
        "Log-delta CI",
      ],
      [
        `RMTL Ratio (${labelB}/${labelA})`,
        rmtlRatio !== null ? rmtlRatio.toFixed(3) : "—",
        "—",
        "—",
        "—",
        `RMTL_A=${resA.rmtl.toFixed(2)}, RMTL_B=${resB.rmtl.toFixed(2)}`,
      ],
    ],
  };

  return {
    ok: true,
    tau,
    alpha,
    armA: resA,
    armB: resB,
    diff,
    seDiff,
    diffCi,
    z,
    pValue,
    rmstRatio,
    rmstRatioCi,
    rmtlRatio,
    tableData,
  };
}
