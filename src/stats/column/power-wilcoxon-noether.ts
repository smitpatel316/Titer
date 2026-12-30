// Noether (1987) distribution-free Mann-Whitney sample size (Roadmap S2-301).
import type { TableData } from "../../store/types";
import { normalQuantile } from "../distributions";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface PowerWilcoxonNoetherResult {
  n1: number;
  n2: number;
  nTotal: number;
  rawTotal: number;
  pSuperiority: number;
  tableData: TableData;
}

export function computePowerWilcoxonNoether(input: {
  pSuperiority: number; // P(X > Y) != 0.5
  ratio?: number; // n2 / n1
  alpha?: number;
  power?: number;
  twoSided?: boolean;
}): Result<PowerWilcoxonNoetherResult> {
  const p = input?.pSuperiority;
  const ratio = input?.ratio ?? 1;
  const alpha = input?.alpha ?? 0.05;
  const power = input?.power ?? 0.8;
  const twoSided = input?.twoSided ?? true;

  if (!Number.isFinite(p) || p <= 0 || p >= 1 || Math.abs(p - 0.5) < 1e-4) {
    return { ok: false, error: "Stochastic superiority P(X>Y) must lie in (0, 1) and differ from 0.5." };
  }
  if (!Number.isFinite(ratio) || ratio <= 0 || ratio > 100) {
    return { ok: false, error: "Allocation ratio (n2 / n1) must lie in (0, 100]." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 0.5) {
    return { ok: false, error: "Significance level α must lie in (0, 0.5)." };
  }
  if (!Number.isFinite(power) || power <= 0.5 || power >= 0.9999) {
    return { ok: false, error: "Target power must lie in (0.5, 0.9999)." };
  }

  const zAlpha = normalQuantile(twoSided ? 1 - alpha / 2 : 1 - alpha);
  const zBeta = normalQuantile(power);
  const c = 1 / (1 + ratio);
  const delta = p - 0.5;
  const rawTotal = ((zAlpha + zBeta) * (zAlpha + zBeta)) / (12 * c * (1 - c) * delta * delta);
  if (!Number.isFinite(rawTotal) || rawTotal > 1e7) {
    return { ok: false, error: "Required sample size exceeds 10,000,000." };
  }
  const n1 = Math.max(4, Math.ceil(c * rawTotal));
  const n2 = Math.max(4, Math.ceil(ratio * n1));
  const nTotal = n1 + n2;

  const tableData: TableData = {
    columns: ["Noether Wilcoxon Sample Size", "Value", "Note"],
    rows: [
      ["Group 1 / Group 2 (n₁ / n₂)", `${n1} / ${n2}`, `ratio = ${ratio}`],
      ["Total Sample Size (N)", String(nTotal), `unrounded = ${rawTotal.toFixed(1)}`],
      ["Target P(X > Y)", p.toFixed(4), `|P − 0.5| = ${Math.abs(delta).toFixed(4)}`],
      ["Design", `${twoSided ? "two-sided" : "one-sided"} α=${alpha}`, `power = ${(power * 100).toFixed(1)}%`],
    ],
  };

  return finiteOk({ ok: true, n1, n2, nTotal, rawTotal, pSuperiority: p, tableData });
}
