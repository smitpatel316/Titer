// Fisher's log-series alpha diversity index (Roadmap S2-383).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseFisherAlphaText(raw: string): Result<{ counts: number[] }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length < 2) return { ok: false, error: "Enter at least 2 non-negative integer counts." };
  const counts: number[] = [];
  for (const t of toks) {
    const v = Number(t);
    if (!Number.isFinite(v) || !Number.isInteger(v) || v < 0) return { ok: false, error: `Invalid integer count "${t}".` };
    counts.push(v);
  }
  const pos = counts.filter((c) => c > 0);
  const totalN = pos.reduce((s, c) => s + c, 0);
  if (pos.length < 2 || totalN <= pos.length) return { ok: false, error: "Require >=2 positive taxa and total N > S_obs." };
  return { ok: true, counts };
}

export function computeFisherAlpha(input: { counts: number[] }): Result<{
  alpha: number; seAlpha: number; xParam: number; sObs: number; totalN: number; tableData: TableData;
}> {
  const counts = input?.counts;
  if (!Array.isArray(counts) || counts.length < 2 || counts.some((v) => !Number.isFinite(v) || !Number.isInteger(v) || v < 0)) {
    return { ok: false, error: "Provide at least 2 non-negative finite integer counts." };
  }
  const pos = counts.filter((c) => c > 0);
  const sObs = pos.length;
  const totalN = pos.reduce((s, c) => s + c, 0);
  if (sObs < 2 || totalN <= sObs) return { ok: false, error: "Require >=2 positive taxa and total N > S_obs for finite Fisher's alpha." };
  const f = (a: number) => a * Math.log1p(totalN / a) - sObs;
  let lo = 1e-9;
  let hi = sObs;
  while (f(hi) < 0) {
    hi *= 2;
    if (!Number.isFinite(hi) || hi > 1e15) return { ok: false, error: "Fisher's alpha failed to bracket." };
  }
  for (let i = 0; i < 120; i++) {
    const mid = 0.5 * (lo + hi);
    if (f(mid) < 0) lo = mid; else hi = mid;
    if (hi - lo <= 1e-12 * Math.max(1, mid)) break;
  }
  const alpha = 0.5 * (lo + hi);
  const xParam = totalN / (totalN + alpha);
  const dSdA = Math.log1p(totalN / alpha) - xParam;
  if (!Number.isFinite(dSdA) || dSdA <= 0) return { ok: false, error: "Degenerate Fisher's alpha slope." };
  const seAlpha = Math.sqrt(sObs) / dSdA;
  return finiteOk({
    ok: true, alpha, seAlpha, xParam, sObs, totalN,
    tableData: {
      columns: ["Fisher's Alpha Metric", "Value", "Notes"],
      rows: [
        ["Fisher's alpha", alpha.toFixed(4), `S=${sObs}, N=${totalN}`],
        ["SE (alpha)", seAlpha.toFixed(4), "Poisson log-series delta method"],
        ["Parameter x", xParam.toFixed(5), "x = N / (N + alpha)"],
      ],
    },
  });
}
