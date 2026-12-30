// Clinical total-error budget allocator (Roadmap S2-346).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface Ep20BudgetResult {
  totalErrorPct: number;
  remainingMarginPct: number;
  sigmaMetric: number;
  verdict: "Pass (Within TEa)" | "Fail (Exceeds TEa)";
  tableData: TableData;
}

export function computeClsiEp20ErrorBudget(input: {
  teaPct: number;
  cvPct: number;
  biasPct: number;
  preAnalyticPct?: number;
}): Result<Ep20BudgetResult> {
  const teaPct = input?.teaPct;
  const cvPct = input?.cvPct;
  const biasPct = input?.biasPct;
  const preAnalyticPct = input?.preAnalyticPct ?? 0;
  if (
    ![teaPct, cvPct, biasPct, preAnalyticPct].every(Number.isFinite) ||
    teaPct <= 0 || cvPct <= 0 || preAnalyticPct < 0
  ) {
    return { ok: false, error: "Require TEa > 0, CV > 0, finite bias, and pre-analytic allowance >= 0." };
  }
  const absBias = Math.abs(biasPct);
  const totalErrorPct = absBias + 1.65 * cvPct + preAnalyticPct;
  const remainingMarginPct = teaPct - totalErrorPct;
  const sigmaMetric = (teaPct - absBias) / cvPct;
  const verdict: Ep20BudgetResult["verdict"] = remainingMarginPct >= 0 ? "Pass (Within TEa)" : "Fail (Exceeds TEa)";

  const tableData: TableData = {
    columns: ["EP20 Error Budget Metric", "Value", "Notes"],
    rows: [
      ["Total Error (TE)", `${totalErrorPct.toFixed(2)}%`, `|B|=${absBias.toFixed(2)}%, 1.65·CV=${(1.65 * cvPct).toFixed(2)}%, pre=${preAnalyticPct.toFixed(2)}%`],
      ["Remaining Margin (TEa - TE)", `${remainingMarginPct.toFixed(2)}%`, `TEa=${teaPct.toFixed(2)}%`],
      ["Sigma Metric / Verdict", `${sigmaMetric.toFixed(2)}σ · ${verdict}`, "Analytical (TEa - |B|) / CV"],
    ],
  };
  return finiteOk({ ok: true, totalErrorPct, remainingMarginPct, sigmaMetric, verdict, tableData });
}
