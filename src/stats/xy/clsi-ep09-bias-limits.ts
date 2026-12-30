// CLSI EP09 Method Comparison Predicted Bias at MDL, Total Error & Sigma (Roadmap S2-272).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseEp09PairsText(raw: string): Result<{ ref: number[]; test: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 4) return { ok: false, error: "Provide at least 4 paired (ref, test) rows." };
  const bad = /^(nan|inf(inity)?)$/i;
  const splitRow = (l: string) => l.split(/[,\t;]+/).map((s) => s.trim()).filter(Boolean);
  const first = splitRow(lines[0]);
  if (first.length !== 2) return { ok: false, error: "Each row needs 2 columns: ref, test." };
  if (bad.test(first[0]) || bad.test(first[1])) return { ok: false, error: "First row contains NaN/Infinity." };
  const hasHeader = !Number.isFinite(Number(first[0])) || !Number.isFinite(Number(first[1]));
  const dataLines = hasHeader ? lines.slice(1) : lines;
  const ref: number[] = [];
  const test: number[] = [];
  for (let i = 0; i < dataLines.length; i++) {
    const toks = splitRow(dataLines[i]);
    if (toks.length !== 2) return { ok: false, error: `Row ${i + 1} needs 2 columns: ref, test.` };
    if (bad.test(toks[0]) || bad.test(toks[1])) return { ok: false, error: `Row ${i + 1} contains NaN/Infinity.` };
    const r = Number(toks[0]);
    const t = Number(toks[1]);
    if (!Number.isFinite(r) || !Number.isFinite(t)) return { ok: false, error: `Row ${i + 1} has non-numeric values.` };
    ref.push(r);
    test.push(t);
  }
  if (ref.length < 4) return { ok: false, error: "Provide at least 4 numeric pairs." };
  return { ok: true, ref, test };
}

export interface ClsiEp09Result {
  n: number;
  slope: number;
  intercept: number;
  mdl: number;
  biasAtMdl: number;
  biasPct: number;
  biasCiLo: number;
  biasCiHi: number;
  totalErrorPct: number;
  sigma: number;
  pass: boolean;
  tableData: TableData;
}

export function computeClsiEp09BiasLimits(input: {
  ref: number[];
  test: number[];
  mdl?: number;
  cvPct?: number;
  teaPct?: number;
}): Result<ClsiEp09Result> {
  const { ref, test } = input ?? {};
  const cvPct = input?.cvPct ?? 3.0;
  const teaPct = input?.teaPct ?? 15.0;
  if (!Array.isArray(ref) || !Array.isArray(test) || ref.length < 4 || ref.length !== test.length) {
    return { ok: false, error: "Provide paired ref and test arrays of matching length >= 4." };
  }
  if (ref.some((v) => !Number.isFinite(v)) || test.some((v) => !Number.isFinite(v)) ||
      !Number.isFinite(cvPct) || cvPct <= 0 || !Number.isFinite(teaPct) || teaPct <= 0) {
    return { ok: false, error: "All values must be finite with CV% > 0 and TEa% > 0." };
  }
  const n = ref.length;
  const xBar = ref.reduce((s, v) => s + v, 0) / n;
  const yBar = test.reduce((s, v) => s + v, 0) / n;
  const mdl = input?.mdl ?? xBar;
  if (!Number.isFinite(mdl) || mdl === 0) return { ok: false, error: "Medical decision level X_c must be non-zero finite." };

  let sxx = 0; let sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = ref[i] - xBar;
    sxx += dx * dx;
    sxy += dx * (test[i] - yBar);
  }
  if (sxx <= 1e-24) return { ok: false, error: "Reference values have zero variance." };
  const slope = sxy / sxx;
  const intercept = yBar - slope * xBar;

  let sse = 0;
  for (let i = 0; i < n; i++) {
    const res = test[i] - (intercept + slope * ref[i]);
    sse += res * res;
  }
  const sRes = Math.sqrt(sse / Math.max(1, n - 2));
  const seBias = sRes * Math.sqrt(1 / n + ((mdl - xBar) * (mdl - xBar)) / sxx);
  const tCrit = 1.95996398454005 * (1 + 1.2 / Math.max(1, n - 2));
  const biasAtMdl = intercept + slope * mdl - mdl;
  const biasPct = (biasAtMdl / mdl) * 100;
  const biasCiLo = biasAtMdl - tCrit * seBias;
  const biasCiHi = biasAtMdl + tCrit * seBias;
  const totalErrorPct = Math.abs(biasPct) + 1.96 * cvPct;
  const sigma = (teaPct - Math.abs(biasPct)) / cvPct;
  const pass = totalErrorPct <= teaPct;

  const tableData: TableData = {
    columns: ["Metric", "Value", "Detail"],
    rows: [
      ["OLS fit (test vs ref)", `y = ${slope.toFixed(3)}x + ${intercept.toFixed(2)}`, `n=${n}`],
      [`Predicted bias @ ${mdl.toFixed(1)}`, `${biasAtMdl.toFixed(2)} (${biasPct.toFixed(2)}%)`, `95% CI [${biasCiLo.toFixed(2)}, ${biasCiHi.toFixed(2)}]`],
      ["Total Error (|Bias%| + 1.96·CV%)", `${totalErrorPct.toFixed(2)}%`, `TEa=${teaPct.toFixed(1)}%`],
      ["Six Sigma metric", sigma.toFixed(2), pass ? "PASS" : "FAIL"],
    ],
  };

  return { ok: true, n, slope, intercept, mdl, biasAtMdl, biasPct, biasCiLo, biasCiHi, totalErrorPct, sigma, pass, tableData };
}
