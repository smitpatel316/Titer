// Process Capability Indices (Cp, Cpk, Cpm, Pp, Ppk) & OOS PPM (Roadmap S2-188).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseCapabilityValuesText(raw: string): Result<{ values: number[] }> {
  const toks = raw.split(/[,\t;\s]+/).map((s) => s.trim()).filter(Boolean);
  if (toks.length < 5) return { ok: false, error: "Provide at least 5 numeric measurements." };
  const values: number[] = [];
  for (const tok of toks) {
    const n = Number(tok);
    if (!Number.isFinite(n)) return { ok: false, error: `Invalid numeric token "${tok}".` };
    values.push(n);
  }
  return { ok: true, values };
}

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const poly = t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const pdf = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
  return z >= 0 ? 1 - pdf * poly : pdf * poly;
}

export interface ProcessCapabilityResult {
  n: number;
  mean: number;
  sigmaOverall: number;
  sigmaWithin: number;
  cp: number;
  cpu: number;
  cpl: number;
  cpk: number;
  cpkCiLo: number;
  cpkCiHi: number;
  cpm: number;
  pp: number;
  ppk: number;
  sigmaLevel: number;
  ppmBelowLsl: number;
  ppmAboveUsl: number;
  ppmTotal: number;
  tableData: TableData;
}

export function computeProcessCapabilityCpk(input: {
  values: number[];
  lsl: number;
  usl: number;
  target?: number;
}): Result<ProcessCapabilityResult> {
  const { values, lsl, usl } = input ?? {};
  if (!Array.isArray(values) || values.length < 5 || values.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "Provide at least 5 finite numeric measurements." };
  }
  if (!Number.isFinite(lsl) || !Number.isFinite(usl) || usl <= lsl) {
    return { ok: false, error: "Require finite LSL and USL with USL > LSL." };
  }
  if (input?.target !== undefined && !Number.isFinite(input.target)) {
    return { ok: false, error: "target must be finite when supplied." };
  }
  const target = input?.target ?? (lsl + usl) / 2;
  const n = values.length;
  const mean = values.reduce((s, x) => s + x, 0) / n;
  const variance = values.reduce((s, x) => s + (x - mean) * (x - mean), 0) / (n - 1);
  const sigmaOverall = Math.sqrt(variance);
  if (sigmaOverall <= 0) return { ok: false, error: "Measurement variance is zero." };

  let mrSum = 0;
  for (let i = 1; i < n; i++) mrSum += Math.abs(values[i] - values[i - 1]);
  const sigmaWithin = (mrSum / (n - 1)) / 1.128;
  if (sigmaWithin <= 0) return { ok: false, error: "Within-subgroup (moving-range) variance is zero." };

  const specWidth = usl - lsl;
  const cp = specWidth / (6 * sigmaWithin);
  const cpu = (usl - mean) / (3 * sigmaWithin);
  const cpl = (mean - lsl) / (3 * sigmaWithin);
  const cpk = Math.min(cpu, cpl);

  const pp = specWidth / (6 * sigmaOverall);
  const ppu = (usl - mean) / (3 * sigmaOverall);
  const ppl = (mean - lsl) / (3 * sigmaOverall);
  const ppk = Math.min(ppu, ppl);

  const cpm = specWidth / (6 * Math.sqrt(variance + (mean - target) * (mean - target)));

  // Bissell (1990) approximate 95% CI for Cpk
  const seCpk = Math.sqrt(1 / (9 * n) + (cpk * cpk) / (2 * (n - 1)));
  const cpkCiLo = cpk - 1.95996398454005 * seCpk;
  const cpkCiHi = cpk + 1.95996398454005 * seCpk;
  const sigmaLevel = 3 * cpk;

  const ppmBelowLsl = normalCdf((lsl - mean) / sigmaOverall) * 1e6;
  const ppmAboveUsl = (1 - normalCdf((usl - mean) / sigmaOverall)) * 1e6;
  const ppmTotal = ppmBelowLsl + ppmAboveUsl;

  const tableData: TableData = {
    columns: ["Index / Metric", "Value", "Note"],
    rows: [
      ["Mean / σ_within / σ_overall", `${mean.toFixed(3)} / ${sigmaWithin.toFixed(3)} / ${sigmaOverall.toFixed(3)}`, `n=${n}`],
      ["Cp / Cpk", `${cp.toFixed(3)} / ${cpk.toFixed(3)}`, `95% CI [${cpkCiLo.toFixed(3)}, ${cpkCiHi.toFixed(3)}]`],
      ["Pp / Ppk / Cpm", `${pp.toFixed(3)} / ${ppk.toFixed(3)} / ${cpm.toFixed(3)}`, `Target=${target.toFixed(2)}`],
      ["Sigma Level", `${sigmaLevel.toFixed(2)}σ`, cpk >= 1.33 ? "Capable (>=1.33)" : "Review (<1.33)"],
      ["Expected OOS (PPM)", ppmTotal.toFixed(1), `<LSL=${ppmBelowLsl.toFixed(1)}, >USL=${ppmAboveUsl.toFixed(1)}`],
    ],
  };

  return {
    ok: true, n, mean, sigmaOverall, sigmaWithin, cp, cpu, cpl, cpk, cpkCiLo, cpkCiHi,
    cpm, pp, ppk, sigmaLevel, ppmBelowLsl, ppmAboveUsl, ppmTotal, tableData,
  };
}
