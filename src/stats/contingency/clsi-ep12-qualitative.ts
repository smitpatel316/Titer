// CLSI EP12 Qualitative Diagnostic Agreement (PPA, NPA, OPA, Cohen's kappa, McNemar) (Roadmap S2-212).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const Z_95 = 1.95996398454005;

function wilsonCi(x: number, n: number): [number, number] {
  const p = x / n;
  const z2 = Z_95 * Z_95;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (Z_95 * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / denom;
  return [Math.max(0, center - half) * 100, Math.min(1, center + half) * 100];
}

function erfc(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 +
    t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return x >= 0 ? r : 2 - r;
}

export interface ClsiEp12Result {
  ppaPct: number;
  ppaCi: [number, number];
  npaPct: number;
  npaCi: [number, number];
  opaPct: number;
  opaCi: [number, number];
  kappa: number;
  mcnemarChiSq: number;
  mcnemarP: number;
  tableData: TableData;
}

export function computeClsiEp12Qualitative(input: { tp: number; fp: number; fn: number; tn: number }): Result<ClsiEp12Result> {
  const { tp, fp, fn, tn } = input ?? {};
  if ([tp, fp, fn, tn].some((v) => !Number.isFinite(v) || !Number.isInteger(v) || v < 0)) {
    return { ok: false, error: "All 2x2 counts (TP, FP, FN, TN) must be non-negative integers." };
  }
  const posRef = tp + fn;
  const negRef = tn + fp;
  const total = tp + fp + fn + tn;
  if (posRef < 1 || negRef < 1 || total < 2) {
    return { ok: false, error: "Require at least 1 reference positive (TP+FN >= 1) and 1 reference negative (TN+FP >= 1)." };
  }
  const ppaPct = (tp / posRef) * 100;
  const ppaCi = wilsonCi(tp, posRef);
  const npaPct = (tn / negRef) * 100;
  const npaCi = wilsonCi(tn, negRef);
  const opaPct = ((tp + tn) / total) * 100;
  const opaCi = wilsonCi(tp + tn, total);
  const po = (tp + tn) / total;
  const pe = (((tp + fp) * (tp + fn)) + ((fn + tn) * (fp + tn))) / (total * total);
  const kappa = pe < 1 ? (po - pe) / (1 - pe) : 1;
  const disc = fp + fn;
  const mcnemarChiSq = disc > 0 ? Math.pow(Math.max(0, Math.abs(fp - fn) - 1), 2) / disc : 0;
  const mcnemarP = disc > 0 ? Math.min(1, Math.max(0, erfc(Math.sqrt(mcnemarChiSq / 2)))) : 1;

  const tableData: TableData = {
    columns: ["Metric", "Estimate", "95% Wilson CI / p"],
    rows: [
      ["PPA (Sensitivity)", `${ppaPct.toFixed(1)}%`, `[${ppaCi[0].toFixed(1)}%, ${ppaCi[1].toFixed(1)}%]`],
      ["NPA (Specificity)", `${npaPct.toFixed(1)}%`, `[${npaCi[0].toFixed(1)}%, ${npaCi[1].toFixed(1)}%]`],
      ["OPA (Overall)", `${opaPct.toFixed(1)}%`, `[${opaCi[0].toFixed(1)}%, ${opaCi[1].toFixed(1)}%]`],
      ["Cohen's κ", kappa.toFixed(4), `N=${total}`],
      ["McNemar CC χ²", mcnemarChiSq.toFixed(3), `p=${mcnemarP.toFixed(4)}`],
    ],
  };

  return { ok: true, ppaPct, ppaCi, npaPct, npaCi, opaPct, opaCi, kappa, mcnemarChiSq, mcnemarP, tableData };
}