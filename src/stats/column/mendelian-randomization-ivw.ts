// Two-sample Mendelian randomization summary estimators: inverse-
// variance weighted (IVW) fixed-effect estimate, MR-Egger intercept
// (directional pleiotropy) and slope, weighted-median ratio, and
// Cochran's Q heterogeneity across Wald ratios (Roadmap S2-230).
import type { TableData } from "../../store/types";
import { centralChiSquareCdf, centralTCdf, normalCdf } from "../distributions";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface MrVariant { bx: number; by: number; sy: number }

export function parseMrVariantText(raw: string): Result<{ variants: MrVariant[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const variants: MrVariant[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,;\t\s]+/).filter(Boolean);
    if (parts.length !== 3) return { ok: false, error: `Row ${i + 1} must be: beta exposure, beta outcome, SE outcome.` };
    if (parts.some((t) => /^[+-]?(nan|inf(inity)?)$/i.test(t) || !Number.isFinite(Number(t)))) {
      if (i === 0 && parts.every((t) => /^[a-z]/i.test(t) && !/^[+-]?(nan|inf(inity)?)$/i.test(t))) continue;
      return { ok: false, error: `Row ${i + 1} contains an invalid value.` };
    }
    variants.push({ bx: Number(parts[0]), by: Number(parts[1]), sy: Number(parts[2]) });
  }
  if (variants.length < 3) return { ok: false, error: "Provide at least 3 variants." };
  return { ok: true, variants };
}

export interface MrResult {
  k: number;
  ivw: number;
  ivwSe: number;
  ivwP: number;
  eggerIntercept: number;
  eggerInterceptP: number;
  eggerSlope: number;
  weightedMedian: number;
  q: number;
  qP: number;
  tableData: TableData;
}

export function computeMendelianRandomization(input: { variants: MrVariant[] }): Result<MrResult> {
  const raw = input?.variants;
  if (!Array.isArray(raw) || raw.length < 3) return { ok: false, error: "Provide at least 3 variants." };
  if (raw.length > 50000) return { ok: false, error: "At most 50000 variants are supported." };
  if (raw.some((x) => !Number.isFinite(x?.bx) || !Number.isFinite(x?.by) || !Number.isFinite(x?.sy) || x.bx === 0 || x.sy <= 0)) {
    return { ok: false, error: "Exposure betas must be nonzero, outcome SEs positive, all finite." };
  }
  // Orient alleles so every exposure beta is positive (MR-Egger
  // requires this; IVW, Q and the weighted median are unchanged).
  const v = raw.map((x) => (x.bx < 0 ? { bx: -x.bx, by: -x.by, sy: x.sy } : x));
  const w = v.map((x) => 1 / (x.sy * x.sy));
  const denom = v.reduce((a, x, i) => a + w[i] * x.bx * x.bx, 0);
  const ivw = v.reduce((a, x, i) => a + w[i] * x.bx * x.by, 0) / denom;
  const ivwSe = Math.sqrt(1 / denom);
  const ivwP = 2 * (1 - normalCdf(Math.abs(ivw / ivwSe)));
  const q = v.reduce((a, x, i) => a + w[i] * (x.by - ivw * x.bx) ** 2, 0);
  const qP = 1 - centralChiSquareCdf(q, v.length - 1);
  // MR-Egger: WLS of by on bx with intercept.
  const sw = w.reduce((a, b) => a + b, 0);
  const mx = v.reduce((a, x, i) => a + w[i] * x.bx, 0) / sw;
  const my = v.reduce((a, x, i) => a + w[i] * x.by, 0) / sw;
  const sxx = v.reduce((a, x, i) => a + w[i] * (x.bx - mx) ** 2, 0);
  if (!(sxx > 0)) return { ok: false, error: "Exposure betas must vary for MR-Egger." };
  const eggerSlope = v.reduce((a, x, i) => a + w[i] * (x.bx - mx) * (x.by - my), 0) / sxx;
  const eggerIntercept = my - eggerSlope * mx;
  const df = v.length - 2;
  const s2 = v.reduce((a, x, i) => a + w[i] * (x.by - eggerIntercept - eggerSlope * x.bx) ** 2, 0) / df;
  const intSe = Math.sqrt(s2 * (1 / sw + (mx * mx) / sxx));
  const eggerInterceptP = intSe > 0
    ? 2 * (1 - centralTCdf(Math.abs(eggerIntercept / intSe), df))
    : (eggerIntercept === 0 ? 1 : 0); // perfect fit: no residual variance
  // Weighted median of Wald ratios, weights bx^2/sy^2.
  const ratios = v.map((x, i) => ({ r: x.by / x.bx, w: w[i] * x.bx * x.bx }))
    .sort((a, b) => a.r - b.r);
  const totalW = ratios.reduce((a, x) => a + x.w, 0);
  let cum = 0;
  let weightedMedian = ratios[ratios.length - 1].r;
  for (const x of ratios) {
    cum += x.w / totalW;
    if (cum >= 0.5) { weightedMedian = x.r; break; }
  }
  if (![ivw, ivwSe, eggerIntercept, eggerSlope, weightedMedian, q].every(Number.isFinite)) {
    return { ok: false, error: "Result is not finite; check input magnitudes." };
  }
  const tableData: TableData = {
    columns: ["Mendelian randomization (IVW / Egger / weighted median)", "Value"],
    rows: [
      ["Variants", String(v.length)],
      ["IVW estimate (SE)", `${ivw.toPrecision(5)} (${ivwSe.toPrecision(4)}), p=${ivwP.toPrecision(3)}`],
      ["MR-Egger slope", eggerSlope.toPrecision(5)],
      ["MR-Egger intercept (pleiotropy)", `${eggerIntercept.toPrecision(5)}, p=${eggerInterceptP.toPrecision(3)}`],
      ["Weighted-median ratio", weightedMedian.toPrecision(5)],
      ["Cochran Q heterogeneity", `${q.toPrecision(5)} (df ${v.length - 1}), p=${qP.toPrecision(3)}`],
    ],
  };
  return { ok: true, k: v.length, ivw, ivwSe, ivwP, eggerIntercept, eggerInterceptP, eggerSlope, weightedMedian, q, qP, tableData };
}
