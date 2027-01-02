// Lindell, Brandt & Whitney (1999) unbiased multi-item interrater agreement r*_WG(J) (Roadmap S2-491).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseLindellVarsText(raw: string): Result<{ itemVariances: number[] }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length < 1) return { ok: false, error: "Enter at least 1 observed item variance (e.g. 0.42 0.55 0.39 0.48)." };
  if (tokens.length > 500) return { ok: false, error: "At most 500 item variances supported." };
  const itemVariances: number[] = [];
  for (const tok of tokens) {
    const v = strictNum(tok);
    if (!Number.isFinite(v) || v < 0) return { ok: false, error: "Every item variance must be finite and >= 0." };
    itemVariances.push(v);
  }
  return { ok: true, itemVariances };
}

export interface LindellRwgStarInput {
  itemVariances: number[];
  scalePoints: number;
}

export interface LindellRwgStarResult {
  itemCount: number;
  scalePoints: number;
  nullUniformVariance: number;
  maxDissensusVariance: number;
  meanObservedVariance: number;
  rwgStar: number;
  rwgStarMinBound: number;
  rwgJClassical: number;
  inflationDifference: number;
  tableData: TableData;
}

export function computeLindellRwgStar(input: LindellRwgStarInput): Result<LindellRwgStarResult> {
  const { itemVariances, scalePoints } = input;
  if (!Array.isArray(itemVariances) || itemVariances.length < 1 || itemVariances.length > 500) {
    return { ok: false, error: "itemVariances must contain 1 to 500 finite numbers >= 0." };
  }
  if (!Number.isInteger(scalePoints) || scalePoints < 2 || scalePoints > 1000) {
    return { ok: false, error: "scalePoints (A) must be an integer between 2 and 1000." };
  }
  let maxV = 0;
  for (const v of itemVariances) {
    if (!Number.isFinite(v) || v < 0) return { ok: false, error: "Every item variance must be finite and >= 0." };
    if (v > maxV) maxV = v;
  }
  const j = itemVariances.length;
  const meanObservedVariance = maxV === 0
    ? 0
    : maxV * (itemVariances.reduce((acc, v) => acc + v / maxV, 0) / j);
  const nullUniformVariance = (scalePoints * scalePoints - 1) / 12;
  const maxDissensusVariance = ((scalePoints - 1) * (scalePoints - 1)) / 4;
  const q = meanObservedVariance / nullUniformVariance;
  const rwgStar = 1 - q;
  const rwgStarMinBound = 1 - maxDissensusVariance / nullUniformVariance;
  const rwgJClassical = q > 1 ? 0 : (j * (1 - q)) / (j * (1 - q) + q);
  const inflationDifference = rwgJClassical - rwgStar;

  return finiteOk({
    ok: true,
    itemCount: j,
    scalePoints,
    nullUniformVariance,
    maxDissensusVariance,
    meanObservedVariance,
    rwgStar,
    rwgStarMinBound,
    rwgJClassical,
    inflationDifference,
    tableData: {
      columns: ["Lindell r*_WG(J) Metric", "Value", "Notes"],
      rows: [
        ["Items (J) / Scale points (A)", `${String(j)} / ${String(scalePoints)}`, "Unbiased across item count J"],
        ["Uniform null variance (sigma_EU^2)", nullUniformVariance.toFixed(4), "(A^2 - 1) / 12"],
        ["Max dissensus variance (sigma_MV^2)", maxDissensusVariance.toFixed(4), "(A - 1)^2 / 4 (50/50 endpoints)"],
        ["Mean observed item variance", meanObservedVariance.toFixed(4), "Average of item variances"],
        ["Lindell r*_WG(J)", rwgStar.toFixed(4), "1 - mean(s_j^2) / sigma_EU^2 (untruncated)"],
        ["Theoretical lower bound (max dissensus)", rwgStarMinBound.toFixed(4), "1 - sigma_MV^2 / sigma_EU^2"],
        ["Classical James-Demaree r_WG(J)", rwgJClassical.toFixed(4), `Inflation delta: ${inflationDifference >= 0 ? "+" : ""}${inflationDifference.toFixed(4)}`],
      ],
    },
  });
}
