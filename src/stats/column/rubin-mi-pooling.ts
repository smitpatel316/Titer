// Rubin's rules for pooling multiply-imputed estimates: pooled
// estimate, within/between/total variance, Rubin degrees of
// freedom, fraction of missing information and t CI (Roadmap S2-231).
import type { TableData } from "../../store/types";
import { centralTQuantile } from "../distributions";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface Imputation { estimate: number; se: number }

export function parseImputationText(raw: string): Result<{ imputations: Imputation[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const imputations: Imputation[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,;\t\s]+/).filter(Boolean);
    if (parts.length !== 2) return { ok: false, error: `Row ${i + 1} must be: estimate, standard error.` };
    if (parts.some((t) => /^[+-]?(nan|inf(inity)?)$/i.test(t) || !Number.isFinite(Number(t)))) {
      if (i === 0 && parts.every((t) => /^[a-z]/i.test(t) && !/^[+-]?(nan|inf(inity)?)$/i.test(t))) continue;
      return { ok: false, error: `Row ${i + 1} contains an invalid value.` };
    }
    imputations.push({ estimate: Number(parts[0]), se: Number(parts[1]) });
  }
  if (imputations.length < 2) return { ok: false, error: "Provide at least 2 imputations." };
  return { ok: true, imputations };
}

export interface RubinResult {
  m: number;
  pooled: number;
  within: number;
  between: number;
  totalVar: number;
  se: number;
  df: number;
  fmi: number;
  ciLo: number;
  ciHi: number;
  tableData: TableData;
}

export function computeRubinPooling(input: { imputations: Imputation[] }): Result<RubinResult> {
  const imps = input?.imputations;
  if (!Array.isArray(imps) || imps.length < 2) return { ok: false, error: "Provide at least 2 imputations." };
  if (imps.length > 50000) return { ok: false, error: "At most 50000 imputations are supported." };
  if (imps.some((x) => !Number.isFinite(x?.estimate) || !Number.isFinite(x?.se) || x.se < 0)) {
    return { ok: false, error: "Estimates must be finite and SEs non-negative." };
  }
  const m = imps.length;
  const pooled = imps.reduce((a, x) => a + x.estimate, 0) / m;
  const within = imps.reduce((a, x) => a + x.se * x.se, 0) / m;
  const between = imps.reduce((a, x) => a + (x.estimate - pooled) ** 2, 0) / (m - 1);
  const totalVar = within + (1 + 1 / m) * between;
  if (!(totalVar > 0)) return { ok: false, error: "Total variance is zero; check SEs and estimates." };
  const se = Math.sqrt(totalVar);
  const df = between > 0
    ? (m - 1) * (1 + within / ((1 + 1 / m) * between)) ** 2
    : Infinity;
  const fmi = ((1 + 1 / m) * between) / totalVar;
  const crit = Number.isFinite(df) ? centralTQuantile(0.975, df) : 1.959963984540054;
  const ciLo = pooled - crit * se;
  const ciHi = pooled + crit * se;
  if (![pooled, se, fmi, ciLo, ciHi].every(Number.isFinite)) {
    return { ok: false, error: "Result is not finite; check input magnitudes." };
  }
  const tableData: TableData = {
    columns: ["Rubin multiple-imputation pooling", "Value"],
    rows: [
      ["Imputations", String(m)],
      ["Pooled estimate (SE)", `${pooled.toPrecision(5)} (${se.toPrecision(4)})`],
      ["95% CI", `${ciLo.toPrecision(5)} to ${ciHi.toPrecision(5)} (df ${Number.isFinite(df) ? df.toFixed(1) : "inf"})`],
      ["Within / between variance", `${within.toPrecision(4)} / ${between.toPrecision(4)}`],
      ["Fraction missing information", fmi.toFixed(3)],
    ],
  };
  return { ok: true, m, pooled, within, between, totalVar, se, df, fmi, ciLo, ciHi, tableData };
}
