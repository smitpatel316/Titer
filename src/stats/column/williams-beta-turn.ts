// Williams (1996) beta turnover beta_{-3} = 1 - max(alpha)/gamma (Roadmap S2-396).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseWilliamsText(raw: string): Result<{ gamma: number; siteAlphas: number[] }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length < 3) return { ok: false, error: "Enter gamma followed by at least 2 site alpha counts." };
  const vals = toks.map(Number);
  if (vals.some((v) => !Number.isFinite(v) || !Number.isInteger(v) || v < 1)) {
    return { ok: false, error: "Gamma and all site alphas must be positive integers." };
  }
  const [gamma, ...siteAlphas] = vals;
  const maxA = siteAlphas.reduce((m, a) => Math.max(m, a), 0);
  const sumScaled = siteAlphas.reduce((s, a) => s + a / maxA, 0);
  if (gamma < maxA || gamma / maxA > sumScaled) return { ok: false, error: `Gamma must be >= max(alpha)=${maxA} and <= sum(alpha).` };
  return { ok: true, gamma, siteAlphas };
}

export function computeWilliamsBeta(input: { gamma: number; siteAlphas: number[] }): Result<{
  betaMinus3: number; betaGl: number; maxAlpha: number; gamma: number; nSites: number; tableData: TableData;
}> {
  const gamma = input?.gamma;
  const siteAlphas = input?.siteAlphas;
  if (!Number.isFinite(gamma) || !Number.isInteger(gamma) || gamma < 1) {
    return { ok: false, error: "Gamma must be a positive finite integer." };
  }
  if (!Array.isArray(siteAlphas) || siteAlphas.length < 2 || siteAlphas.some((a) => !Number.isFinite(a) || !Number.isInteger(a) || a < 1)) {
    return { ok: false, error: "Provide at least 2 positive finite integer site alphas." };
  }
  const maxAlpha = siteAlphas.reduce((m, a) => Math.max(m, a), 0);
  const sumScaled = siteAlphas.reduce((s, a) => s + a / maxAlpha, 0);
  if (gamma < maxAlpha || gamma / maxAlpha > sumScaled) return { ok: false, error: `Gamma must be >= max(alpha)=${maxAlpha} and <= sum(alpha).` };
  const betaMinus3 = 1 - maxAlpha / gamma;
  const meanAlpha = Math.min(maxAlpha, (sumScaled / siteAlphas.length) * maxAlpha);
  const betaGl = Math.max(0, gamma - meanAlpha);
  return finiteOk({
    ok: true, betaMinus3, betaGl, maxAlpha, gamma, nSites: siteAlphas.length,
    tableData: {
      columns: ["Williams Beta Metric", "Value", "Notes"],
      rows: [
        ["beta_{-3}", betaMinus3.toFixed(4), "1 - max(alpha) / gamma"],
        ["Complementarity", String(betaGl), "gamma - mean(alpha)"],
        ["Sites / gamma", `${siteAlphas.length} / ${gamma}`, `max(alpha)=${maxAlpha}`],
      ],
    },
  });
}
