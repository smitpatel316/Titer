// CLSI EP24 clinical decision cutoff utility metrics (Roadmap S2-294).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface Ep24CutoffResult {
  sensitivity: number;
  specificity: number;
  youdenJ: number;
  ppv: number;
  npv: number;
  lrPos: number;
  lrNeg: number;
  accuracy: number;
  f1: number;
  tableData: TableData;
}

export function computeClsiEp24CutoffUtility(input: {
  tp: number;
  fp: number;
  fn: number;
  tn: number;
}): Result<Ep24CutoffResult> {
  const { tp, fp, fn, tn } = input ?? {};
  if ([tp, fp, fn, tn].some((v) => !Number.isInteger(v) || v < 0)) {
    return { ok: false, error: "Counts TP, FP, FN, TN must be non-negative integers." };
  }
  const diseased = tp + fn;
  const nonDiseased = fp + tn;
  if (diseased <= 0 || nonDiseased <= 0) {
    return { ok: false, error: "Require at least 1 diseased (TP+FN) and 1 non-diseased (FP+TN) case." };
  }
  const sensitivity = tp / diseased;
  const specificity = tn / nonDiseased;
  const youdenJ = sensitivity + specificity - 1;
  const ppv = tp + fp > 0 ? tp / (tp + fp) : NaN;
  const npv = tn + fn > 0 ? tn / (tn + fn) : NaN;
  const lrPos = 1 - specificity > 0 ? sensitivity / (1 - specificity) : Infinity;
  const lrNeg = specificity > 0 ? (1 - sensitivity) / specificity : Infinity;
  const accuracy = (tp + tn) / (diseased + nonDiseased);
  const f1 = 2 * tp + fp + fn > 0 ? (2 * tp) / (2 * tp + fp + fn) : 0;

  const fmtPct = (v: number) => (Number.isFinite(v) ? `${(v * 100).toFixed(2)}%` : "n/a");
  const fmtNum = (v: number) => (Number.isFinite(v) ? v.toFixed(3) : "∞");

  const tableData: TableData = {
    columns: ["EP24 Cutoff Metric", "Value", "Note"],
    rows: [
      ["Sensitivity / Specificity", `${fmtPct(sensitivity)} / ${fmtPct(specificity)}`, `Youden J = ${youdenJ.toFixed(4)}`],
      ["PPV / NPV", `${fmtPct(ppv)} / ${fmtPct(npv)}`, `Total N = ${diseased + nonDiseased}`],
      ["LR+ / LR−", `${fmtNum(lrPos)} / ${fmtNum(lrNeg)}`, "Likelihood ratios"],
      ["Accuracy / F1 Score", `${fmtPct(accuracy)} / ${f1.toFixed(4)}`, `TP=${tp}, FP=${fp}, FN=${fn}, TN=${tn}`],
    ],
  };

  return { ok: true, sensitivity, specificity, youdenJ, ppv, npv, lrPos, lrNeg, accuracy, f1, tableData };
}
