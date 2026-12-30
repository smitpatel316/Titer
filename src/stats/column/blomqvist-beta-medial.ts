// Blomqvist's medial correlation coefficient beta (Roadmap S2-322).
import type { TableData } from "../../store/types";
import { normalCdf } from "../distributions";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseBlomqvistPairsText(raw: string): Result<{ x: number[]; y: number[] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 6) {
    return { ok: false, error: "Enter at least 6 paired rows: x y." };
  }
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\t,;]+|\s+/).filter(Boolean);
    if (parts.length !== 2) {
      return { ok: false, error: `Row ${i + 1}: expected exactly 2 numbers (x y).` };
    }
    const a = Number(parts[0]);
    const b = Number(parts[1]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) {
      return { ok: false, error: `Row ${i + 1}: invalid finite number.` };
    }
    x.push(a);
    y.push(b);
  }
  return finiteOk({ ok: true, x, y });
}

function median(vals: number[]): number {
  const s = [...vals].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  // a/2 + b/2: (a + b) / 2 overflows to Infinity for large
  // same-sign middles, which then rendered into the table (sweep195).
  return s.length % 2 === 1 ? s[m] : s[m - 1] / 2 + s[m] / 2;
}

export interface BlomqvistResult {
  nTotal: number;
  nEff: number;
  concordant: number;
  discordant: number;
  beta: number;
  se: number;
  zScore: number;
  pValue: number;
  tableData: TableData;
}

export function computeBlomqvistBetaMedial(input: {
  x: number[];
  y: number[];
}): Result<BlomqvistResult> {
  const { x, y } = input ?? {};
  if (!Array.isArray(x) || !Array.isArray(y) || x.length < 6 || x.length !== y.length) {
    return { ok: false, error: "Provide two equal-length arrays with at least 6 finite pairs." };
  }
  if (x.some((v) => !Number.isFinite(v)) || y.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All observations must be finite numbers." };
  }
  const mx = median(x);
  const my = median(y);
  let concordant = 0;
  let discordant = 0;
  for (let i = 0; i < x.length; i++) {
    const dx = x[i] - mx;
    const dy = y[i] - my;
    if (dx === 0 || dy === 0) continue;
    // Compare signs, never dx * dy: the product underflows to 0 at
    // tiny scales (1e-200 * 1e-200), counting concordant pairs as
    // discordant and flipping beta to -1 (sweep195).
    if ((dx > 0) === (dy > 0)) concordant++;
    else discordant++;
  }
  const nEff = concordant + discordant;
  if (nEff < 4) {
    return { ok: false, error: "At least 4 non-tied off-median pairs are required." };
  }
  const beta = (concordant - discordant) / nEff;
  // Null standard error, consistent with z = beta / se: the old
  // sqrt((1-beta^2)/n) read SE = 0 at |beta| = 1 next to a finite
  // z, an inconsistent pair (sweep195).
  const se = 1 / Math.sqrt(nEff);
  const zScore = beta / se;
  const pValue = Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(zScore)))));

  const tableData: TableData = {
    columns: ["Blomqvist Medial Metric", "Value", "Note"],
    rows: [
      ["Pairs (total / effective)", `${x.length} / ${nEff}`, "Median ties excluded"],
      ["Concordant / Discordant", `${concordant} / ${discordant}`, `med(X)=${mx.toFixed(2)}, med(Y)=${my.toFixed(2)}`],
      ["Blomqvist β / SE (H₀)", `${beta.toFixed(4)} / ${se.toFixed(4)}`, "(n₁ - n₂) / n_eff"],
      ["z-score / Two-sided p", `${zScore.toFixed(4)} / ${pValue < 1e-6 ? "< 0.000001" : pValue.toFixed(6)}`, pValue < 0.05 ? "Reject H₀: β=0" : "Retain H₀"],
    ],
  };

  return finiteOk({ ok: true, nTotal: x.length, nEff, concordant, discordant, beta, se, zScore, pValue, tableData });
}
