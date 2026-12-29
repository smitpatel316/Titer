// Prediction error metrics: RMSE, MAE, bias, R^2 and MAPE for
// observed/predicted pairs (Roadmap S2-253).
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export interface ObsPred { observed: number; predicted: number }
export function parseObservedPredictedText(raw: string): Result<{ pairs: ObsPred[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const pairs: ObsPred[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (i === 0 && /^observed\s*[,;\t ]\s*predicted$/i.test(lines[i])) continue;
    const parts = lines[i].split(/[,;\t ]+/).filter(Boolean);
    if (parts.length !== 2 || parts.some((p) => !Number.isFinite(Number(p)) || /^[+-]?(nan|inf)/i.test(p)))
      return { ok: false, error: `Row ${i + 1} must be two finite numbers (observed, predicted).` };
    pairs.push({ observed: Number(parts[0]), predicted: Number(parts[1]) });
  }
  if (pairs.length < 2) return { ok: false, error: "Provide at least 2 pairs." };
  return { ok: true, pairs };
}
export interface PredictionErrorResult {
  n: number; rmse: number; mae: number; bias: number;
  r2: number | null; mapePct: number | null; tableData: TableData;
}
export function computePredictionErrorMetrics(input: { pairs: ObsPred[] }): Result<PredictionErrorResult> {
  const pairs = input?.pairs;
  if (!Array.isArray(pairs) || pairs.length < 2) return { ok: false, error: "Provide at least 2 pairs." };
  if (pairs.length > 50000) return { ok: false, error: "At most 50000 pairs are supported." };
  if (pairs.some((p) => !Number.isFinite(p?.observed) || !Number.isFinite(p?.predicted)))
    return { ok: false, error: "All observed and predicted values must be finite." };
  const n = pairs.length;
  // Scale errors/observed by their maxima so squares neither overflow
  // nor underflow; ratios (R^2, MAPE) are scale-free, RMSE/MAE/bias
  // rescale back.
  const errs = pairs.map((p) => (p.predicted / 2 - p.observed / 2) * 2);
  const errScale = errs.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
  const obsScale = pairs.reduce((a, p) => Math.max(a, Math.abs(p.observed)), 0);
  const scaledErr = errs.map((e) => (errScale > 0 ? e / errScale : 0));
  const rmse = errScale * Math.sqrt(scaledErr.reduce((a, e) => a + e * e, 0) / n);
  const mae = errScale * (scaledErr.reduce((a, e) => a + Math.abs(e), 0) / n);
  const bias = errScale * (scaledErr.reduce((a, e) => a + e, 0) / n);
  let r2: number | null = null;
  if (obsScale > 0) {
    const obs = pairs.map((p) => p.observed / obsScale);
    const meanObs = obs.reduce((a, b) => a + b, 0) / n;
    const sst = obs.reduce((a, v) => a + (v - meanObs) ** 2, 0);
    if (sst > 0) {
      const sseScaled = scaledErr.reduce((a, e) => a + e * e, 0);
      r2 = 1 - (errScale / obsScale) ** 2 * sseScaled / sst;
      if (!Number.isFinite(r2)) r2 = null;
    }
  }
  const mapeRaw = pairs.some((p) => p.observed === 0) ? null
    : 100 * pairs.reduce((a, p) => a + Math.abs((p.predicted / p.observed) - 1), 0) / n;
  // Like R^2 above, an unrepresentable MAPE (tiny observed, huge ratio)
  // degrades to n/a instead of discarding finite RMSE/MAE/bias.
  const mapePct = mapeRaw !== null && Number.isFinite(mapeRaw) ? mapeRaw : null;
  if (![rmse, mae, bias].every(Number.isFinite))
    return { ok: false, error: "Result is not finite; check input magnitudes." };
  return { ok: true, n, rmse, mae, bias, r2, mapePct, tableData: {
    columns: ["Prediction error metrics", "Value"],
    rows: [["Pairs", String(n)],
      ["RMSE", rmse.toPrecision(5)], ["MAE", mae.toPrecision(5)],
      ["Bias (mean predicted - observed)", bias.toPrecision(5)],
      ["R2 (vs mean observed)", r2 === null ? "n/a (constant observed or overflow)" : r2.toPrecision(4)],
      ["MAPE %", mapePct === null ? "n/a (zero observed or overflow)" : mapePct.toPrecision(4)],
      ["Note", "Positive bias = systematic over-prediction"]],
  } };
}
