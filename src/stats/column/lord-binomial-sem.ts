// Lord (1955) conditional binomial score-level SEM and precision band (Roadmap S2-488).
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

export function parseLordBinomialText(raw: string): Result<{ rawScore: number; itemCount: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 2) return { ok: false, error: "Enter 2 numbers: rawScore itemCount (e.g. 38 50)." };
  const [rawScore, itemCount] = tokens.map(strictNum);
  if (!Number.isFinite(rawScore) || !Number.isFinite(itemCount)) {
    return { ok: false, error: "rawScore and itemCount must be finite numbers." };
  }
  return { ok: true, rawScore, itemCount };
}

export interface LordBinomialSemInput {
  rawScore: number;
  itemCount: number;
  confidenceLevel: "0.90" | "0.95" | "0.99";
}

export interface LordBinomialSemResult {
  rawScore: number;
  itemCount: number;
  proportionCorrect: number;
  conditionalSem: number;
  maxMidpointSem: number;
  relativeSemRatio: number;
  bandLow: number;
  bandHigh: number;
  confidenceLevel: string;
  tableData: TableData;
}

export function computeLordBinomialSem(input: LordBinomialSemInput): Result<LordBinomialSemResult> {
  const { rawScore, itemCount, confidenceLevel } = input;
  if (!Number.isInteger(itemCount) || itemCount < 2 || itemCount > 100000) {
    return { ok: false, error: "itemCount (n) must be an integer between 2 and 100000." };
  }
  if (!Number.isInteger(rawScore) || rawScore < 0 || rawScore > itemCount) {
    return { ok: false, error: "rawScore (X) must be an integer within [0, itemCount]." };
  }
  const z = Object.hasOwn(Z_BY_CONF, confidenceLevel) ? Z_BY_CONF[confidenceLevel] : undefined;
  if (z === undefined) {
    return { ok: false, error: "confidenceLevel must be '0.90', '0.95', or '0.99'." };
  }
  const proportionCorrect = rawScore / itemCount;
  const conditionalSem = Math.sqrt((rawScore * (itemCount - rawScore)) / (itemCount - 1));
  const maxMidpointSem = Math.sqrt((itemCount * itemCount) / (4 * (itemCount - 1)));
  const relativeSemRatio = conditionalSem / maxMidpointSem;
  const bandLow = Math.max(0, rawScore - z * conditionalSem);
  const bandHigh = Math.min(itemCount, rawScore + z * conditionalSem);

  return finiteOk({
    ok: true,
    rawScore,
    itemCount,
    proportionCorrect,
    conditionalSem,
    maxMidpointSem,
    relativeSemRatio,
    bandLow,
    bandHigh,
    confidenceLevel,
    tableData: {
      columns: ["Lord Conditional SEM Metric", "Value", "Notes"],
      rows: [
        ["Raw score (X)", rawScore.toFixed(2), `Out of ${String(itemCount)} dichotomous items`],
        ["Item count (n)", String(itemCount), "Lord (1955) binomial error model"],
        ["Proportion correct (p_hat)", proportionCorrect.toFixed(4), "X / n"],
        ["Conditional SEM(X)", conditionalSem.toFixed(4), "sqrt(X * (n - X) / (n - 1))"],
        ["Max midpoint SEM(n/2)", maxMidpointSem.toFixed(4), "Upper bound at X = n / 2"],
        ["Relative SEM ratio", relativeSemRatio.toFixed(4), "SEM(X) / SEM(n/2)"],
        [`Clamped ${Math.round(Number(confidenceLevel) * 100)}% score band`, `[${bandLow.toFixed(2)}, ${bandHigh.toFixed(2)}]`, "Clamped to [0, n]"],
      ],
    },
  });
}
