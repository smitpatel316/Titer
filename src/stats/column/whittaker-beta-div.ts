// Whittaker beta diversity beta_W = gamma / mean(alpha) - 1 (Roadmap S2-392).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseWhittakerText(raw: string): Result<{ gamma: number; siteAlphas: number[] }> {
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

export function computeWhittakerBeta(input: { gamma: number; siteAlphas: number[] }): Result<{
  betaW: number; effectiveTurnovers: number; meanAlpha: number; gamma: number; nSites: number; tableData: TableData;
}> {
  const gamma = input?.gamma;
  const siteAlphas = input?.siteAlphas;
  if (!Number.isFinite(gamma) || !Number.isInteger(gamma) || gamma < 1) {
    return { ok: false, error: "Gamma must be a positive finite integer." };
  }
  if (!Array.isArray(siteAlphas) || siteAlphas.length < 2 || siteAlphas.some((a) => !Number.isFinite(a) || !Number.isInteger(a) || a < 1)) {
    return { ok: false, error: "Provide at least 2 positive finite integer site alphas." };
  }
  const maxA = siteAlphas.reduce((m, v) => Math.max(m, v), -Infinity);
  const sumA = siteAlphas.reduce((s, a) => s + a, 0);
  if (gamma < maxA || gamma > sumA) return { ok: false, error: `Gamma must lie in [${maxA}, ${sumA}].` };
  const meanAlpha = sumA / siteAlphas.length;
  const effectiveTurnovers = gamma / meanAlpha;
  const betaW = effectiveTurnovers - 1;
  return finiteOk({
    ok: true, betaW, effectiveTurnovers, meanAlpha, gamma, nSites: siteAlphas.length,
    tableData: {
      columns: ["Whittaker Beta Metric", "Value", "Notes"],
      rows: [
        ["beta_W", betaW.toFixed(4), "gamma / mean(alpha) - 1"],
        ["Effective turnovers", effectiveTurnovers.toFixed(4), `${siteAlphas.length} sites`],
        ["mean(alpha)", meanAlpha.toFixed(3), `gamma=${gamma}`],
      ],
    },
  });
}
