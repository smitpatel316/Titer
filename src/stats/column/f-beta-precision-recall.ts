// Generalized F_beta Score, F_1, Precision, Recall, Specificity & Binary FM (Roadmap S2-514).
// Reference: van Rijsbergen (1979), Information Retrieval, 2nd ed.
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

export interface FBetaInput {
  tp: number;
  fp: number;
  fn: number;
  tn: number;
  beta: number;
}

export interface FBetaResult {
  tp: number;
  fp: number;
  fn: number;
  tn: number;
  beta: number;
  precision: number | null;
  recall: number | null;
  specificity: number | null;
  fBeta: number;
  f1: number;
  fmBinary: number;
  informednessJ: number | null;
  tableData: TableData;
}

export type FBetaOutput =
  | ({ ok: true } & FBetaResult)
  | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export function computeFBetaScore(input: FBetaInput): FBetaOutput {
  const { tp, fp, fn, tn, beta } = input;
  if (![tp, fp, fn, tn].every((v) => Number.isFinite(v) && v >= 0)) {
    return { ok: false, error: "TP, FP, FN, and TN must be finite numbers >= 0." };
  }
  if (!Number.isFinite(beta) || beta <= 0 || beta > 100) {
    return { ok: false, error: "beta must be finite, > 0, and <= 100." };
  }
  const scale = Math.max(tp, fp, fn, tn, 1);
  const tps = tp / scale;
  const fps = fp / scale;
  const fns = fn / scale;
  const tns = tn / scale;

  // Sweep210: TP=0 with FP=0 (precision undefined) or FN=0 (recall
  // undefined) still defines F = 0; report the undefined rate as null
  // instead of rejecting the whole computation.
  const precision = tps + fps > 0 ? tps / (tps + fps) : null;
  const recall = tps + fns > 0 ? tps / (tps + fns) : null;
  const specificity = tns + fps > 0 ? tns / (tns + fps) : null;

  const b2 = beta * beta;
  const fBetaDen = (1 + b2) * tps + b2 * fns + fps;
  const fBeta = fBetaDen <= 0 ? 0 : ((1 + b2) * tps) / fBetaDen;
  const f1Den = 2 * tps + fps + fns;
  const f1 = f1Den <= 0 ? 0 : (2 * tps) / f1Den;
  const fmBinary = precision === null || recall === null ? 0 : Math.sqrt(Math.max(0, precision * recall));
  const informednessJ = specificity === null || recall === null ? null : recall + specificity - 1;

  return finiteOk({
    ok: true,
    tp,
    fp,
    fn,
    tn,
    beta,
    precision,
    recall,
    specificity,
    fBeta,
    f1,
    fmBinary,
    informednessJ,
    tableData: {
      columns: ["F_beta Classification Metric", "Value", "Notes"],
      rows: [
        [`F_beta (beta = ${beta.toFixed(2)})`, fBeta.toFixed(6), beta > 1 ? "Recall-weighted harmonic mean" : beta < 1 ? "Precision-weighted harmonic mean" : "Balanced F_1"],
        ["Balanced F_1 score", f1.toFixed(6), "2 * TP / (2*TP + FP + FN)"],
        ["Precision (PPV) / Recall (TPR)", `${precision === null ? "undefined (TP+FP=0)" : precision.toFixed(6)} / ${recall === null ? "undefined (TP+FN=0)" : recall.toFixed(6)}`, `TP=${String(tp)}, FP=${String(fp)}, FN=${String(fn)}`],
        ["Specificity (TNR) / Informedness (J)", specificity === null ? "NA (TN+FP=0)" : `${specificity.toFixed(6)} / ${informednessJ === null ? "undefined" : informednessJ.toFixed(6)}`, `TN=${String(tn)}`],
        ["Binary Fowlkes-Mallows (G-mean)", fmBinary.toFixed(6), "sqrt(Precision * Recall)"],
      ],
    },
  });
}
