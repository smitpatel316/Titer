// Wald-Wolfowitz Runs Test, Turning-Point Cyclical Test & Von Neumann Ratio (Roadmap S2-200).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseSequenceValuesText(raw: string): Result<{ values: number[] }> {
  const toks = raw.split(/[,\t;\s]+/).map((s) => s.trim()).filter(Boolean);
  if (toks.length < 6) return { ok: false, error: "Provide at least 6 numeric values in sequence order." };
  const values: number[] = [];
  for (const tok of toks) {
    const n = Number(tok);
    if (!Number.isFinite(n)) return { ok: false, error: `Invalid numeric token "${tok}".` };
    values.push(n);
  }
  return { ok: true, values };
}

function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const poly = t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const pdf = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
  return z >= 0 ? 1 - pdf * poly : pdf * poly;
}

export interface RunsTurningResult {
  n: number;
  median: number;
  runs: number;
  expectedRuns: number;
  runsZ: number;
  runsP: number;
  turningPoints: number;
  expectedTurning: number;
  turningZ: number;
  turningP: number;
  vonNeumannEta: number;
  tableData: TableData;
}

export function computeNelsonRunsWaldWolfowitz(input: { values: number[] }): Result<RunsTurningResult> {
  const values = input?.values;
  if (!Array.isArray(values) || values.length < 6 || values.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "Provide at least 6 finite numeric observations." };
  }
  const n = values.length;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(n / 2);
  const med = n % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;

  const signs = values.filter((v) => v !== med).map((v) => (v > med ? 1 : -1));
  const nPos = signs.filter((s) => s === 1).length;
  const nNeg = signs.length - nPos;
  if (nPos < 2 || nNeg < 2) return { ok: false, error: "Need at least 2 observations above and 2 below the median." };
  let runs = 1;
  for (let i = 1; i < signs.length; i++) if (signs[i] !== signs[i - 1]) runs++;
  const m = nPos + nNeg;
  const expectedRuns = (2 * nPos * nNeg) / m + 1;
  const varRuns = (2 * nPos * nNeg * (2 * nPos * nNeg - m)) / (m * m * (m - 1));
  const runsZ = varRuns > 1e-12 ? (runs - expectedRuns) / Math.sqrt(varRuns) : 0;
  const runsP = Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(runsZ)))));

  let turningPoints = 0;
  for (let i = 1; i < n - 1; i++) {
    if ((values[i] > values[i - 1] && values[i] > values[i + 1]) || (values[i] < values[i - 1] && values[i] < values[i + 1])) {
      turningPoints++;
    }
  }
  const expectedTurning = (2 * (n - 2)) / 3;
  const varTurning = (16 * n - 29) / 90;
  const turningZ = varTurning > 0 ? (turningPoints - expectedTurning) / Math.sqrt(varTurning) : 0;
  const turningP = Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(turningZ)))));

  const mean = values.reduce((a, b) => a + b, 0) / n;
  const ssTot = values.reduce((s, v) => s + (v - mean) ** 2, 0);
  const ssDiff = values.slice(1).reduce((s, v, i) => s + (v - values[i]) ** 2, 0);
  const vonNeumannEta = ssTot > 0 ? ssDiff / ssTot : 2; // absolute floor fabricated eta=2 at micro scale

  const tableData: TableData = {
    columns: ["Randomness Test", "Statistic", "p-value / Note"],
    rows: [
      ["Wald-Wolfowitz Runs", `R=${runs} (E=${expectedRuns.toFixed(1)}, Z=${runsZ.toFixed(2)})`, runsP.toFixed(4)],
      ["Turning Points", `T=${turningPoints} (E=${expectedTurning.toFixed(1)}, Z=${turningZ.toFixed(2)})`, turningP.toFixed(4)],
      ["Von Neumann η", vonNeumannEta.toFixed(3), "Randomness ≈ 2.0"],
    ],
  };

  return { ok: true, n, median: med, runs, expectedRuns, runsZ, runsP, turningPoints, expectedTurning, turningZ, turningP, vonNeumannEta, tableData };
}
