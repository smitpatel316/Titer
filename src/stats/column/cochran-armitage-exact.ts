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
  let N = 0, R = 0, S = 0, sumS = 0, sumS2 = 0, sumSR = 0;
  for (const r of rows) {
    if (!r || !Number.isFinite(r.score) || !Number.isInteger(r.cases) || !Number.isInteger(r.controls) || r.cases < 0 || r.controls < 0) {
      return { ok: false, error: "Each row requires finite score and non-negative integer counts." };
    }
    const ni = r.cases + r.controls;
    N += ni; R += r.cases; S += r.controls;
    sumS += ni * r.score; sumS2 += ni * r.score * r.score; sumSR += r.cases * r.score;
  }
  if (N === 0 || R === 0 || S === 0) return { ok: false, error: "Require positive total cases and controls." };
  const denomTerm = N * sumS2 - sumS * sumS;
  if (!Number.isFinite(denomTerm) || denomTerm <= 0) return { ok: false, error: "Ordered scores have zero variance." };
  const num = N * sumSR - R * sumS;
  const varNum = (R * S * denomTerm) / N;
  const zStat = num / Math.sqrt(varNum);
  const chi2 = zStat * zStat;
  const pValue = Math.min(1, Math.max(0, erfcApprox(Math.abs(zStat) / Math.SQRT2)));
  const eventRate = R / N;
  const tableData: TableData = {
    columns: ["Cochran-Armitage Trend", "Value", "Notes"],
    rows: [
      ["Levels (k) / Total N", `${rows.length} / ${N}`, `Cases=${R}, Rate=${(eventRate * 100).toFixed(1)}%`],
      ["Z / χ² (df=1)", `${zStat.toFixed(4)} / ${chi2.toFixed(4)}`, "Linear score trend"],
      ["Two-sided p-value", pValue.toExponential(3), pValue < 0.05 ? "Reject H0 (trend)" : "No significant trend"],
    ],
  };
  return finiteOk({ ok: true, zStat, chi2, pValue, eventRate, tableData });
}
