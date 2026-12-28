// Lachin-Foulkes / Schoenfeld Survival Trial Sample Size with Uniform Accrual & Dropout (Roadmap S2-159).
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

function normInv(p: number): number {
  // Acklam rational approximation (accurate to ~1e-9)
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const plow = 0.02425;
  const phigh = 1 - plow;
  if (p < plow) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p <= phigh) {
    const q = p - 0.5;
    const r = q * q;
    return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) /
      (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  const q = Math.sqrt(-2 * Math.log(1 - p));
  return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
    ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
}

export type AccrualResult =
  | {
      ok: true;
      requiredEvents: number;
      lambdaControl: number;
      lambdaTreatment: number;
      pEventControl: number;
      pEventTreatment: number;
      pEventOverall: number;
      nControl: number;
      nTreatment: number;
      totalN: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeLachinFoulkesAccrual(input: {
  medianControl: number;
  hazardRatio: number;
  accrualMonths: number;
  followUpMonths: number;
  alpha?: number;
  power?: number;
  allocationRatio?: number;
  dropoutRatePerMonth?: number;
}): AccrualResult {
  const {
    medianControl,
    hazardRatio,
    accrualMonths,
    followUpMonths,
    alpha = 0.05,
    power = 0.8,
    allocationRatio = 1,
    dropoutRatePerMonth = 0,
  } = input;

  if (![medianControl, hazardRatio, accrualMonths, followUpMonths, alpha, power, allocationRatio, dropoutRatePerMonth].every(Number.isFinite)) {
    return { ok: false, error: "All survival accrual inputs must be finite numbers." };
  }
  if (medianControl <= 0 || hazardRatio <= 0 || hazardRatio === 1) {
    return { ok: false, error: "medianControl must be > 0 and hazardRatio must be > 0 and != 1." };
  }
  if (accrualMonths <= 0 || followUpMonths < 0 || allocationRatio <= 0 || dropoutRatePerMonth < 0) {
    return { ok: false, error: "Accrual > 0, follow-up >= 0, allocation > 0, dropout >= 0 required." };
  }
  if (alpha <= 0 || alpha >= 0.5 || power <= 0.5 || power >= 0.999) {
    return { ok: false, error: "alpha must be in (0, 0.5) and power in (0.5, 0.999)." };
  }

  // Schoenfeld exact events
  const zAlpha = normInv(1 - alpha / 2);
  const zBeta = normInv(power);
  const pTrt = allocationRatio / (1 + allocationRatio);
  const pCtrl = 1 - pTrt;
  const requiredEvents = Math.ceil(((zAlpha + zBeta) ** 2) / (pCtrl * pTrt * Math.log(hazardRatio) ** 2));

  const lambdaControl = Math.LN2 / medianControl;
  const lambdaTreatment = hazardRatio * lambdaControl;

  const pEvent = (lam: number) => {
    const tot = lam + dropoutRatePerMonth;
    const avgSurv =
      (Math.exp(-tot * followUpMonths) - Math.exp(-tot * (accrualMonths + followUpMonths))) /
      (tot * accrualMonths);
    return (lam / tot) * (1 - avgSurv);
  };

  const pEventControl = pEvent(lambdaControl);
  const pEventTreatment = pEvent(lambdaTreatment);
  const pEventOverall = pCtrl * pEventControl + pTrt * pEventTreatment;

  const rawTotal = requiredEvents / pEventOverall;
  const nControl = Math.ceil(rawTotal * pCtrl);
  const nTreatment = Math.ceil(rawTotal * pTrt);
  const totalN = nControl + nTreatment;
  if (![requiredEvents, pEventOverall, nControl, nTreatment, totalN].every(Number.isFinite) || !(pEventOverall > 0))
    return { ok: false, error: "Required events/sample size overflowed (hazard ratio too close to 1 or event probability too small)." };

  return {
    ok: true,
    requiredEvents,
    lambdaControl,
    lambdaTreatment,
    pEventControl,
    pEventTreatment,
    pEventOverall,
    nControl,
    nTreatment,
    totalN,
    tableData: {
      columns: ["Metric", "Value", "Note"],
      rows: [
        ["Required Events (D)", String(requiredEvents), `HR = ${hazardRatio.toFixed(2)}, α = ${alpha}, power = ${(power * 100).toFixed(0)}%`],
        ["P(Event) Control / Trt", `${(pEventControl * 100).toFixed(1)}% / ${(pEventTreatment * 100).toFixed(1)}%`, `Overall ${(pEventOverall * 100).toFixed(1)}%`],
        ["Control / Treatment N", `${nControl} / ${nTreatment}`, `Ratio 1:${allocationRatio}`],
        ["Total Required N", String(totalN), `${accrualMonths}m accrual + ${followUpMonths}m follow-up`],
      ],
    },
  };
}
