// Two-sample continuous non-inferiority sample size & power (Roadmap S2-285).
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

export interface NonInfMeansResult {
  n1: number;
  n2: number;
  nTotal: number;
  achievedPower: number;
  effectMargin: number;
  alpha: number;
  targetPower: number;
  tableData: TableData;
}

export function computePowerNoninferiorityMeans(input: {
  sd: number;
  marginDelta: number;
  trueDiff?: number;
  allocationRatio?: number;
  alpha?: number;
  power?: number;
  n1Given?: number;
}): Result<NonInfMeansResult> {
  const sd = input?.sd;
  const marginDelta = input?.marginDelta;
  const trueDiff = input?.trueDiff ?? 0;
  const allocationRatio = input?.allocationRatio ?? 1;
  const alpha = input?.alpha ?? 0.025; // one-sided
  const targetPower = input?.power ?? 0.8;
  const n1Given = input?.n1Given;

  if (!Number.isFinite(sd) || sd <= 0 || !Number.isFinite(marginDelta) || marginDelta <= 0) {
    return { ok: false, error: "SD and non-inferiority margin Δ must be finite and > 0." };
  }
  const effectMargin = trueDiff + marginDelta;
  if (!Number.isFinite(trueDiff) || !Number.isFinite(effectMargin) || effectMargin <= 0) {
    return { ok: false, error: "Require true difference + margin Δ > 0 under H₁." };
  }
  if (!Number.isFinite(allocationRatio) || allocationRatio <= 0) {
    return { ok: false, error: "Allocation ratio k = n₂/n₁ must be > 0." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 0.5) {
    return { ok: false, error: "One-sided α must lie strictly in (0, 0.5)." };
  }
  if (!Number.isFinite(targetPower) || targetPower <= 0 || targetPower >= 1) {
    return { ok: false, error: "Target power must lie strictly in (0, 1)." };
  }
  if (n1Given !== undefined && (!Number.isInteger(n1Given) || n1Given < 2)) {
    return { ok: false, error: "Given n₁ must be an integer >= 2 when provided." };
  }

  const zAlpha = normalQuantile(1 - alpha);
  const zBeta = normalQuantile(targetPower);
  const factor = 1 + 1 / allocationRatio;
  // (sd/effect)^2, not sd^2/effect^2: the squares over/underflow for
  // extreme-but-finite scales. Floor at 2/group (variance estimation).
  const ratio = sd / effectMargin;
  const n1 = Math.max(2, Math.ceil(Math.pow(zAlpha + zBeta, 2) * ratio * ratio * factor));
  const n2 = Math.max(2, Math.ceil(allocationRatio * n1));
  const nTotal = n1 + n2;
  const n1Eval = n1Given ?? n1;
  const n2Eval = n1Given ? Math.ceil(allocationRatio * n1Given) : n2;
  const seEval = sd * Math.sqrt(1 / n1Eval + 1 / n2Eval);
  const achievedPower = normalCdf(effectMargin / seEval - zAlpha);
  if (![zAlpha, zBeta, n1, n2, nTotal, achievedPower].every(Number.isFinite)) {
    return { ok: false, error: "Sample size/power overflowed or alpha/power is too extreme to represent." };
  }

  const tableData: TableData = {
    columns: ["Non-Inferiority Means Power", "Value", "Note"],
    rows: [
      ["Margin Δ / True Diff", `${marginDelta} / ${trueDiff}`, `Δ + δ = ${effectMargin.toFixed(3)}`],
      ["Common SD / Ratio k", `${sd} / ${allocationRatio}`, `α = ${alpha} (one-sided)`],
      ["Required n₁ / n₂", `${n1} / ${n2}`, `Total N = ${nTotal}`],
      ["Target / Achieved Power", `${(targetPower * 100).toFixed(1)}% / ${(achievedPower * 100).toFixed(2)}%`, n1Given ? `At n₁=${n1Eval}` : "At required N"],
    ],
  };

  return finiteOk({ ok: true, n1, n2, nTotal, achievedPower, effectMargin, alpha, targetPower, tableData });
}
