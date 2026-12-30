// Kendall's tau-a concordance metric with tie disclosure (Roadmap S2-325).
import type { TableData } from "../../store/types";
import { normalCdf } from "../distributions";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseKendallTauAPairsText(raw: string): Result<{ x: number[]; y: number[] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 5) {
    return { ok: false, error: "Enter at least 5 paired rows: x y." };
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

export interface KendallTauAResult {
  n: number;
  concordant: number;
  discordant: number;
  tiesX: number;
  tiesY: number;
  scoreS: number;
  totalPairs: number;
  tauA: number;
  zScore: number;
  pValue: number;
  tableData: TableData;
}

export function computeKendallTauAExact(input: {
  x: number[];
  y: number[];
}): Result<KendallTauAResult> {
  const { x, y } = input ?? {};
  if (!Array.isArray(x) || !Array.isArray(y) || x.length < 5 || x.length !== y.length) {
    return { ok: false, error: "Provide two equal-length arrays with at least 5 finite pairs." };
  }
  if (x.some((v) => !Number.isFinite(v)) || y.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All observations must be finite numbers." };
  }
  const n = x.length;
  let concordant = 0;
  let discordant = 0;
  let tiesX = 0;
  let tiesY = 0;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const dx = x[j] - x[i];
      const dy = y[j] - y[i];
      if (dx === 0 && dy === 0) {
        tiesX++;
        tiesY++;
      } else if (dx === 0) {
        tiesX++;
      } else if (dy === 0) {
        tiesY++;
      } else if (dx * dy > 0) {
        concordant++;
      } else {
        discordant++;
      }
    }
  }
  const totalPairs = (n * (n - 1)) / 2;
  const scoreS = concordant - discordant;
  const tauA = scoreS / totalPairs;
  const varS = (n * (n - 1) * (2 * n + 5)) / 18;
  const zScore = scoreS / Math.sqrt(varS);
  const pValue = Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(zScore)))));

  const tableData: TableData = {
    columns: ["Kendall τ-a Metric", "Value", "Note"],
    rows: [
      ["Pairs (n / C / D)", `${n} / ${concordant} / ${discordant}`, `Total pairs = ${totalPairs}`],
      ["Ties (X / Y)", `${tiesX} / ${tiesY}`, "Not penalized in τ-a denom."],
      ["Kendall τ-a / z", `${tauA.toFixed(4)} / ${zScore.toFixed(4)}`, `S = ${scoreS}`],
      ["Two-sided p-value", pValue < 1e-6 ? "< 0.000001" : pValue.toFixed(6), pValue < 0.05 ? "Reject independence" : "Retain H₀"],
    ],
  };

  return finiteOk({ ok: true, n, concordant, discordant, tiesX, tiesY, scoreS, totalPairs, tauA, zScore, pValue, tableData });
}
