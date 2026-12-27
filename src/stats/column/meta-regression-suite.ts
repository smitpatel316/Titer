// Fixed- & Mixed-Effects Meta-Regression (DerSimonian-Laird + Knapp-Hartung) (Roadmap S2-95).
import { centralChiSquareCdf, centralTCdf, normalCdf } from "../distributions";
import type { TableData } from "../../store/types";

export interface MetaRegStudy {
  yi: number;
  sei: number;
  xi: number;
}

export interface MetaRegSuccess {
  ok: true;
  n: number;
  tau2Null: number;
  tau2Resid: number;
  qNull: number;
  qResidFe: number;
  qModFe: number;
  pModFe: number;
  i2Resid: number;
  r2Analog: number;
  intercept: number;
  seIntercept: number;
  slope: number;
  seSlope: number;
  zSlope: number;
  pSlope: number;
  seSlopeKh: number;
  tSlopeKh: number;
  pSlopeKh: number;
  tableData: TableData;
}

export interface MetaRegError {
  ok: false;
  error: string;
}

export type MetaRegResult = MetaRegSuccess | MetaRegError;

export function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function parseMetaRegStudies(
  text: string,
): { ok: true; studies: MetaRegStudy[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 4) {
    return { ok: false, error: "Enter at least 4 studies (yi, sei, xi)." };
  }

  let start = 0;
  const first = lines[0].split(/[,\t;\s]+/);
  if (first.some((t) => parseStrictFinite(t) === null)) {
    if (first.length !== 3) {
      return { ok: false, error: "Header must have 3 columns (yi, sei, xi)." };
    }
    start = 1;
  }

  const dataLines = lines.slice(start);
  if (dataLines.length < 4) {
    return { ok: false, error: "Enter at least 4 numeric study rows (yi, sei, xi)." };
  }

  const studies: MetaRegStudy[] = [];
  for (let i = 0; i < dataLines.length; i++) {
    const tokens = dataLines[i].split(/[,\t;\s]+/);
    if (tokens.length !== 3) {
      return { ok: false, error: `Row ${i + 1} expected 3 columns (yi, sei, xi), got ${tokens.length}.` };
    }
    const yi = parseStrictFinite(tokens[0]);
    const sei = parseStrictFinite(tokens[1]);
    const xi = parseStrictFinite(tokens[2]);
    if (yi === null || sei === null || sei <= 0 || xi === null) {
      return { ok: false, error: `Row ${i + 1} requires finite yi, xi and sei > 0.` };
    }
    studies.push({ yi, sei, xi });
  }
  return { ok: true, studies };
}

function wls2x2(studies: MetaRegStudy[], weights: number[]) {
  let s0 = 0;
  let sx = 0;
  let sxx = 0;
  let sy = 0;
  let sxy = 0;
  for (let i = 0; i < studies.length; i++) {
    const w = weights[i];
    const x = studies[i].xi;
    const y = studies[i].yi;
    s0 += w;
    sx += w * x;
    sxx += w * x * x;
    sy += w * y;
    sxy += w * x * y;
  }
  const det = s0 * sxx - sx * sx;
  if (det <= 1e-18) return null;
  const inv00 = sxx / det;
  const inv01 = -sx / det;
  const inv11 = s0 / det;
  const b0 = inv00 * sy + inv01 * sxy;
  const b1 = inv01 * sy + inv11 * sxy;
  let qResid = 0;
  for (let i = 0; i < studies.length; i++) {
    const r = studies[i].yi - (b0 + b1 * studies[i].xi);
    qResid += weights[i] * r * r;
  }
  return { b0, b1, inv00, inv01, inv11, qResid };
}

export function fitMetaRegression(input: {
  studies: MetaRegStudy[];
  alpha?: number;
}): MetaRegResult {
  const { studies, alpha = 0.05 } = input;
  if (!Array.isArray(studies) || studies.length < 4) {
    return { ok: false, error: "Meta-regression requires at least 4 studies." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Alpha must be strictly between 0 and 1." };
  }
  for (let i = 0; i < studies.length; i++) {
    const s = studies[i];
    if (!Number.isFinite(s.yi) || !Number.isFinite(s.xi) || !Number.isFinite(s.sei) || s.sei <= 0) {
      return { ok: false, error: `Study ${i + 1} requires finite yi, xi and sei > 0.` };
    }
  }

  const n = studies.length;
  const xMin = Math.min(...studies.map((s) => s.xi));
  const xMax = Math.max(...studies.map((s) => s.xi));
  if (xMax - xMin <= 1e-12) {
    return { ok: false, error: "Moderator xi must vary across studies." };
  }

  // Fixed-effects null (intercept-only) DL tau^2
  const wFe = studies.map((s) => 1 / (s.sei * s.sei));
  const sumW = wFe.reduce((a, b) => a + b, 0);
  const sumW2 = wFe.reduce((a, w) => a + w * w, 0);
  const muFe = wFe.reduce((a, w, i) => a + w * studies[i].yi, 0) / sumW;
  const qNull = wFe.reduce((a, w, i) => a + w * (studies[i].yi - muFe) ** 2, 0);
  const c0 = sumW - sumW2 / sumW;
  const tau2Null = c0 > 1e-15 ? Math.max(0, (qNull - (n - 1)) / c0) : 0;

  // Fixed-effects meta-regression & residual DL tau^2
  const fe = wls2x2(studies, wFe);
  if (!fe) {
    return { ok: false, error: "Design matrix is singular; moderator values must vary." };
  }
  const qResidFe = fe.qResid;
  const qModFe = Math.max(0, qNull - qResidFe);
  const pModFe = Math.min(1, Math.max(0, 1 - centralChiSquareCdf(qModFe, 1)));

  // Exact trace denominator: sum(w) - tr((X'WX)^-1 (X'W^2X))
  let s2_0 = 0;
  let s2_x = 0;
  let s2_xx = 0;
  for (let i = 0; i < n; i++) {
    const w2 = wFe[i] * wFe[i];
    const x = studies[i].xi;
    s2_0 += w2;
    s2_x += w2 * x;
    s2_xx += w2 * x * x;
  }
  const traceTerm = fe.inv00 * s2_0 + 2 * fe.inv01 * s2_x + fe.inv11 * s2_xx;
  const cRes = sumW - traceTerm;
  const dfResid = n - 2;
  const tau2Resid = cRes > 1e-15 ? Math.max(0, (qResidFe - dfResid) / cRes) : 0;
  const i2Resid = qResidFe > 1e-15 ? Math.max(0, (qResidFe - dfResid) / qResidFe) * 100 : 0;
  const r2Analog = tau2Null > 1e-15 ? Math.max(0, 1 - tau2Resid / tau2Null) : 0;

  // Mixed-effects WLS + Knapp-Hartung adjustment
  const wMe = studies.map((s) => 1 / (s.sei * s.sei + tau2Resid));
  const me = wls2x2(studies, wMe) ?? fe;
  const seIntercept = Math.sqrt(Math.max(0, me.inv00));
  const seSlope = Math.sqrt(Math.max(0, me.inv11));
  const zSlope = seSlope > 1e-15 ? me.b1 / seSlope : 0;
  const pSlope = Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(zSlope)))));

  const s2Kh = Math.max(1, me.qResid / dfResid);
  const seSlopeKh = seSlope * Math.sqrt(s2Kh);
  const tSlopeKh = seSlopeKh > 1e-15 ? me.b1 / seSlopeKh : 0;
  const pSlopeKh = Math.min(1, Math.max(0, 2 * (1 - centralTCdf(Math.abs(tSlopeKh), dfResid))));

  const fmtP = (p: number) => (p < 1e-4 && p > 0 ? p.toExponential(2) : p.toFixed(4));
  const tableData: TableData = {
    columns: ["Metric", "Estimate", "SE", "Stat", "p-value"],
    rows: [
      ["Intercept (β₀)", me.b0.toFixed(4), seIntercept.toFixed(4), "—", "—"],
      ["Slope (β₁, Wald z)", me.b1.toFixed(4), seSlope.toFixed(4), `z = ${zSlope.toFixed(3)}`, fmtP(pSlope)],
      ["Slope (Knapp–Hartung t)", me.b1.toFixed(4), seSlopeKh.toFixed(4), `t = ${tSlopeKh.toFixed(3)} (df=${dfResid})`, fmtP(pSlopeKh)],
      ["Null τ² (DL)", tau2Null.toFixed(5), "—", `Q₀ = ${qNull.toFixed(2)}`, "—"],
      ["Residual τ² (DL)", tau2Resid.toFixed(5), "—", `I²_res = ${i2Resid.toFixed(1)}%`, `R²_analog = ${(r2Analog * 100).toFixed(1)}%`],
      ["Moderator Q_M (FE)", qModFe.toFixed(3), "—", "df = 1", fmtP(pModFe)],
    ],
  };

  return {
    ok: true,
    n,
    tau2Null,
    tau2Resid,
    qNull,
    qResidFe,
    qModFe,
    pModFe,
    i2Resid,
    r2Analog,
    intercept: me.b0,
    seIntercept,
    slope: me.b1,
    seSlope,
    zSlope,
    pSlope,
    seSlopeKh,
    tSlopeKh,
    pSlopeKh,
    tableData,
  };
}
