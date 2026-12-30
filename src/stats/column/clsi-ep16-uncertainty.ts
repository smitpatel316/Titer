// CLSI EP16 / biological-variability imprecision, bias & Six-Sigma metric (Roadmap S2-328).
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface ClsiEp16Result {
  desirableCvPct: number;
  desirableBiasPct: number;
  sigmaMetric: number;
  tier: string;
  tableData: TableData;
}

export function computeClsiEp16Uncertainty(input: {
  cvI: number;
  cvG: number;
  teaPct: number;
  measuredCv: number;
  measuredBiasPct: number;
}): Result<ClsiEp16Result> {
  const { cvI, cvG, teaPct, measuredCv, measuredBiasPct } = input ?? {};
  if (
    ![cvI, cvG, teaPct, measuredCv, measuredBiasPct].every(Number.isFinite) ||
    cvI <= 0 || cvG < 0 || teaPct <= 0 || measuredCv <= 0
  ) {
    return { ok: false, error: "Require cvI, TEa, and measured CV > 0, and cvG >= 0." };
  }
  const desirableCvPct = 0.5 * cvI;
  const desirableBiasPct = 0.25 * Math.sqrt(cvI * cvI + cvG * cvG);
  const sigmaMetric = (teaPct - Math.abs(measuredBiasPct)) / measuredCv;
  const tier =
    sigmaMetric >= 6
      ? "World-Class (≥6σ)"
      : sigmaMetric >= 5
        ? "Excellent (5–6σ)"
        : sigmaMetric >= 4
          ? "Good (4–5σ)"
          : sigmaMetric >= 3
            ? "Marginal (3–4σ)"
            : "Unacceptable (<3σ)";

  const tableData: TableData = {
    columns: ["CLSI EP16 / Six-Sigma Metric", "Value", "Reference"],
    rows: [
      ["Desirable CV / Bias", `${desirableCvPct.toFixed(2)}% / ±${desirableBiasPct.toFixed(2)}%`, "0.5·CVi / 0.25·√(CVi²+CVg²)"],
      ["Measured CV / Bias", `${measuredCv.toFixed(2)}% / ${measuredBiasPct.toFixed(2)}%`, `TEa = ${teaPct.toFixed(2)}%`],
      ["Six-Sigma Metric", `${sigmaMetric.toFixed(2)}σ`, "(TEa - |Bias|) / CV"],
      ["Quality Tier", tier, "Westgard scale"],
    ],
  };

  return finiteOk({ ok: true, desirableCvPct, desirableBiasPct, sigmaMetric, tier, tableData });
}
