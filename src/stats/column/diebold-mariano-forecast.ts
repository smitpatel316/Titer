// Diebold-Mariano test of equal predictive accuracy from a loss
// differential series d_t = L(e1) - L(e2), with Newey-West HAC
// long-run variance (Bartlett kernel) (Roadmap S2-241).
import type { TableData } from "../../store/types";
import { normalCdf } from "../distributions";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseLossDiffText(raw: string): Result<{ values: number[] }> {
  const tokens = raw.split(/[,;\t\s]+/).map((t) => t.trim()).filter(Boolean);
  const values: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (/^[+-]?(nan|inf(inity)?)$/i.test(t) || !Number.isFinite(Number(t))) {
      if (i === 0 && /^[a-z]/i.test(t) && !/^(nan|inf(inity)?)$/i.test(t)) continue;
      return { ok: false, error: `Value ${i + 1} is invalid.` };
    }
    values.push(Number(t));
  }
  if (values.length < 10) return { ok: false, error: "Provide at least 10 loss differentials." };
  return { ok: true, values };
}

export interface DmResult {
  n: number;
  meanDiff: number;
  dm: number;
  p: number;
  lags: number;
  tableData: TableData;
}

export function computeDieboldMariano(input: { values: number[]; lags?: number }): Result<DmResult> {
  const values = input?.values;
  if (!Array.isArray(values) || values.length < 10) return { ok: false, error: "Provide at least 10 loss differentials." };
  if (values.length > 50000) return { ok: false, error: "At most 50000 differentials are supported." };
  if (values.some((v) => !Number.isFinite(v))) return { ok: false, error: "All differentials must be finite." };
  const n = values.length;
  const lags = input?.lags ?? Math.max(0, Math.floor(Math.cbrt(n)));
  if (!Number.isInteger(lags) || lags < 0 || lags > 50 || lags >= n) {
    return { ok: false, error: "HAC lags must be an integer in [0, 50] and under n." };
  }
  // DM is scale-invariant; normalize first so 1e200-scale differentials
  // do not overflow the long-run variance to Infinity (which previously
  // returned dm = 0, p = 1 with ok:true) and 1e-200-scale ones do not
  // underflow it to zero.
  const valueScale = Math.max(...values.map((v) => Math.abs(v)));
  if (!(valueScale > 0)) return { ok: false, error: "Loss differentials have no variation." };
  const scaledValues = values.map((v) => v / valueScale);
  const meanScaled = scaledValues.reduce((a, b) => a + b, 0) / n;
  const meanDiff = meanScaled * valueScale;
  const centred = scaledValues.map((v) => v - meanScaled);
  let lrv = centred.reduce((a, v) => a + v * v, 0) / n;
  for (let k = 1; k <= lags; k++) {
    let cov = 0;
    for (let t = k; t < n; t++) cov += centred[t] * centred[t - k];
    lrv += 2 * (1 - k / (lags + 1)) * (cov / n);
  }
  if (!(lrv > 1e-24)) return { ok: false, error: "Loss differentials have no variation." };
  const dm = meanScaled / Math.sqrt(lrv / n);
  const p = 2 * (1 - normalCdf(Math.abs(dm)));
  if (![meanDiff, dm, p].every(Number.isFinite)) {
    return { ok: false, error: "Result is not finite; check input magnitudes." };
  }
  const tableData: TableData = {
    columns: ["Diebold-Mariano forecast comparison", "Value"],
    rows: [
      ["Forecasts / HAC lags", `${n} / ${lags}`],
      ["Mean loss differential (model 1 - model 2)", meanDiff.toPrecision(5)],
      ["DM statistic", `${dm.toPrecision(5)}, p=${p.toPrecision(3)}`],
      ["Note", "Positive mean differential favours model 2; Newey-West Bartlett HAC variance"],
    ],
  };
  return { ok: true, n, meanDiff, dm, p, lags, tableData };
}
