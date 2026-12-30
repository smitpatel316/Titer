// CLSI EP24 clinical decision cutoff utility metrics (Roadmap S2-294).
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";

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
  ppv: number | null;
  npv: number | null;
  lrPos: number | null;
  lrNeg: number | null;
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
  if ([tp, fp, fn, tn].some((v) => !Number.isSafeInteger(v) || v < 0)) {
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
  const ppv = tp + fp > 0 ? tp / (tp + fp) : null;
  const npv = tn + fn > 0 ? tn / (tn + fn) : null;
  // Count form: LR+ is 0/0 (undefined) when TP=FP=0; LR- is 0/0 when
  // FN=TN=0. Undefined and truly-infinite (nonzero numerator, zero
  // denominator) both surface as null fields; the table distinguishes
  // "n/a" from "∞" so no NaN/Infinity is ever reported as a result.
  const lrPos = fp > 0 ? tp / diseased / (fp / nonDiseased) : null;
  const lrNeg = tn > 0 ? fn / diseased / (tn / nonDiseased) : null;
  const lrPosText = lrPos !== null ? lrPos.toFixed(3) : tp > 0 ? "∞" : "n/a";
  const lrNegText = lrNeg !== null ? lrNeg.toFixed(3) : fn > 0 ? "∞" : "n/a";
  const accuracy = (tp + tn) / (diseased + nonDiseased);
  const f1 = 2 * tp + fp + fn > 0 ? (2 * tp) / (2 * tp + fp + fn) : 0;

  const fmtPct = (v: number | null) => (v !== null ? `${(v * 100).toFixed(2)}%` : "n/a");

  const tableData: TableData = {
    columns: ["EP24 Cutoff Metric", "Value", "Note"],
    rows: [
      ["Sensitivity / Specificity", `${fmtPct(sensitivity)} / ${fmtPct(specificity)}`, `Youden J = ${youdenJ.toFixed(4)}`],
      ["PPV / NPV", `${fmtPct(ppv)} / ${fmtPct(npv)}`, `Total N = ${diseased + nonDiseased}`],
      ["LR+ / LR−", `${lrPosText} / ${lrNegText}`, "Likelihood ratios"],
      ["Accuracy / F1 Score", `${fmtPct(accuracy)} / ${f1.toFixed(4)}`, `TP=${tp}, FP=${fp}, FN=${fn}, TN=${tn}`],
    ],
  };

  return finiteOk({ ok: true, sensitivity, specificity, youdenJ, ppv, npv, lrPos, lrNeg, accuracy, f1, tableData });
}
