// Cochran–Armitage trend test for ordered 2xk tables (Roadmap S2-353).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export interface TrendRow { score: number; cases: number; controls: number; }

function erfcApprox(x: number): number {
  const z = Math.abs(x); const t = 1 / (1 + 0.5 * z);
  const r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return x >= 0 ? r : 2 - r;
}

export function parseCochranArmitageText(raw: string): Result<{ rows: TrendRow[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 3) return { ok: false, error: "Enter at least 3 ordered rows: score cases controls." };
  const rows: TrendRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\s,;]+/).filter(Boolean);
    if (parts.length !== 3) return { ok: false, error: `Row ${i + 1}: expected score cases controls.` };
    const score = Number(parts[0]), cases = Number(parts[1]), controls = Number(parts[2]);
    if (!Number.isFinite(score) || !Number.isInteger(cases) || !Number.isInteger(controls) || cases < 0 || controls < 0) {
      return { ok: false, error: `Row ${i + 1}: invalid score or non-negative integer counts.` };
    }
    rows.push({ score, cases, controls });
  }
  return { ok: true, rows };
}

export function computeCochranArmitageExact(input: { rows: TrendRow[] }): Result<{
  zStat: number; chi2: number; pValue: number; eventRate: number; tableData: TableData;
}> {
  const rows = input?.rows;
  if (!Array.isArray(rows) || rows.length < 3) return { ok: false, error: "Provide at least 3 ordered rows." };
  for (const r of rows) {
    if (!r || !Number.isFinite(r.score) || !Number.isInteger(r.cases) || !Number.isInteger(r.controls) || r.cases < 0 || r.controls < 0) {
      return { ok: false, error: "Each row requires finite score and non-negative integer counts." };
    }
  }
  // Z is invariant under affine score transforms; centering/scaling the
  // scores (and working in proportions) keeps huge or shifted scores
  // from overflowing/cancelling into a false "zero variance".
  const s0 = rows[0].score;
  const sScale = rows.reduce((m, r) => Math.max(m, Math.abs(r.score - s0)), 0);
  if (sScale <= 0) return { ok: false, error: "Ordered scores have zero variance." };
  let N = 0, R = 0, S = 0;
  for (const r of rows) { N += r.cases + r.controls; R += r.cases; S += r.controls; }
  if (N === 0 || R === 0 || S === 0) return { ok: false, error: "Require positive total cases and controls." };
  const p = R / N;
  let swMean = 0;
  for (const r of rows) swMean += ((r.cases + r.controls) / N) * ((r.score - s0) / sScale);
  let aTerm = 0, varW = 0;
  for (const r of rows) {
    const ni = r.cases + r.controls;
    if (ni === 0) continue;
    const w = ni / N, ds = (r.score - s0) / sScale - swMean;
    aTerm += w * ds * (r.cases / ni - p);
    varW += w * ds * ds;
  }
  if (!(varW > 0)) return { ok: false, error: "Ordered scores have zero variance." };
  const zStat = (Math.sqrt(N) * aTerm) / Math.sqrt(p * (1 - p) * varW);
  const chi2 = zStat * zStat;
  const pValue = Math.min(1, Math.max(0, erfcApprox(Math.abs(zStat) / Math.SQRT2)));
  const eventRate = R / N;
  const tableData: TableData = {
    columns: ["Cochran-Armitage Trend", "Value", "Notes"],
    rows: [
      ["Levels (k) / Total N", `${rows.length} / ${N}`, `Cases=${R}, Rate=${(eventRate * 100).toFixed(1)}%`],
      ["Z / χ² (df=1)", `${zStat.toFixed(4)} / ${chi2.toFixed(4)}`, "Linear score trend"],
      ["Two-sided p-value", pValue.toExponential(3), `${pValue < 0.05 ? "Reject H0 (trend)" : "No significant trend"} (asymptotic normal approx.)`],
    ],
  };
  return finiteOk({ ok: true, zStat, chi2, pValue, eventRate, tableData });
}
