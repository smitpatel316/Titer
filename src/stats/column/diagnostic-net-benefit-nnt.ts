// Screening NNS / Biopsy Burden & Clinical Threshold Utility Calculator (Roadmap S2-176).
import type { TableData } from "../../store/types";

export type Result<T> = { ok: true } & T | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface ScreeningNnsResult {
  truePosRate: number;
  falsePosRate: number;
  ppv: number;
  npv: number;
  nnsDetectOne: number;
  nndPerPosTest: number;
  falsePosPer1000: number;
  truePosPer1000: number;
  tableData: TableData;
}

export function computeScreeningNns(input: {
  prevalence: number;
  sensitivity: number;
  specificity: number;
}): Result<ScreeningNnsResult> {
  const { prevalence, sensitivity, specificity } = input ?? {};
  if (!Number.isFinite(prevalence) || prevalence <= 0 || prevalence >= 1) return { ok: false, error: "prevalence must be in (0, 1)." };
  if (!Number.isFinite(sensitivity) || sensitivity <= 0 || sensitivity > 1) return { ok: false, error: "sensitivity must be in (0, 1]." };
  if (!Number.isFinite(specificity) || specificity <= 0 || specificity > 1) return { ok: false, error: "specificity must be in (0, 1]." };

  const tp = prevalence * sensitivity;
  const fp = (1 - prevalence) * (1 - specificity);
  const fn = prevalence * (1 - sensitivity);
  const tn = (1 - prevalence) * specificity;
  const ppv = tp / (tp + fp);
  const npv = tn / (tn + fn);
  const nnsDetectOne = 1 / tp;
  const nndPerPosTest = 1 / ppv;
  const tableData: TableData = {
    columns: ["Metric", "Value"],
    rows: [
      ["PPV / NPV", `${(ppv * 100).toFixed(2)}% / ${(npv * 100).toFixed(2)}%`],
      ["NNS (to detect 1 true case)", nnsDetectOne.toFixed(1)],
      ["NND (workups per true case)", nndPerPosTest.toFixed(2)],
      ["True positives per 1,000", (tp * 1000).toFixed(1)],
      ["False positives per 1,000", (fp * 1000).toFixed(1)],
    ],
  };
  return {
    ok: true, truePosRate: tp, falsePosRate: fp, ppv, npv,
    nnsDetectOne, nndPerPosTest, falsePosPer1000: fp * 1000, truePosPer1000: tp * 1000, tableData,
  };
}

export interface ThresholdUtilityResult {
  netBenefitModel: number;
  netBenefitTreatAll: number;
  netBenefitTreatNone: number;
  deltaNbVsAll: number;
  deltaNbVsNone: number;
  interventionsAvoidedPer100: number;
  harmBenefitOdds: number;
  tableData: TableData;
}

export function computeThresholdUtility(input: {
  prevalence: number;
  sensitivity: number;
  specificity: number;
  thresholdProb: number;
}): Result<ThresholdUtilityResult> {
  const { prevalence, sensitivity, specificity, thresholdProb } = input ?? {};
  if (!Number.isFinite(prevalence) || prevalence <= 0 || prevalence >= 1) return { ok: false, error: "prevalence must be in (0, 1)." };
  if (!Number.isFinite(sensitivity) || sensitivity <= 0 || sensitivity > 1) return { ok: false, error: "sensitivity must be in (0, 1]." };
  if (!Number.isFinite(specificity) || specificity <= 0 || specificity > 1) return { ok: false, error: "specificity must be in (0, 1]." };
  if (!Number.isFinite(thresholdProb) || thresholdProb <= 0 || thresholdProb >= 1) return { ok: false, error: "thresholdProb must be in (0, 1)." };

  const harmBenefitOdds = thresholdProb / (1 - thresholdProb);
  const tp = prevalence * sensitivity;
  const fp = (1 - prevalence) * (1 - specificity);
  const netBenefitModel = tp - fp * harmBenefitOdds;
  const netBenefitTreatAll = prevalence - (1 - prevalence) * harmBenefitOdds;
  const netBenefitTreatNone = 0;
  const deltaNbVsAll = netBenefitModel - netBenefitTreatAll;
  const deltaNbVsNone = netBenefitModel;
  const interventionsAvoidedPer100 = (deltaNbVsAll / harmBenefitOdds) * 100;
  const tableData: TableData = {
    columns: ["Metric", "Value"],
    rows: [
      ["Net Benefit (model)", netBenefitModel.toFixed(4)],
      ["Net Benefit (treat all)", netBenefitTreatAll.toFixed(4)],
      ["Net interventions avoided / 100", interventionsAvoidedPer100.toFixed(1)],
      ["Harm:Benefit exchange odds", `1 : ${(1 / harmBenefitOdds).toFixed(2)}`],
    ],
  };
  return {
    ok: true, netBenefitModel, netBenefitTreatAll, netBenefitTreatNone,
    deltaNbVsAll, deltaNbVsNone, interventionsAvoidedPer100, harmBenefitOdds, tableData,
  };
}
