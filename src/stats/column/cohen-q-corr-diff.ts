// Cohen (1988) q independent correlation-difference effect size, Fisher-z test & CI (Roadmap S2-493).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


const Z_BY_CONF: Record<string, number> = {
  "0.90": 1.6448536269514722,
  "0.95": 1.959963984540054,
  "0.99": 2.5758293035489004,
};

function erfcApprox(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const r = t * Math.exp(
    -z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
  );
  return x >= 0 ? r : 2 - r;
}

export function parseCohenQText(raw: string): Result<{ r1: number; n1: number; r2: number; n2: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 numbers: r1 n1 r2 n2 (e.g. 0.65 80 0.35 75)." };
  const [r1, n1, r2, n2] = tokens.map(strictNum);
  if (![r1, n1, r2, n2].every(Number.isFinite)) return { ok: false, error: "r1, n1, r2, n2 must be finite numbers." };
  return { ok: true, r1, n1, r2, n2 };
}

export interface CohenQCorrDiffInput {
  r1: number;
  n1: number;
  r2: number;
  n2: number;
  confidenceLevel: "0.90" | "0.95" | "0.99";
}

export interface CohenQCorrDiffResult {
  r1: number;
  n1: number;
  r2: number;
  n2: number;
  z1: number;
  z2: number;
  cohenQ: number;
  seQ: number;
  zStat: number;
  pValueTwoSided: number;
  ciLow: number;
  ciHigh: number;
  magnitudeBand: string;
  tableData: TableData;
}

export function computeCohenQCorrDiff(input: CohenQCorrDiffInput): Result<CohenQCorrDiffResult> {
  const { r1, n1, r2, n2, confidenceLevel } = input;
  if (!Number.isFinite(r1) || r1 <= -1 || r1 >= 1) return { ok: false, error: "r1 must be strictly in (-1, 1)." };
  if (!Number.isFinite(r2) || r2 <= -1 || r2 >= 1) return { ok: false, error: "r2 must be strictly in (-1, 1)." };
  if (!Number.isInteger(n1) || n1 < 4) return { ok: false, error: "n1 must be an integer >= 4." };
  if (!Number.isInteger(n2) || n2 < 4) return { ok: false, error: "n2 must be an integer >= 4." };
  const zCrit = Z_BY_CONF[confidenceLevel];
  if (zCrit === undefined) return { ok: false, error: "confidenceLevel must be '0.90', '0.95', or '0.99'." };

  const z1 = Math.atanh(r1);
  const z2 = Math.atanh(r2);
  const cohenQ = z1 - z2;
  const seQ = Math.sqrt(1 / (n1 - 3) + 1 / (n2 - 3));
  const zStat = cohenQ / seQ;
  const pValueTwoSided = Math.min(1, Math.max(0, erfcApprox(Math.abs(zStat) / Math.SQRT2)));
  const ciLow = cohenQ - zCrit * seQ;
  const ciHigh = cohenQ + zCrit * seQ;
  const aq = Math.abs(cohenQ);
  const magnitudeBand = aq >= 0.50
    ? "Large (|q| >= 0.50)"
    : aq >= 0.30
      ? "Medium (0.30 <= |q| < 0.50)"
      : aq >= 0.10
        ? "Small (0.10 <= |q| < 0.30)"
        : "Negligible (|q| < 0.10)";

  return finiteOk({
    ok: true,
    r1, n1, r2, n2, z1, z2, cohenQ, seQ, zStat, pValueTwoSided, ciLow, ciHigh, magnitudeBand,
    tableData: {
      columns: ["Cohen q Correlation-Difference Metric", "Value", "Notes"],
      rows: [
        ["Sample 1 (r_1, n_1) / Fisher z_1", `${r1.toFixed(4)} (n=${String(n1)}) / ${z1.toFixed(4)}`, "Independent correlation 1"],
        ["Sample 2 (r_2, n_2) / Fisher z_2", `${r2.toFixed(4)} (n=${String(n2)}) / ${z2.toFixed(4)}`, "Independent correlation 2"],
        ["Cohen q (z_1 - z_2)", cohenQ.toFixed(4), magnitudeBand],
        ["Standard error SE(q)", seQ.toFixed(4), "sqrt(1/(n_1-3) + 1/(n_2-3))"],
        ["Wald Z / two-sided p-value", `${zStat.toFixed(4)} / ${pValueTwoSided.toExponential(3)}`, "Two-sample Fisher-z test"],
        [`${Math.round(Number(confidenceLevel) * 100)}% CI for q`, `[${ciLow.toFixed(4)}, ${ciHigh.toFixed(4)}]`, "q +/- z * SE(q)"],
      ],
    },
  });
}
