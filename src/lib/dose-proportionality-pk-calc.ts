// PK Dose Proportionality (Smith Power Model), Dose-Norm CV & Saturable MM CL (Roadmap D4-135).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function parseDoseAucText(raw: string): Result<{ doses: number[]; aucs: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 3) return { ok: false, error: "Provide at least 3 (dose, AUC) rows." };
  const splitRow = (l: string) => { const t = l.split(/[,\t;]/).map((s) => s.trim()); while (t.length && t[t.length - 1] === "") t.pop(); return t; };
  const first = splitRow(lines[0]);
  const hasHeader = first.length === 2 && first.every((tok) => tok !== "" && !Number.isFinite(Number(tok)));
  const dataLines = hasHeader ? lines.slice(1) : lines;
  const doses: number[] = [];
  const aucs: number[] = [];
  for (let i = 0; i < dataLines.length; i++) {
    const toks = splitRow(dataLines[i]);
    if (toks.length !== 2) return { ok: false, error: `Row ${i + 1} needs 2 values (dose, AUC).` };
    const d = Number(toks[0]);
    const a = Number(toks[1]);
    if (!Number.isFinite(d) || d <= 0 || !Number.isFinite(a) || a <= 0) {
      return { ok: false, error: `Row ${i + 1} dose and AUC must be finite and > 0.` };
    }
    doses.push(d);
    aucs.push(a);
  }
  if (doses.length < 3) return { ok: false, error: "Provide at least 3 valid (dose, AUC) points." };
  return { ok: true, doses, aucs };
}

export interface PowerModelSmithResult {
  beta: number;
  ci90Lo: number;
  ci90Hi: number;
  smithLo: number;
  smithHi: number;
  proportional: boolean;
  r2: number;
  tableData: TableData;
}

export function computePowerModelSmith(input: {
  doses: number[];
  aucs: number[];
}): Result<PowerModelSmithResult> {
  const { doses, aucs } = input ?? {};
  if (!Array.isArray(doses) || !Array.isArray(aucs) || doses.length < 3 || doses.length !== aucs.length) {
    return { ok: false, error: "Provide >= 3 matching (dose, AUC) pairs." };
  }
  if (doses.some((d) => !Number.isFinite(d) || d <= 0) || aucs.some((a) => !Number.isFinite(a) || a <= 0)) {
    return { ok: false, error: "All doses and AUCs must be positive finite numbers." };
  }
  const n = doses.length;
  const x = doses.map((d) => Math.log(d));
  const y = aucs.map((a) => Math.log(a));
  const mx = x.reduce((a, b) => a + b, 0) / n;
  const my = y.reduce((a, b) => a + b, 0) / n;
  let num = 0; let den = 0; let ssTot = 0;
  for (let i = 0; i < n; i++) {
    num += (x[i] - mx) * (y[i] - my);
    den += (x[i] - mx) ** 2;
    ssTot += (y[i] - my) ** 2;
  }
  if (den <= 0) return { ok: false, error: "Doses must span at least 2 distinct levels." };
  const beta = num / den;
  const alpha = my - beta * mx;
  const ssRes = x.reduce((s, xi, i) => s + (y[i] - (alpha + beta * xi)) ** 2, 0);
  const r2 = ssTot > 0 ? 1 - ssRes / ssTot : 1;
  const df = n - 2;
  const seBeta = Math.sqrt(Math.max(1e-12, (ssRes / df) / den));
  // Exact t_0.95 critical values for the 90% CI (df 1..30); the old
  // 1.6449+1.4/df approximation was ~4% narrow at df=5, which can flip
  // the Smith proportionality verdict.
  const T95 = [6.314, 2.920, 2.353, 2.132, 2.015, 1.943, 1.895, 1.860, 1.833, 1.812, 1.796, 1.782, 1.771, 1.761, 1.753, 1.746, 1.740, 1.734, 1.729, 1.725, 1.721, 1.717, 1.714, 1.711, 1.708, 1.706, 1.703, 1.701, 1.699, 1.697];
  const t90 = df <= 30 ? T95[df - 1] : 1.6449 + 1.4 / df;
  const ci90Lo = beta - t90 * seBeta;
  const ci90Hi = beta + t90 * seBeta;
  const rDose = Math.max(...doses) / Math.min(...doses);
  const lnR = Math.log(rDose);
  const smithLo = 1 + Math.log(0.8) / lnR;
  const smithHi = 1 + Math.log(1.25) / lnR;
  const proportional = ci90Lo >= smithLo && ci90Hi <= smithHi;

  const tableData: TableData = {
    columns: ["Parameter", "Value", "Criterion"],
    rows: [
      ["Power exponent β", beta.toFixed(3), `R²=${r2.toFixed(4)}`],
      ["90% CI for β", `[${ci90Lo.toFixed(3)}, ${ci90Hi.toFixed(3)}]`, `Smith [${smithLo.toFixed(3)}, ${smithHi.toFixed(3)}]`],
      ["Proportionality", proportional ? "PROPORTIONAL" : "INCONCLUSIVE / NON-PROP", `Dose ratio ${rDose.toFixed(1)}×`],
    ],
  };
  return { ok: true, beta, ci90Lo, ci90Hi, smithLo, smithHi, proportional, r2, tableData };
}

export interface DoseNormQcResult {
  meanDnAuc: number;
  cvPct: number;
  tableData: TableData;
}

export function computeDoseNormalizedQc(input: {
  doses: number[];
  aucs: number[];
}): Result<DoseNormQcResult> {
  const { doses, aucs } = input ?? {};
  if (!Array.isArray(doses) || !Array.isArray(aucs) || doses.length < 2 || doses.length !== aucs.length || doses.some((d) => !Number.isFinite(d) || d <= 0) || aucs.some((a) => !Number.isFinite(a) || a <= 0)) {
    return { ok: false, error: "Provide >= 2 positive matching (dose, AUC) pairs." };
  }
  const dn = aucs.map((a, i) => a / doses[i]);
  const meanDnAuc = dn.reduce((a, b) => a + b, 0) / dn.length;
  const sd = Math.sqrt(dn.reduce((s, v) => s + (v - meanDnAuc) ** 2, 0) / (dn.length - 1));
  const cvPct = (sd / meanDnAuc) * 100;
  const tableData: TableData = {
    columns: ["Dose", "AUC/Dose"],
    rows: [
      ...doses.map((d, i) => [String(d), dn[i].toFixed(3)]),
      ["Mean / CV%", `${meanDnAuc.toFixed(3)} / ${cvPct.toFixed(1)}%`],
    ],
  };
  return { ok: true, meanDnAuc, cvPct, tableData };
}

export interface MmSaturableClResult {
  clAtConc: number;
  intrinsicCl: number;
  saturationPct: number;
  tableData: TableData;
}

export function computeMmSaturableCl(input: {
  vMax: number;
  km: number;
  conc: number;
}): Result<MmSaturableClResult> {
  const { vMax, km, conc } = input ?? {};
  if ([vMax, km, conc].some((v) => !Number.isFinite(v)) || vMax <= 0 || km <= 0 || conc < 0) {
    return { ok: false, error: "Require vMax > 0, km > 0, and conc >= 0." };
  }
  const intrinsicCl = vMax / km;
  const clAtConc = vMax / (km + conc);
  const saturationPct = (conc / (km + conc)) * 100;
  const tableData: TableData = {
    columns: ["Metric", "Value"],
    rows: [
      ["Linear CL_int (Vmax/Km)", intrinsicCl.toFixed(3)],
      ["Apparent CL(C)", clAtConc.toFixed(3)],
      ["Enzyme saturation", `${saturationPct.toFixed(1)}%`],
    ],
  };
  return { ok: true, clAtConc, intrinsicCl, saturationPct, tableData };
}
