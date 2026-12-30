// Buderer (1996) diagnostic study sample size for sensitivity & specificity (Roadmap S2-291).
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

export interface DiagnosticPowerResult {
  nDiseased: number;
  nTotalSens: number;
  nNonDiseased: number;
  nTotalSpec: number;
  nRequired: number;
  limitingMetric: string;
  tableData: TableData;
}

export function computePowerDiagnosticSensSpec(input: {
  sens: number;
  spec: number;
  prevalence: number;
  halfWidth?: number;
  alpha?: number;
}): Result<DiagnosticPowerResult> {
  const sens = input?.sens;
  const spec = input?.spec;
  const prevalence = input?.prevalence;
  const halfWidth = input?.halfWidth ?? 0.05;
  const alpha = input?.alpha ?? 0.05;

  if (!Number.isFinite(sens) || sens <= 0 || sens >= 1 || !Number.isFinite(spec) || spec <= 0 || spec >= 1) {
    return { ok: false, error: "Expected sensitivity and specificity must lie strictly in (0, 1)." };
  }
  if (!Number.isFinite(prevalence) || prevalence <= 0 || prevalence >= 1) {
    return { ok: false, error: "Disease prevalence must lie strictly in (0, 1)." };
  }
  if (!Number.isFinite(halfWidth) || halfWidth <= 0 || halfWidth >= 0.5) {
    return { ok: false, error: "CI half-width must lie strictly in (0, 0.5)." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Two-sided α must lie strictly in (0, 1)." };
  }

  const z = normalQuantile(1 - alpha / 2);
  const nDiseased = Math.ceil((z * z * sens * (1 - sens)) / (halfWidth * halfWidth));
  const nTotalSens = Math.ceil(nDiseased / prevalence);
  const nNonDiseased = Math.ceil((z * z * spec * (1 - spec)) / (halfWidth * halfWidth));
  const nTotalSpec = Math.ceil(nNonDiseased / (1 - prevalence));
  if (![z, nDiseased, nTotalSens, nNonDiseased, nTotalSpec].every(Number.isFinite)) {
    return { ok: false, error: "Sample size is not finite (alpha/half-width/prevalence too extreme)." };
  }
  const nRequired = Math.max(nTotalSens, nTotalSpec);
  const limitingMetric = nTotalSens >= nTotalSpec ? "Sensitivity" : "Specificity";

  const tableData: TableData = {
    columns: ["Buderer Diagnostic Sample Size", "Value", "Note"],
    rows: [
      ["Sensitivity / Specificity", `${(sens * 100).toFixed(1)}% / ${(spec * 100).toFixed(1)}%`, `Prev = ${(prevalence * 100).toFixed(1)}%`],
      ["CI Half-Width / α", `±${(halfWidth * 100).toFixed(1)}% / ${alpha}`, `z = ${z.toFixed(3)}`],
      ["For Sensitivity (diseased / total)", `${nDiseased} / ${nTotalSens}`, "n_D / prev"],
      ["For Specificity (controls / total)", `${nNonDiseased} / ${nTotalSpec}`, "n_ND / (1 − prev)"],
      ["Total Study N Required", `${nRequired}`, `Driven by ${limitingMetric}`],
    ],
  };

  return finiteOk({ ok: true, nDiseased, nTotalSens, nNonDiseased, nTotalSpec, nRequired, limitingMetric, tableData });
}
