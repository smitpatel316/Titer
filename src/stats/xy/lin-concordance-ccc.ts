// Lin's Concordance Correlation Coefficient (CCC) (Roadmap S2-209).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parsePairedXyText(raw: string): Result<{ x: number[]; y: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 3) return { ok: false, error: "Provide at least 3 paired (x, y) rows." };
  const splitRow = (l: string) => l.split(/[,\t;]+/).map((s) => s.trim()).filter(Boolean);
  const bad = /^(nan|inf(inity)?)$/i;
  const first = splitRow(lines[0]);
  if (first.length !== 2) return { ok: false, error: "Each row must have exactly 2 columns: x, y." };
  if (bad.test(first[0]) || bad.test(first[1])) return { ok: false, error: "First row contains NaN/Infinity." };
  const hasHeader = !Number.isFinite(Number(first[0])) || !Number.isFinite(Number(first[1]));
  const dataLines = hasHeader ? lines.slice(1) : lines;
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 0; i < dataLines.length; i++) {
    const toks = splitRow(dataLines[i]);
    if (toks.length !== 2) return { ok: false, error: `Row ${i + 1} needs 2 columns (x, y).` };
    if (bad.test(toks[0]) || bad.test(toks[1])) return { ok: false, error: `Row ${i + 1} contains NaN/Infinity.` };
    const xv = Number(toks[0]);
    const yv = Number(toks[1]);
    if (!Number.isFinite(xv) || !Number.isFinite(yv)) return { ok: false, error: `Row ${i + 1} has non-numeric values.` };
    x.push(xv);
    y.push(yv);
  }
  if (x.length < 3) return { ok: false, error: "Provide at least 3 numeric (x, y) pairs." };
  return { ok: true, x, y };
}

export interface LinCccResult {
  n: number;
  ccc: number;
  ciLo: number;
  ciHi: number;
  pearsonR: number;
  cbAccuracy: number;
  scaleShiftV: number;
  locationShiftU: number;
  rating: string;
  tableData: TableData;
}

export function computeLinConcordanceCcc(input: { x: number[]; y: number[] }): Result<LinCccResult> {
  const { x, y } = input ?? {};
  if (!Array.isArray(x) || !Array.isArray(y) || x.length < 3 || x.length !== y.length) {
    return { ok: false, error: "Provide paired arrays x and y with matching length n >= 3." };
  }
  if (x.some((v) => !Number.isFinite(v)) || y.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All x and y values must be finite." };
  }
  const n = x.length;
  const mx = x.reduce((s, v) => s + v, 0) / n;
  const my = y.reduce((s, v) => s + v, 0) / n;
  let vx = 0; let vy = 0; let cov = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i] - mx;
    const dy = y[i] - my;
    vx += dx * dx;
    vy += dy * dy;
    cov += dx * dy;
  }
  vx /= n; vy /= n; cov /= n;
  if (vx <= 0 || vy <= 0) return { ok: false, error: "Zero variance in x or y." };
  const sx = Math.sqrt(vx);
  const sy = Math.sqrt(vy);
  const pearsonR = Math.max(-1, Math.min(1, cov / (sx * sy)));
  const scaleShiftV = sx / sy;
  const locationShiftU = (mx - my) / Math.sqrt(sx * sy);
  const cbAccuracy = 2 / (scaleShiftV + 1 / scaleShiftV + locationShiftU * locationShiftU);
  const ccc = Math.max(-1, Math.min(1, pearsonR * cbAccuracy));

  // Lin (1989, 2000) Fisher-z asymptotic variance
  const r2 = pearsonR * pearsonR;
  const c2 = ccc * ccc;
  const u2 = locationShiftU * locationShiftU;
  // Fisher-z SE; at r=0 the Lin variance formula is 0/0 (previously NaN CI
  // with ok:true) and at |ccc|=1 it collapses to a zero-width CI. Fall back
  // to the ordinary Fisher-z variance 1/(n-2) in those degenerate cases.
  let seZ = Math.sqrt(1 / Math.max(1, n - 2));
  if (n > 2 && Math.abs(ccc) < 0.999999 && r2 > 1e-12 && r2 < 0.999999) {
    const t1 = ((1 - r2) * c2) / ((1 - c2) * r2);
    const t2 = (2 * ccc * ccc * ccc * (1 - ccc) * u2) / (pearsonR * Math.pow(1 - c2, 2));
    const t3 = (Math.pow(ccc, 4) * u2 * u2) / (2 * r2 * Math.pow(1 - c2, 2));
    const varZ = (t1 + t2 - t3) / (n - 2);
    if (Number.isFinite(varZ) && varZ > 0) seZ = Math.sqrt(varZ);
  }
  const zCcc = 0.5 * Math.log((1 + Math.min(0.999999, Math.max(-0.999999, ccc))) / (1 - Math.min(0.999999, Math.max(-0.999999, ccc))));
  const zCrit = 1.95996398454005;
  const ciLo = Math.tanh(zCcc - zCrit * seZ);
  const ciHi = Math.tanh(zCcc + zCrit * seZ);
  const rating = ccc > 0.99 ? "Almost Perfect" : ccc >= 0.95 ? "Substantial" : ccc >= 0.9 ? "Moderate" : "Poor";

  const tableData: TableData = {
    columns: ["Metric", "Value", "Detail"],
    rows: [
      ["Lin's CCC (ρ_c)", ccc.toFixed(4), `95% CI [${ciLo.toFixed(4)}, ${ciHi.toFixed(4)}]`],
      ["Precision (Pearson r)", pearsonR.toFixed(4), "Linear correlation"],
      ["Accuracy (C_b)", cbAccuracy.toFixed(4), `v=${scaleShiftV.toFixed(3)}, u=${locationShiftU.toFixed(3)}`],
      ["McBride Rating", rating, `n=${n} pairs`],
    ],
  };

  return { ok: true, n, ccc, ciLo, ciHi, pearsonR, cbAccuracy, scaleShiftV, locationShiftU, rating, tableData };
}