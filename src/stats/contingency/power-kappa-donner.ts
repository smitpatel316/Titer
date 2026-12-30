// Cantor/Donner binary two-rater Cohen's kappa sample size (Roadmap S2-303).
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

function asymptoticKappaVarFactor(k: number, pi: number): number {
  // Fleiss, Levin & Paik Eq. 18.17 exact closed form for symmetric binary marginals
  const a = 2 * pi * (1 - pi);
  return (1 - k) * ((1 - k) * (1 - 2 * k) + (k * (2 - k)) / a);
}

export interface PowerKappaDonnerResult {
  nRequired: number;
  qNull: number;
  qAlt: number;
  seNull: number;
  seAlt: number;
  tableData: TableData;
}

export function computePowerKappaDonner(input: {
  kappa0: number;
  kappa1: number;
  prevalence?: number;
  alpha?: number;
  power?: number;
  twoSided?: boolean;
}): Result<PowerKappaDonnerResult> {
  const kappa0 = input?.kappa0;
  const kappa1 = input?.kappa1;
  const prevalence = input?.prevalence ?? 0.5;
  const alpha = input?.alpha ?? 0.05;
  const power = input?.power ?? 0.8;
  const twoSided = input?.twoSided ?? true;

  if (!Number.isFinite(kappa0) || !Number.isFinite(kappa1) || kappa0 < 0 || kappa1 >= 1 || kappa1 <= kappa0) {
    return { ok: false, error: "Require 0 <= κ₀ < κ₁ < 1." };
  }
  if (!Number.isFinite(prevalence) || prevalence <= 0.01 || prevalence >= 0.99) {
    return { ok: false, error: "Prevalence π must lie in (0.01, 0.99)." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 0.5) {
    return { ok: false, error: "Significance level α must lie in (0, 0.5)." };
  }
  if (!Number.isFinite(power) || power <= 0.5 || power >= 0.9999) {
    return { ok: false, error: "Target power must lie in (0.5, 0.9999)." };
  }

  const qNull = asymptoticKappaVarFactor(kappa0, prevalence);
  const qAlt = asymptoticKappaVarFactor(kappa1, prevalence);
  if (!Number.isFinite(qNull) || !Number.isFinite(qAlt) || qNull <= 0 || qAlt <= 0) {
    return { ok: false, error: "Degenerate asymptotic kappa variance." };
  }
  const zAlpha = normalQuantile(twoSided ? 1 - alpha / 2 : 1 - alpha);
  const zBeta = normalQuantile(power);
  const delta = kappa1 - kappa0;
  const rawN = Math.pow((zAlpha * Math.sqrt(qNull) + zBeta * Math.sqrt(qAlt)) / delta, 2);
  if (!Number.isFinite(rawN) || rawN > 1e7) {
    return { ok: false, error: "Required sample size exceeds 10,000,000 subjects." };
  }
  const nRequired = Math.max(5, Math.ceil(rawN));
  const seNull = Math.sqrt(qNull / nRequired);
  const seAlt = Math.sqrt(qAlt / nRequired);

  const tableData: TableData = {
    columns: ["Kappa Power (Cantor/Donner)", "Value", "Note"],
    rows: [
      ["Required Subjects (N)", String(nRequired), `${twoSided ? "two-sided" : "one-sided"} α=${alpha}, power=${(power * 100).toFixed(1)}%`],
      ["Null κ₀ / Alt κ₁", `${kappa0.toFixed(3)} / ${kappa1.toFixed(3)}`, `π = ${prevalence.toFixed(3)}`],
      ["Variance Factors Q(κ₀) / Q(κ₁)", `${qNull.toFixed(4)} / ${qAlt.toFixed(4)}`, "Symmetric binary"],
      ["SE(κ₀) / SE(κ₁) at N", `${seNull.toFixed(4)} / ${seAlt.toFixed(4)}`, `Δκ = ${delta.toFixed(3)}`],
    ],
  };

  return finiteOk({ ok: true, nRequired, qNull, qAlt, seNull, seAlt, tableData });
}
