// Antibody Format Valency, Bivalent Avidity C_eff & k_off Residence Time (Roadmap D4-106).
import type { TableData } from "../store/types";

export type Result<T> = { ok: true } & T | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const FORMATS: Record<string, { mwKda: number; valency: number }> = {
  IgG: { mwKda: 150, valency: 2 },
  Fab: { mwKda: 50, valency: 1 },
  "F(ab')2": { mwKda: 100, valency: 2 },
  scFv: { mwKda: 27, valency: 1 },
  VHH: { mwKda: 15, valency: 1 },
  IgM: { mwKda: 970, valency: 10 },
};
const AVOGADRO = 6.02214076e23;
const R_KCAL = 1.98720425864083e-3;

export interface FormatValencyResult {
  format: string;
  mwKda: number;
  valency: number;
  molarityUm: number;
  paratopeUm: number;
  moleculesPerMl: number;
  tableData: TableData;
}

export function computeFormatValency(input: {
  format?: string;
  concMgMl: number;
  mwKda?: number;
  valency?: number;
}): Result<FormatValencyResult> {
  const { format = "IgG", concMgMl, mwKda, valency } = input ?? {};
  if (!Number.isFinite(concMgMl) || concMgMl < 0) return { ok: false, error: "concMgMl must be >= 0." };
  const preset = Object.prototype.hasOwnProperty.call(FORMATS, format) ? FORMATS[format] : undefined;
  const mw = mwKda ?? preset?.mwKda;
  const val = valency ?? preset?.valency;
  if (!preset && (mw === undefined || val === undefined)) {
    return { ok: false, error: `Unknown format "${format}"; use one of ${Object.keys(FORMATS).join(", ")} or supply mwKda and valency.` };
  }
  if (!Number.isFinite(mw!) || mw! <= 0) return { ok: false, error: "mwKda must be > 0." };
  if (!Number.isFinite(val!) || val! <= 0 || !Number.isInteger(val!)) return { ok: false, error: "valency must be a positive integer." };
  const molarityUm = (concMgMl / mw!) * 1000;
  const paratopeUm = molarityUm * val!;
  const moleculesPerMl = molarityUm * 1e-9 * AVOGADRO;
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Format", `${format} (${mw} kDa, valency ${val})`],
      ["Molarity (µM)", molarityUm.toFixed(4)],
      ["Paratope Conc (µM)", paratopeUm.toFixed(4)],
      ["Molecules / mL", moleculesPerMl.toExponential(3)],
    ],
  };
  return { ok: true, format, mwKda: mw!, valency: val!, molarityUm, paratopeUm, moleculesPerMl, tableData };
}

export interface AvidityCeffResult {
  kdAppM: number;
  enhancementBeta: number;
  ddgAvidityKcalMol: number;
  tableData: TableData;
}

export function computeAvidityCeff(input: {
  kdMonoM: number;
  cEffM: number;
  tempC?: number;
}): Result<AvidityCeffResult> {
  const { kdMonoM, cEffM, tempC = 25 } = input ?? {};
  if (!Number.isFinite(kdMonoM) || kdMonoM <= 0) return { ok: false, error: "kdMonoM must be > 0 M." };
  if (!Number.isFinite(cEffM) || cEffM <= 0) return { ok: false, error: "cEffM must be > 0 M." };
  if (!Number.isFinite(tempC) || tempC < -10 || tempC > 100) return { ok: false, error: "tempC must be in [-10, 100] °C." };
  const kdAppM = Math.min(kdMonoM, (kdMonoM * kdMonoM) / cEffM);
  const enhancementBeta = kdMonoM / kdAppM;
  const tK = tempC + 273.15;
  const ddgAvidityKcalMol = R_KCAL * tK * Math.log(kdAppM / kdMonoM);
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Apparent Kd (nM)", (kdAppM * 1e9).toExponential(3)],
      ["Avidity enhancement (β)", enhancementBeta.toFixed(2)],
      ["ΔΔG_avidity (kcal/mol)", ddgAvidityKcalMol.toFixed(3)],
    ],
  };
  return { ok: true, kdAppM, enhancementBeta, ddgAvidityKcalMol, tableData };
}

export interface AffinityKoffResult {
  kdM: number;
  pKd: number;
  residenceTimeS: number;
  tHalfDissocS: number;
  deltaGKcalMol: number;
  tableData: TableData;
}

export function computeAffinityKoff(input: {
  kOnM1S1: number;
  kOffS1: number;
  tempC?: number;
}): Result<AffinityKoffResult> {
  const { kOnM1S1, kOffS1, tempC = 25 } = input ?? {};
  if (!Number.isFinite(kOnM1S1) || kOnM1S1 <= 0) return { ok: false, error: "k_on must be > 0 M⁻¹s⁻¹." };
  if (!Number.isFinite(kOffS1) || kOffS1 <= 0) return { ok: false, error: "k_off must be > 0 s⁻¹." };
  if (!Number.isFinite(tempC) || tempC < -10 || tempC > 100) return { ok: false, error: "tempC must be in [-10, 100] °C." };
  const kdM = kOffS1 / kOnM1S1;
  const pKd = -Math.log10(kdM);
  const residenceTimeS = 1 / kOffS1;
  const tHalfDissocS = Math.LN2 / kOffS1;
  const deltaGKcalMol = R_KCAL * (tempC + 273.15) * Math.log(kdM);
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["K_D (nM)", (kdM * 1e9).toFixed(4)],
      ["pK_D", pKd.toFixed(3)],
      ["Residence time τ (s)", residenceTimeS.toFixed(2)],
      ["Dissociative t½ (s)", tHalfDissocS.toFixed(2)],
      ["ΔG° (kcal/mol)", deltaGKcalMol.toFixed(3)],
    ],
  };
  return { ok: true, kdM, pKd, residenceTimeS, tHalfDissocS, deltaGKcalMol, tableData };
}
