// DeLong, DeLong & Clarke-Pearson (1988) Paired ROC AUC Comparison (Roadmap S2-115).
import { normalCdf } from "../distributions";
import type { TableData } from "../../store/types";

export interface RocPairRow {
  label: 0 | 1;
  scoreA: number;
  scoreB: number;
}

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseRocPairRows(
  text: string,
): { ok: true; rows: RocPairRow[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) {
    return { ok: false, error: "Enter rows as: label (0/1), scoreA, scoreB." };
  }
  const rows: RocPairRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\s,;]+/).filter(Boolean);
    if (parts.length < 3) {
      if (i === 0 && /[a-zA-Z]/.test(lines[i])) continue;
      return { ok: false, error: `Line ${i + 1}: expected "label, scoreA, scoreB".` };
    }
    const lbl = parseStrictFinite(parts[0]);
    const a = parseStrictFinite(parts[1]);
    const b = parseStrictFinite(parts[2]);
    if (lbl === null || a === null || b === null) {
      if (i === 0 && rows.length === 0) continue;
      return { ok: false, error: `Line ${i + 1}: invalid numeric value.` };
    }
    if (lbl !== 0 && lbl !== 1) {
      return { ok: false, error: `Line ${i + 1}: label must be 0 or 1.` };
    }
    rows.push({ label: lbl, scoreA: a, scoreB: b });
  }
  if (rows.length === 0) {
    return { ok: false, error: "No valid paired ROC rows found." };
  }
  return { ok: true, rows };
}

function psi(x: number, y: number): number {
  return x > y ? 1 : x === y ? 0.5 : 0;
}

function cov2x2(a: number[], b: number[]): [[number, number], [number, number]] {
  const k = a.length;
  const ma = a.reduce((s, v) => s + v, 0) / k;
  const mb = b.reduce((s, v) => s + v, 0) / k;
  let saa = 0;
  let sbb = 0;
  let sab = 0;
  for (let i = 0; i < k; i++) {
    const da = a[i] - ma;
    const db = b[i] - mb;
    saa += da * da;
    sbb += db * db;
    sab += da * db;
  }
  const denom = k - 1;
  return [
    [saa / denom, sab / denom],
    [sab / denom, sbb / denom],
  ];
}

export type DelongResult =
  | {
      ok: true;
      nPos: number;
      nNeg: number;
      aucA: number;
      seA: number;
      aucB: number;
      seB: number;
      diff: number;
      seDiff: number;
      ciLow: number;
      ciHigh: number;
      zStat: number;
      pValue: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function compareRocDeLong(rows: RocPairRow[]): DelongResult {
  if (rows.length < 8) {
    return { ok: false, error: "At least 8 total observations are required." };
  }
  const posA: number[] = [];
  const posB: number[] = [];
  const negA: number[] = [];
  const negB: number[] = [];
  for (const r of rows) {
    if (r.label !== 0 && r.label !== 1) {
      return { ok: false, error: "Labels must be 0 or 1." };
    }
    if (!Number.isFinite(r.scoreA) || !Number.isFinite(r.scoreB)) {
      return { ok: false, error: "All scores must be finite numbers." };
    }
    if (r.label === 1) {
      posA.push(r.scoreA);
      posB.push(r.scoreB);
    } else {
      negA.push(r.scoreA);
      negB.push(r.scoreB);
    }
  }
  const m = posA.length;
  const n = negA.length;
  if (m < 3 || n < 3) {
    return { ok: false, error: "At least 3 positive (1) and 3 negative (0) cases are required." };
  }

  // Structural components V10 (for positives) and V01 (for negatives)
  const v10A = posA.map((x) => negA.reduce((s, y) => s + psi(x, y), 0) / n);
  const v10B = posB.map((x) => negB.reduce((s, y) => s + psi(x, y), 0) / n);
  const v01A = negA.map((y) => posA.reduce((s, x) => s + psi(x, y), 0) / m);
  const v01B = negB.map((y) => posB.reduce((s, x) => s + psi(x, y), 0) / m);

  const aucA = v10A.reduce((s, v) => s + v, 0) / m;
  const aucB = v10B.reduce((s, v) => s + v, 0) / m;

  const s10 = cov2x2(v10A, v10B);
  const s01 = cov2x2(v01A, v01B);
  const s00 = s10[0][0] / m + s01[0][0] / n;
  const s11 = s10[1][1] / m + s01[1][1] / n;
  const s01Cov = s10[0][1] / m + s01[0][1] / n;

  const seA = Math.sqrt(Math.max(0, s00));
  const seB = Math.sqrt(Math.max(0, s11));
  const diff = aucA - aucB;
  const varDiff = Math.max(0, s00 + s11 - 2 * s01Cov);
  const seDiff = Math.sqrt(varDiff);
  const ciLow = Math.max(-1, diff - 1.96 * seDiff);
  const ciHigh = Math.min(1, diff + 1.96 * seDiff);
  // seDiff = 0 with diff != 0 is complete separation in opposite
  // directions (e.g. AUC 1 vs 0): z is +/-Infinity with p = 0, not z = 0/p = 1.
  const zStat =
    seDiff > 1e-12 ? diff / seDiff : diff === 0 ? 0 : Math.sign(diff) * Infinity;
  const pValue =
    seDiff > 1e-12
      ? Math.max(0, Math.min(1, 2 * (1 - normalCdf(Math.abs(zStat)))))
      : diff === 0
        ? 1
        : 0;
  const fmtP = pValue < 1e-4 && pValue > 0 ? pValue.toExponential(2) : pValue.toFixed(4);

  const tableData: TableData = {
    columns: ["Metric", "Estimate", "Notes"],
    rows: [
      ["AUC (Marker A)", aucA.toFixed(4), `SE = ${seA.toFixed(4)} (${m}+ / ${n}−)`],
      ["AUC (Marker B)", aucB.toFixed(4), `SE = ${seB.toFixed(4)}`],
      ["ΔAUC (A − B)", diff.toFixed(4), `95% CI [${ciLow.toFixed(3)}, ${ciHigh.toFixed(3)}]`],
      ["DeLong z / p", zStat.toFixed(3), `p = ${fmtP}, SE(Δ) = ${seDiff.toFixed(4)}`],
    ],
  };

  return {
    ok: true,
    nPos: m,
    nNeg: n,
    aucA,
    seA,
    aucB,
    seB,
    diff,
    seDiff,
    ciLow,
    ciHigh,
    zStat,
    pValue,
    tableData,
  };
}
