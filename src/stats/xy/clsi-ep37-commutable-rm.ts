// CLSI EP37 / IFCC difference-in-bias commutability evaluation (Roadmap S2-310).
import type { TableData } from "../../store/types";
import { centralTQuantile } from "../distributions";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface Ep37Pair {
  x: number;
  y: number;
}

export function parseEp37PairsText(raw: string): Result<{ pairs: Ep37Pair[] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 10) {
    return { ok: false, error: "Enter at least 10 clinical patient pairs (methodX, methodY)." };
  }
  const pairs: Ep37Pair[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\t,;]+|\s+/).filter(Boolean);
    if (parts.length !== 2) {
      return { ok: false, error: `Row ${i + 1}: expected exactly 2 finite numbers (methodX methodY).` };
    }
    const x = Number(parts[0]);
    const y = Number(parts[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return { ok: false, error: `Row ${i + 1}: values must be finite numbers.` };
    }
    pairs.push({ x, y });
  }
  return finiteOk({ ok: true, pairs });
}

export type Ep37Verdict = "COMMUTABLE" | "NON-COMMUTABLE" | "INCONCLUSIVE";

export interface ClsiEp37Result {
  n: number;
  biasCs: number;
  sdCs: number;
  biasRm: number;
  diffInBias: number;
  expandedU: number;
  ciLow: number;
  ciHigh: number;
  maxAllowableC: number;
  verdict: Ep37Verdict;
  tableData: TableData;
}

export function computeClsiEp37CommutableRm(input: {
  pairs: Ep37Pair[];
  xRm: number;
  yRm: number;
  maxAllowableC: number;
  uRm?: number;
  alpha?: number;
}): Result<ClsiEp37Result> {
  const pairs = input?.pairs;
  const xRm = input?.xRm;
  const yRm = input?.yRm;
  const maxAllowableC = input?.maxAllowableC;
  const uRm = input?.uRm ?? 0;
  const alpha = input?.alpha ?? 0.05;

  if (!Array.isArray(pairs) || pairs.length < 10) {
    return { ok: false, error: "Provide at least 10 paired clinical sample measurements." };
  }
  if (![xRm, yRm].every(Number.isFinite)) {
    return { ok: false, error: "Reference material values (xRM, yRM) must be finite." };
  }
  if (!Number.isFinite(maxAllowableC) || maxAllowableC <= 0) {
    return { ok: false, error: "Maximum allowable commutability bias (C) must be > 0." };
  }
  if (!Number.isFinite(uRm) || uRm < 0) {
    return { ok: false, error: "RM bias standard uncertainty (uRM) must be >= 0." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 0.5) {
    return { ok: false, error: "Significance level α must lie in (0, 0.5)." };
  }
  const biases: number[] = [];
  for (let i = 0; i < pairs.length; i++) {
    const p = pairs[i];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      return { ok: false, error: `Pair ${i + 1}: values must be finite.` };
    }
    biases.push(p.y - p.x);
  }
  const n = biases.length;
  const biasCs = biases.reduce((s, v) => s + v, 0) / n;
  const varCs = biases.reduce((s, v) => s + (v - biasCs) * (v - biasCs), 0) / (n - 1);
  const sdCs = Math.sqrt(varCs);
  const biasRm = yRm - xRm;
  const diffInBias = biasRm - biasCs;
  const tCrit = centralTQuantile(1 - alpha / 2, n - 1);
  const expandedU = tCrit * Math.sqrt(varCs / n + uRm * uRm);
  const ciLow = diffInBias - expandedU;
  const ciHigh = diffInBias + expandedU;

  let verdict: Ep37Verdict = "INCONCLUSIVE";
  if (ciLow >= -maxAllowableC && ciHigh <= maxAllowableC) {
    verdict = "COMMUTABLE";
  } else if (ciLow > maxAllowableC || ciHigh < -maxAllowableC) {
    verdict = "NON-COMMUTABLE";
  }

  const fmt = (v: number) => String(Number(v.toPrecision(4)));
  const tableData: TableData = {
    columns: ["CLSI EP37 Diff-in-Bias", "Value", "Verdict"],
    rows: [
      ["Clinical Mean Bias / SD (n)", `${fmt(biasCs)} / ${fmt(sdCs)} (n=${n})`, "y − x"],
      ["RM Bias / Diff-in-Bias (D)", `${fmt(biasRm)} / ${fmt(diffInBias)}`, `C = ±${maxAllowableC}`],
      [`${Number(((1 - alpha) * 100).toFixed(3))}% CI (D ± U)`, `[${fmt(ciLow)}, ${fmt(ciHigh)}]`, verdict],
    ],
  };

  return finiteOk({ ok: true, n, biasCs, sdCs, biasRm, diffInBias, expandedU, ciLow, ciHigh, maxAllowableC, verdict, tableData });
}
