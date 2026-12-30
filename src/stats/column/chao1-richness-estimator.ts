// Bias-corrected Chao1 asymptotic richness estimator (Roadmap S2-360).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseChao1CountsText(raw: string): Result<{ counts: number[] }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length < 2) return { ok: false, error: "Enter at least 2 non-negative integer counts." };
  const counts: number[] = [];
  for (const t of toks) {
    const v = Number(t);
    if (!Number.isFinite(v) || !Number.isInteger(v) || v < 0) return { ok: false, error: `Invalid integer count "${t}".` };
    counts.push(v);
  }
  if (!counts.some((c) => c > 0)) return { ok: false, error: "At least one count must be > 0." };
  return { ok: true, counts };
}

export function computeChao1Richness(input: { counts: number[] }): Result<{
  sObs: number; totalN: number; singletons: number; doubletons: number; chao1: number; se: number; completenessPct: number; tableData: TableData;
}> {
  const counts = input?.counts;
  if (!Array.isArray(counts) || counts.length < 2 || counts.some((v) => !Number.isFinite(v) || !Number.isInteger(v) || v < 0)) {
    return { ok: false, error: "Provide at least 2 non-negative finite integer counts." };
  }
  const obs = counts.filter((c) => c > 0);
  if (obs.length === 0) return { ok: false, error: "At least one taxon count must be > 0." };
  const sObs = obs.length;
  const totalN = obs.reduce((s, c) => s + c, 0);
  const singletons = obs.filter((c) => c === 1).length;
  const doubletons = obs.filter((c) => c === 2).length;
  const chao1 = sObs + (singletons * (singletons - 1)) / (2 * (doubletons + 1));
  let varTerm = 0;
  if (singletons > 0 && doubletons > 0) {
    // Variance of the bias-corrected estimator actually reported above
    // (Chao et al./SPADE), not the classic f1^2/(2 f2) variance.
    const f1 = singletons, f2 = doubletons;
    varTerm = (f1 * (f1 - 1)) / (2 * (f2 + 1))
      + (f1 * Math.pow(2 * f1 - 1, 2)) / (4 * Math.pow(f2 + 1, 2))
      + (f1 * f1 * f2 * Math.pow(f1 - 1, 2)) / (4 * Math.pow(f2 + 1, 4));
  } else if (singletons > 0) {
    varTerm = (singletons * (singletons - 1)) / 2 + (singletons * Math.pow(2 * singletons - 1, 2)) / 4 - Math.pow(singletons, 4) / (4 * chao1);
  }
  const se = Math.sqrt(Math.max(0, varTerm));
  const completenessPct = chao1 > 0 ? Math.min(100, (sObs / chao1) * 100) : 100;
  return finiteOk({ ok: true, sObs, totalN, singletons, doubletons, chao1, se, completenessPct, tableData: {
    columns: ["Chao1 Richness Metric", "Value", "Notes"],
    rows: [
      ["Observed Richness (S_obs)", String(sObs), `N=${totalN} reads/individuals`],
      ["Singletons / Doubletons", `${singletons} / ${doubletons}`, "f₁ / f₂ counts"],
      ["Chao1 (bias-corrected)", `${chao1.toFixed(2)} ± ${se.toFixed(2)}`, `Completeness ${completenessPct.toFixed(1)}%`],
    ],
  }});
}
