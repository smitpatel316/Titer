// DNA methylation beta values and M-values: per-CpG delta-beta
// between case and control, mean M-value difference (log2 odds),
// and hyper/hypomethylated site counts at |delta-beta| >= 0.2
// (Roadmap S2-238). Betas are clamped to [0.001, 0.999] for the
// M-value transform so exact 0/1 calls stay finite.
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface MethylationSite { caseBeta: number; controlBeta: number }

export function parseMethylationText(raw: string): Result<{ sites: MethylationSite[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const sites: MethylationSite[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,;\t\s]+/).filter(Boolean);
    if (parts.length !== 2) return { ok: false, error: `Row ${i + 1} must be: case beta, control beta.` };
    if (parts.some((t) => /^[+-]?(nan|inf(inity)?)$/i.test(t) || !Number.isFinite(Number(t)))) {
      if (i === 0 && parts.every((t) => /^[a-z]/i.test(t) && !/^(nan|inf(inity)?)$/i.test(t))) continue;
      return { ok: false, error: `Row ${i + 1} contains an invalid value.` };
    }
    sites.push({ caseBeta: Number(parts[0]), controlBeta: Number(parts[1]) });
  }
  if (sites.length < 3) return { ok: false, error: "Provide at least 3 CpG sites." };
  return { ok: true, sites };
}

const clampBeta = (b: number) => Math.min(0.999, Math.max(0.001, b));
export const betaToM = (b: number) => Math.log2(clampBeta(b) / (1 - clampBeta(b)));

export interface MethylationResult {
  sites: number;
  meanDeltaBeta: number;
  meanDeltaM: number;
  hyper: number;
  hypo: number;
  tableData: TableData;
}

export function computeMethylationBetaM(input: { sites: MethylationSite[] }): Result<MethylationResult> {
  const sites = input?.sites;
  if (!Array.isArray(sites) || sites.length < 3) return { ok: false, error: "Provide at least 3 CpG sites." };
  if (sites.length > 50000) return { ok: false, error: "At most 50000 sites are supported." };
  if (sites.some((s) => ![s?.caseBeta, s?.controlBeta].every((v) => Number.isFinite(v) && v >= 0 && v <= 1))) {
    return { ok: false, error: "Beta values must lie in [0, 1]." };
  }
  const deltas = sites.map((s) => s.caseBeta - s.controlBeta);
  const meanDeltaBeta = deltas.reduce((a, b) => a + b, 0) / sites.length;
  const meanDeltaM = sites.reduce((a, s) => a + betaToM(s.caseBeta) - betaToM(s.controlBeta), 0) / sites.length;
  // Epsilon so an exact 0.2 delta computed as e.g. 0.7 - 0.5
  // (= 0.19999999999999996) still counts at the >= 0.2 threshold.
  const hyper = deltas.filter((d) => d >= 0.2 - 1e-12).length;
  const hypo = deltas.filter((d) => d <= -0.2 + 1e-12).length;
  if (![meanDeltaBeta, meanDeltaM].every(Number.isFinite)) {
    return { ok: false, error: "Result is not finite; check input magnitudes." };
  }
  const tableData: TableData = {
    columns: ["DNA methylation beta / M-value", "Value"],
    rows: [
      ["CpG sites", String(sites.length)],
      ["Mean delta-beta (case - control)", meanDeltaBeta.toPrecision(4)],
      ["Mean delta-M (log2 odds)", meanDeltaM.toPrecision(4)],
      ["Hyper / hypo sites (|delta-beta| >= 0.2)", `${hyper} / ${hypo}`],
      ["Note", "M = log2(beta/(1-beta)), beta clamped to [0.001, 0.999]"],
    ],
  };
  return { ok: true, sites: sites.length, meanDeltaBeta, meanDeltaM, hyper, hypo, tableData };
}
