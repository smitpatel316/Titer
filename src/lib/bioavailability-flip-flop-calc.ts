// Bateman Oral PK, Flip-Flop Absorption Check & Wagner-Nelson Absorption Profile (Roadmap D4-111).
import type { TableData } from "../store/types";

export type Result<T> = { ok: true } & T | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface BatemanResult {
  tMaxH: number;
  cMaxMgL: number;
  cAtEvalMgL: number;
  auc0InfMgHPerL: number;
  tableData: TableData;
}

export function computeBatemanTmax(input: {
  doseMg: number;
  fBio?: number;
  vdL: number;
  kaPerH: number;
  kePerH: number;
  evalTimeH?: number;
}): Result<BatemanResult> {
  const { doseMg, fBio = 1, vdL, kaPerH, kePerH, evalTimeH = 2 } = input ?? {};
  if (!Number.isFinite(doseMg) || doseMg <= 0) return { ok: false, error: "doseMg must be > 0." };
  if (!Number.isFinite(fBio) || fBio <= 0 || fBio > 1) return { ok: false, error: "fBio must be in (0, 1]." };
  if (!Number.isFinite(vdL) || vdL <= 0) return { ok: false, error: "vdL must be > 0." };
  if (!Number.isFinite(kaPerH) || kaPerH <= 0 || !Number.isFinite(kePerH) || kePerH <= 0) return { ok: false, error: "ka and ke must be > 0 h⁻¹." };
  if (!Number.isFinite(evalTimeH) || evalTimeH < 0) return { ok: false, error: "evalTimeH must be >= 0." };
  // Sweep 185: relative ka~ke test; the old absolute 1e-7 treated
  // ka=1e-8/ke=2e-8 (2x apart) as equal, misstating t_max by ~28%.
  const kaNearKe = Math.abs(kaPerH - kePerH) <= 1e-6 * Math.max(kaPerH, kePerH);
  const concAt = (t: number) => {
    if (kaNearKe) {
      return ((fBio * doseMg * kePerH) / vdL) * t * Math.exp(-kePerH * t);
    }
    return ((fBio * doseMg * kaPerH) / (vdL * (kaPerH - kePerH))) * (Math.exp(-kePerH * t) - Math.exp(-kaPerH * t));
  };
  const tMaxH = kaNearKe ? 1 / kePerH : Math.log(kaPerH / kePerH) / (kaPerH - kePerH);
  const cMaxMgL = concAt(tMaxH);
  const cAtEvalMgL = concAt(evalTimeH);
  const auc0InfMgHPerL = (fBio * doseMg) / (kePerH * vdL);
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["t_max (h)", tMaxH.toFixed(3)],
      ["C_max (mg/L)", cMaxMgL.toFixed(3)],
      [`C(${evalTimeH} h) (mg/L)`, cAtEvalMgL.toFixed(3)],
      ["AUC_0→∞ (mg·h/L)", auc0InfMgHPerL.toFixed(3)],
    ],
  };
  return { ok: true, tMaxH, cMaxMgL, cAtEvalMgL, auc0InfMgHPerL, tableData };
}

export interface FlipFlopResult {
  isFlipFlop: boolean;
  tHalfApparentH: number;
  tHalfIvH: number;
  matH: number | null;
  verdict: string;
  tableData: TableData;
}

export function computeFlipFlopCheck(input: {
  lambdaZOralPerH: number;
  keIvPerH: number;
  mrtOralH?: number;
  mrtIvH?: number;
}): Result<FlipFlopResult> {
  const { lambdaZOralPerH, keIvPerH, mrtOralH, mrtIvH } = input ?? {};
  if (!Number.isFinite(lambdaZOralPerH) || lambdaZOralPerH <= 0 || !Number.isFinite(keIvPerH) || keIvPerH <= 0) {
    return { ok: false, error: "lambdaZOralPerH and keIvPerH must be > 0 h⁻¹." };
  }
  const hasMrt = mrtOralH !== undefined || mrtIvH !== undefined;
  if (hasMrt && (mrtOralH === undefined || mrtIvH === undefined || !Number.isFinite(mrtOralH) || !Number.isFinite(mrtIvH) || mrtOralH < 0 || mrtIvH < 0)) {
    return { ok: false, error: "Provide both non-negative mrtOralH and mrtIvH, or omit both." };
  }
  const isFlipFlop = lambdaZOralPerH < 0.8 * keIvPerH;
  const tHalfApparentH = Math.LN2 / lambdaZOralPerH;
  const tHalfIvH = Math.LN2 / keIvPerH;
  if (hasMrt && mrtOralH! < mrtIvH!) return { ok: false, error: "mrtOralH must be >= mrtIvH (mean absorption time cannot be negative)." };
  const matH = hasMrt ? mrtOralH! - mrtIvH! : null;
  const verdict = isFlipFlop ? "Flip-flop kinetics likely (absorption-limited)" : "Normal elimination-limited decay";
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Apparent oral t½ (h)", tHalfApparentH.toFixed(2)],
      ["IV elimination t½ (h)", tHalfIvH.toFixed(2)],
      ["MAT (h)", matH === null ? "—" : matH.toFixed(2)],
      ["Verdict", verdict],
    ],
  };
  return { ok: true, isFlipFlop, tHalfApparentH, tHalfIvH, matH, verdict, tableData };
}

export interface TimeConcPoint {
  timeH: number;
  concMgL: number;
}

export function parseTimeConcText(text: string): Result<{ points: TimeConcPoint[] }> {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const points: TimeConcPoint[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\t;]+/).map((p) => p.trim());
    if (parts.length !== 2) return { ok: false, error: `Row ${i + 1}: expected 2 columns (timeH, concMgL).` };
    if (i === 0 && parseStrictFinite(parts[0]) === null && parseStrictFinite(parts[1]) === null) continue;
    const t = parseStrictFinite(parts[0]);
    const c = parseStrictFinite(parts[1]);
    if (t === null || c === null || t < 0 || c < 0) return { ok: false, error: `Row ${i + 1}: timeH and concMgL must be finite and >= 0.` };
    points.push({ timeH: t, concMgL: c });
  }
  if (points.length < 3) return { ok: false, error: "Need at least 3 time-concentration rows." };
  return { ok: true, points };
}

export interface WagnerNelsonResult {
  auc0Last: number;
  auc0Inf: number;
  fAbsLastPct: number;
  t50AbsH: number | null;
  profile: { timeH: number; concMgL: number; fAbsPct: number }[];
  tableData: TableData;
}

export function computeWagnerNelson(input: { kePerH: number; points: TimeConcPoint[] }): Result<WagnerNelsonResult> {
  const { kePerH, points } = input ?? {};
  if (!Number.isFinite(kePerH) || kePerH <= 0) return { ok: false, error: "kePerH must be > 0 h⁻¹." };
  if (!Array.isArray(points) || points.length < 3) return { ok: false, error: "Provide at least 3 time-concentration points." };
  for (let i = 0; i < points.length; i++) {
    if (!Number.isFinite(points[i].timeH) || !Number.isFinite(points[i].concMgL) || points[i].timeH < 0 || points[i].concMgL < 0) {
      return { ok: false, error: "All time and concentration values must be finite and >= 0." };
    }
    if (i > 0 && points[i].timeH <= points[i - 1].timeH) {
      return { ok: false, error: "Time values must be strictly increasing." };
    }
  }
  // AUC_0->t starts at dose time: add the 0->t_first head segment
  // (linear from C=0, extravascular) like the sweep-185 NCA fix;
  // omitting it understated AUC_0-inf and overstated F_abs.
  const cumAuc: number[] = [0.5 * points[0].concMgL * points[0].timeH];
  for (let i = 1; i < points.length; i++) {
    const dt = points[i].timeH - points[i - 1].timeH;
    cumAuc.push(cumAuc[i - 1] + 0.5 * (points[i - 1].concMgL + points[i].concMgL) * dt);
  }
  const auc0Last = cumAuc[cumAuc.length - 1];
  const cLast = points[points.length - 1].concMgL;
  const auc0Inf = auc0Last + cLast / kePerH;
  if (!Number.isFinite(auc0Inf)) return { ok: false, error: "AUC overflowed the finite range; check input magnitudes." };
  if (auc0Inf <= 0) return { ok: false, error: "Total AUC is zero." };

  const denom = kePerH * auc0Inf;
  const profile = points.map((p, i) => ({
    timeH: p.timeH,
    concMgL: p.concMgL,
    fAbsPct: Math.min(100, Math.max(0, ((p.concMgL + kePerH * cumAuc[i]) / denom) * 100)),
  }));
  let t50AbsH: number | null = null;
  if (profile[0].fAbsPct >= 50 && profile[0].timeH > 0) {
    // Already past 50% at the first sample: interpolate from (0, 0).
    t50AbsH = (50 / profile[0].fAbsPct) * profile[0].timeH;
  }
  for (let i = 1; t50AbsH === null && i < profile.length; i++) {
    if (profile[i - 1].fAbsPct <= 50 && profile[i].fAbsPct >= 50) {
      const frac = (50 - profile[i - 1].fAbsPct) / (profile[i].fAbsPct - profile[i - 1].fAbsPct || 1);
      t50AbsH = profile[i - 1].timeH + frac * (profile[i].timeH - profile[i - 1].timeH);
      break;
    }
  }
  const tableData: TableData = {
    columns: ["Time (h)", "Conc (mg/L)", "F_abs (%)"],
    rows: profile.map((r) => [r.timeH.toFixed(2), r.concMgL.toFixed(3), r.fAbsPct.toFixed(1)]),
  };
  return { ok: true, auc0Last, auc0Inf, fAbsLastPct: profile[profile.length - 1].fAbsPct, t50AbsH, profile, tableData };
}
