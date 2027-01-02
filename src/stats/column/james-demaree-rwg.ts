// James, Demaree & Wolf (1984) within-group interrater agreement r_WG & r_WG(J) (Roadmap S2-485).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseJamesDemareeVarsText(raw: string): Result<{ itemVariances: number[] }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length < 1) return { ok: false, error: "Enter at least 1 observed item variance (e.g. 0.45 0.52 0.38)." };
  if (tokens.length > 500) return { ok: false, error: "At most 500 item variances supported." };
  const itemVariances: number[] = [];
  for (const tok of tokens) {
    const v = strictNum(tok);
    if (!Number.isFinite(v) || v < 0) return { ok: false, error: "Every item variance must be a finite number >= 0." };
    itemVariances.push(v);
  }
  return { ok: true, itemVariances };
}

export interface JamesDemareeRwgInput {
  itemVariances: number[];
  scalePoints: number;
}

export interface JamesDemareeRwgResult {
  itemCount: number;
  scalePoints: number;
  nullUniformVariance: number;
  meanObservedVariance: number;
  varianceRatio: number;
  rwgRaw: number;
  rwgTruncated: number;
  rwgJ: number;
  exceedsNullVariance: boolean;
  agreementBand: string;
  tableData: TableData;
}

export function computeJamesDemareeRwg(input: JamesDemareeRwgInput): Result<JamesDemareeRwgResult> {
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
  const varianceRatio = Math.min(Number.MAX_VALUE, meanObservedVariance / nullUniformVariance); // saturate auxiliary ratio; truncated rWG stays exact
  const rwgRaw = 1 - varianceRatio;
  const exceedsNullVariance = varianceRatio > 1;
  const rwgTruncated = exceedsNullVariance ? 0 : rwgRaw;
  const rwgJ = exceedsNullVariance
    ? 0
    : (j * (1 - varianceRatio)) / (j * (1 - varianceRatio) + varianceRatio);
  const ref = j > 1 ? rwgJ : rwgTruncated;
  const agreementBand = ref > 0.90
    ? "Very strong agreement (>0.90)"
    : ref > 0.70
      ? "Strong agreement (0.71-0.90)"
      : ref > 0.50
        ? "Moderate agreement (0.51-0.70)"
        : ref > 0.30
          ? "Weak agreement (0.31-0.50)"
          : "Lack of agreement (<=0.30)";

  return finiteOk({
    ok: true,
    itemCount: j,
    scalePoints,
    nullUniformVariance,
    meanObservedVariance,
    varianceRatio,
    rwgRaw,
    rwgTruncated,
    rwgJ,
    exceedsNullVariance,
    agreementBand,
    tableData: {
      columns: ["James-Demaree r_WG Metric", "Value", "Notes"],
      rows: [
        ["Items (J)", String(j), "Number of items averaged"],
        ["Scale points (A)", String(scalePoints), "Discrete Likert/rating categories"],
        ["Uniform null variance (sigma_EU^2)", nullUniformVariance.toFixed(4), "(A^2 - 1) / 12"],
        ["Mean observed variance (s_x^2)", meanObservedVariance >= 1000000 || meanObservedVariance <= -1000000 ? meanObservedVariance.toExponential(4) : meanObservedVariance.toFixed(4), "Mean of item variances"],
        ["Variance ratio (s_x^2 / sigma_EU^2)", varianceRatio >= 1000000 || varianceRatio <= -1000000 ? varianceRatio.toExponential(4) : varianceRatio.toFixed(4), exceedsNullVariance ? "Exceeds uniform null (truncated to 0)" : "Within uniform null"],
        ["r_WG (raw)", rwgRaw >= 1000000 || rwgRaw <= -1000000 ? rwgRaw.toExponential(4) : rwgRaw.toFixed(4), "1 - s_x^2 / sigma_EU^2"],
        ["r_WG (truncated [0,1])", rwgTruncated.toFixed(4), "max(0, r_WG)"],
        ["r_WG(J) multi-item", rwgJ.toFixed(4), agreementBand],
      ],
    },
  });
}
