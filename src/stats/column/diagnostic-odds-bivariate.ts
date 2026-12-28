// Diagnostic Test Accuracy (DTA) Meta-Analysis: Pooled DOR, Se/Sp & SROC (Roadmap S2-156).
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export interface DtaStudyInput {
  name?: string;
  tp: number;
  fp: number;
  fn: number;
  tn: number;
}

export type DtaParseResult =
  | { ok: true; studies: DtaStudyInput[] }
  | { ok: false; error: string };

export function parseDtaStudiesText(text: string): DtaParseResult {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) {
    return { ok: false, error: "Enter at least 2 studies (name, TP, FP, FN, TN)." };
  }

  const studies: DtaStudyInput[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\t;]+/).map((p) => p.trim());
    if (i === 0) {
      const p0 = parts[0] ?? "";
      const p1 = parts[1] ?? "";
      const isHeader =
        !/^-?\d/.test(p0) &&
        /[a-zA-Z]/.test(p0) &&
        !/^(nan|inf)/i.test(p0) &&
        (parts.length === 4 || (!/^-?\d/.test(p1) && /[a-zA-Z]/.test(p1)));
      if (isHeader) continue;
    }

    let name: string;
    let rawVals: string[];
    if (parts.length === 4) {
      name = `Study ${studies.length + 1}`;
      rawVals = parts;
    } else if (parts.length >= 5) {
      name = parts[0] || `Study ${studies.length + 1}`;
      rawVals = parts.slice(1, 5);
    } else {
      return { ok: false, error: `Row ${i + 1}: expected "TP, FP, FN, TN" or "name, TP, FP, FN, TN".` };
    }

    const nums = rawVals.map(parseStrictFinite);
    if (nums.some((v) => v === null)) {
      return { ok: false, error: `Row ${i + 1}: TP, FP, FN, TN must be finite integers.` };
    }
    const [tp, fp, fn, tn] = nums as number[];
    studies.push({ name, tp, fp, fn, tn });
  }

  if (studies.length < 2) {
    return { ok: false, error: "At least 2 studies are required for DTA meta-analysis." };
  }
  return { ok: true, studies };
}

function dlPool(effects: number[], variances: number[]) {
  const k = effects.length;
  const wFix = variances.map((v) => 1 / v);
  const sumWFix = wFix.reduce((a, b) => a + b, 0);
  const meanFix = effects.reduce((a, e, i) => a + wFix[i] * e, 0) / sumWFix;
  const q = effects.reduce((a, e, i) => a + wFix[i] * (e - meanFix) ** 2, 0);
  const sumW2 = wFix.reduce((a, w) => a + w * w, 0);
  const c = sumWFix - sumW2 / sumWFix;
  const tau2 = c > 0 ? Math.max(0, (q - (k - 1)) / c) : 0;
  const i2 = q > 0 ? Math.max(0, (100 * (q - (k - 1))) / q) : 0;
  const wRand = variances.map((v) => 1 / (v + tau2));
  const sumWRand = wRand.reduce((a, b) => a + b, 0);
  const meanRand = effects.reduce((a, e, i) => a + wRand[i] * e, 0) / sumWRand;
  const seRand = Math.sqrt(1 / sumWRand);
  return { mean: meanRand, se: seRand, ciLow: meanRand - 1.959964 * seRand, ciHigh: meanRand + 1.959964 * seRand, q, i2, tau2 };
}

const invLogit = (x: number) => 1 / (1 + Math.exp(-x));

export type DtaMetaResult =
  | {
      ok: true;
      k: number;
      pooledDor: number;
      dorCiLow: number;
      dorCiHigh: number;
      qStat: number;
      i2Pct: number;
      tau2: number;
      pooledSe: number;
      seCiLow: number;
      seCiHigh: number;
      pooledSp: number;
      spCiLow: number;
      spCiHigh: number;
      pooledLrPlus: number;
      pooledLrMinus: number;
      srocIntercept: number;
      srocSlope: number;
      qStar: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeDtaMetaAnalysis(input: { studies: DtaStudyInput[] }): DtaMetaResult {
  const { studies } = input;
  if (!Array.isArray(studies) || studies.length < 2) {
    return { ok: false, error: "At least 2 studies are required." };
  }

  const logDors: number[] = [];
  const varDors: number[] = [];
  const logitSes: number[] = [];
  const varSes: number[] = [];
  const logitSps: number[] = [];
  const varSps: number[] = [];
  const sVals: number[] = [];
  const wSroc: number[] = [];

  for (let i = 0; i < studies.length; i++) {
    const st = studies[i];
    if (!st || ![st.tp, st.fp, st.fn, st.tn].every((v) => Number.isInteger(v) && v >= 0)) {
      return { ok: false, error: `Study ${i + 1}: TP, FP, FN, TN must be non-negative integers.` };
    }
    if (st.tp + st.fn <= 0 || st.fp + st.tn <= 0) {
      return { ok: false, error: `Study ${i + 1}: disease+ (TP+FN) and disease- (FP+TN) must be > 0.` };
    }
    const cc = st.tp === 0 || st.fp === 0 || st.fn === 0 || st.tn === 0 ? 0.5 : 0;
    const tp = st.tp + cc;
    const fp = st.fp + cc;
    const fn = st.fn + cc;
    const tn = st.tn + cc;

    const lSe = Math.log(tp / fn);
    const lSp = Math.log(tn / fp);
    const vSe = 1 / tp + 1 / fn;
    const vSp = 1 / tn + 1 / fp;
    const d = lSe + lSp;
    const s = lSe - lSp;
    const vD = vSe + vSp;

    logDors.push(d);
    varDors.push(vD);
    logitSes.push(lSe);
    varSes.push(vSe);
    logitSps.push(lSp);
    varSps.push(vSp);
    sVals.push(s);
    wSroc.push(1 / vD);
  }

  const dorPool = dlPool(logDors, varDors);
  const sePool = dlPool(logitSes, varSes);
  const spPool = dlPool(logitSps, varSps);

  const pooledSe = invLogit(sePool.mean);
  const pooledSp = invLogit(spPool.mean);
  const pooledLrPlus = pooledSe / (1 - pooledSp);
  const pooledLrMinus = (1 - pooledSe) / pooledSp;

  // Weighted Moses-Littenberg SROC regression: D = a + b*S
  const sumW = wSroc.reduce((a, b) => a + b, 0);
  const sBar = sVals.reduce((a, s, i) => a + wSroc[i] * s, 0) / sumW;
  const dBar = logDors.reduce((a, d, i) => a + wSroc[i] * d, 0) / sumW;
  let num = 0;
  let den = 0;
  for (let i = 0; i < studies.length; i++) {
    num += wSroc[i] * (sVals[i] - sBar) * (logDors[i] - dBar);
    den += wSroc[i] * (sVals[i] - sBar) ** 2;
  }
  if (!(den > 0))
    return { ok: false, error: "All studies have identical S = logit(Se)-logit(Sp); the SROC slope and Q* are not identifiable." };
  const srocSlope = num / den;
  const srocIntercept = dBar - srocSlope * sBar;
  const qStar = invLogit(srocIntercept / 2);

  return {
    ok: true,
    k: studies.length,
    pooledDor: Math.exp(dorPool.mean),
    dorCiLow: Math.exp(dorPool.ciLow),
    dorCiHigh: Math.exp(dorPool.ciHigh),
    qStat: dorPool.q,
    i2Pct: dorPool.i2,
    tau2: dorPool.tau2,
    pooledSe,
    seCiLow: invLogit(sePool.ciLow),
    seCiHigh: invLogit(sePool.ciHigh),
    pooledSp,
    spCiLow: invLogit(spPool.ciLow),
    spCiHigh: invLogit(spPool.ciHigh),
    pooledLrPlus,
    pooledLrMinus,
    srocIntercept,
    srocSlope,
    qStar,
    tableData: {
      columns: ["Metric", "Estimate", "95% CI / Detail"],
      rows: [
        ["Pooled Sensitivity", `${(pooledSe * 100).toFixed(1)}%`, `[${(invLogit(sePool.ciLow) * 100).toFixed(1)}%, ${(invLogit(sePool.ciHigh) * 100).toFixed(1)}%]`],
        ["Pooled Specificity", `${(pooledSp * 100).toFixed(1)}%`, `[${(invLogit(spPool.ciLow) * 100).toFixed(1)}%, ${(invLogit(spPool.ciHigh) * 100).toFixed(1)}%]`],
        ["Pooled DOR", Math.exp(dorPool.mean).toFixed(2), `[${Math.exp(dorPool.ciLow).toFixed(2)}, ${Math.exp(dorPool.ciHigh).toFixed(2)}]`],
        ["LR+ / LR−", `${pooledLrPlus.toFixed(2)} / ${pooledLrMinus.toFixed(3)}`, `k = ${studies.length} studies`],
        ["Heterogeneity (DOR)", `I² = ${dorPool.i2.toFixed(1)}%`, `Q = ${dorPool.q.toFixed(2)}, τ² = ${dorPool.tau2.toFixed(3)}`],
        ["SROC Q*", qStar.toFixed(4), `D = ${srocIntercept.toFixed(3)} + ${srocSlope.toFixed(3)}·S`],
      ],
    },
  };
}
