// Harrison directional beta turnover beta_H and beta_{-1} (Roadmap S2-394).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseHarrisonText(raw: string): Result<{ gamma: number; siteAlphas: number[] }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length < 3) return { ok: false, error: "Enter gamma followed by at least 2 site alpha counts." };
  const vals = toks.map(Number);
  if (vals.some((v) => !Number.isFinite(v) || !Number.isInteger(v) || v < 1)) {
    return { ok: false, error: "Gamma and all site alphas must be positive integers." };
  }
  const [gamma, ...siteAlphas] = vals;
  const maxA = siteAlphas.reduce((m, v) => Math.max(m, v), -Infinity);
  const sumA = siteAlphas.reduce((s, a) => s + a, 0);
  if (gamma < maxA || gamma > sumA) return { ok: false, error: `Gamma must lie in [${maxA}, ${sumA}].` };
  return { ok: true, gamma, siteAlphas };
}

export function computeHarrisonBeta(input: { gamma: number; siteAlphas: number[] }): Result<{
  betaH: number; betaMinus1: number; meanAlpha: number; maxAlpha: number; nSites: number; tableData: TableData;
}> {
  const gamma = input?.gamma;
  const siteAlphas = input?.siteAlphas;
  if (!Number.isFinite(gamma) || !Number.isInteger(gamma) || gamma < 1) {
    return { ok: false, error: "Gamma must be a positive finite integer." };
  }
  if (!Array.isArray(siteAlphas) || siteAlphas.length < 2 || siteAlphas.some((a) => !Number.isFinite(a) || !Number.isInteger(a) || a < 1)) {
    return { ok: false, error: "Provide at least 2 positive finite integer site alphas." };
  }
  const maxAlpha = siteAlphas.reduce((m, v) => Math.max(m, v), -Infinity);
  const sumA = siteAlphas.reduce((s, a) => s + a, 0);
  if (gamma < maxAlpha || gamma > sumA) return { ok: false, error: `Gamma must lie in [${maxAlpha}, ${sumA}].` };
  const nSites = siteAlphas.length;
  const meanAlpha = sumA / nSites;
  const betaH = (gamma / meanAlpha - 1) / (nSites - 1);
  const betaMinus1 = (gamma / maxAlpha - 1) / (nSites - 1);
  return finiteOk({
    ok: true, betaH, betaMinus1, meanAlpha, maxAlpha, nSites,
    tableData: {
      columns: ["Harrison Beta Metric", "Value", "Notes"],
      rows: [
        ["beta_H (mean)", betaH.toFixed(4), "((gamma/mean)-1)/(N-1)"],
        ["beta_{-1} (max)", betaMinus1.toFixed(4), "((gamma/max)-1)/(N-1)"],
        ["Sites / gamma", `${nSites} / ${gamma}`, `max(alpha)=${maxAlpha}`],
      ],
    },
  });
}
