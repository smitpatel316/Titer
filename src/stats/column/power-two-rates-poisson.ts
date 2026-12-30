// Two-rate Poisson person-time sample size & power via sqrt variance stabilization (Roadmap S2-280).
import type { TableData } from "../../store/types";
import { normalCdf, normalQuantile } from "../distributions";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface PoissonPowerResult {
  lambda1: number;
  lambda2: number;
  rateRatio: number;
  allocationRatio: number;
  alpha: number;
  targetPower: number;
  t1Required: number;
  t2Required: number;
  totalPersonTime: number;
  expectedEvents1: number;
  expectedEvents2: number;
  achievedPower: number;
  tableData: TableData;
}

export function computePowerTwoRatesPoisson(input: {
  lambda1: number;
  lambda2: number;
  allocationRatio?: number;
  alpha?: number;
  power?: number;
  t1Given?: number;
}): Result<PoissonPowerResult> {
  const lambda1 = input?.lambda1;
  const lambda2 = input?.lambda2;
  const allocationRatio = input?.allocationRatio ?? 1;
  const alpha = input?.alpha ?? 0.05;
  const targetPower = input?.power ?? 0.8;
  const t1Given = input?.t1Given;

  if (!Number.isFinite(lambda1) || !Number.isFinite(lambda2) || lambda1 <= 0 || lambda2 <= 0) {
    return { ok: false, error: "Poisson incidence rates λ₁ and λ₂ must be finite and > 0." };
  }
  if (lambda1 === lambda2) {
    return { ok: false, error: "Rates λ₁ and λ₂ must differ to compute a finite sample size." };
  }
  if (!Number.isFinite(allocationRatio) || allocationRatio <= 0) {
    return { ok: false, error: "Allocation ratio k = T₂/T₁ must be > 0." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Two-sided α must be strictly between 0 and 1." };
  }
  if (!Number.isFinite(targetPower) || targetPower <= 0 || targetPower >= 1) {
    return { ok: false, error: "Target power must be strictly between 0 and 1." };
  }
  if (t1Given !== undefined && (!Number.isFinite(t1Given) || t1Given <= 0)) {
    return { ok: false, error: "Given person-time T₁ must be > 0 when provided." };
  }

  const zAlpha = normalQuantile(1 - alpha / 2);
  const zBeta = normalQuantile(targetPower);
  const diffSqrt = Math.abs(Math.sqrt(lambda1) - Math.sqrt(lambda2));
  const factor = 1 + 1 / allocationRatio;
  const t1Required = (Math.pow(zAlpha + zBeta, 2) * factor) / (4 * diffSqrt * diffSqrt);
  const t2Required = allocationRatio * t1Required;
  const totalPersonTime = t1Required + t2Required;
  const expectedEvents1 = lambda1 * t1Required;
  const expectedEvents2 = lambda2 * t2Required;
  const t1ForPower = t1Given ?? t1Required;
  const ncp = diffSqrt * Math.sqrt((4 * t1ForPower) / factor);
  // Two-sided achieved power: both tails (tends to alpha as T1 -> 0,
  // not alpha/2 as the single-tail form gave for small given T1).
  const achievedPower = Math.min(1, normalCdf(ncp - zAlpha) + normalCdf(-ncp - zAlpha));
  const rateRatio = lambda2 / lambda1;
  if (![zAlpha, zBeta, t1Required, t2Required, totalPersonTime, expectedEvents1, expectedEvents2, achievedPower, rateRatio].every(Number.isFinite)) {
    return { ok: false, error: "Sample size/power overflowed or alpha/power is too extreme to represent." };
  }

  const tableData: TableData = {
    columns: ["Poisson Rate Power", "Value", "Note"],
    rows: [
      ["Rates λ₁ / λ₂ (Ratio)", `${lambda1} / ${lambda2} (RR=${rateRatio.toFixed(3)})`, "Sqrt-stabilized"],
      ["α (two-sided) / Power", `${alpha} / ${(targetPower * 100).toFixed(1)}%`, `k = T₂/T₁ = ${allocationRatio}`],
      ["Required T₁ / T₂", `${t1Required.toFixed(2)} / ${t2Required.toFixed(2)}`, `Total = ${totalPersonTime.toFixed(2)}`],
      ["Expected Events E₁ / E₂", `${expectedEvents1.toFixed(1)} / ${expectedEvents2.toFixed(1)}`, `Sum = ${(expectedEvents1 + expectedEvents2).toFixed(1)}`],
      ["Achieved Power", `${(achievedPower * 100).toFixed(2)}%`, t1Given ? `At T₁ = ${t1Given}` : "At required T₁"],
    ],
  };

  return finiteOk({
    ok: true,
    lambda1,
    lambda2,
    rateRatio,
    allocationRatio,
    alpha,
    targetPower,
    t1Required,
    t2Required,
    totalPersonTime,
    expectedEvents1,
    expectedEvents2,
    achievedPower,
    tableData,
  });
}
