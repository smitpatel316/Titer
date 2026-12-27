// Mass Spectrometry Peptide Mass, ESI m/z, Charge Deconvolution & ppm Error (Roadmap D4-30).
import type { TableData } from "../store/types";

export const PROTON_MASS = 1.007276466621;
const H2O_MONO = 18.010564684;
const H2O_AVG = 18.01528;

export function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

const AA_MONO: Record<string, number> = {
  G: 57.0214637236,
  A: 71.0371137878,
  S: 87.0320284099,
  P: 97.052763852,
  V: 99.0684139162,
  T: 101.0476784741,
  C: 103.009184505,
  I: 113.0840640446,
  L: 113.0840640446,
  N: 114.0429274472,
  D: 115.026943032,
  Q: 128.0585775114,
  K: 128.0949630506,
  E: 129.0425930962,
  M: 131.0404846334,
  H: 137.0589118624,
  F: 147.0684139162,
  R: 156.101111026,
  Y: 163.0633285383,
  W: 186.0793129535,
};

const AA_AVG: Record<string, number> = {
  G: 57.0513,
  A: 71.0779,
  S: 87.0773,
  P: 97.1152,
  V: 99.1311,
  T: 101.1039,
  C: 103.1429,
  I: 113.1576,
  L: 113.1576,
  N: 114.1026,
  D: 115.0874,
  Q: 128.1292,
  K: 128.1723,
  E: 129.114,
  M: 131.1961,
  H: 137.1393,
  F: 147.1739,
  R: 156.1857,
  Y: 163.1733,
  W: 186.2099,
};

const KD_HYDRO: Record<string, number> = {
  I: 4.5, V: 4.2, L: 3.8, F: 2.8, C: 2.5, M: 1.9, A: 1.8, G: -0.4, T: -0.7, S: -0.8,
  W: -0.9, Y: -1.3, P: -1.6, H: -3.2, E: -3.5, Q: -3.5, D: -3.5, N: -3.5, K: -3.9, R: -4.5,
};

const PKA_NTERM = 9.69;
const PKA_CTERM = 2.34;
const PKA_POS: Record<string, number> = { H: 6.0, K: 10.53, R: 12.48 };
const PKA_NEG: Record<string, number> = { D: 3.86, E: 4.25, C: 8.33, Y: 10.07 };

export interface CalcError {
  ok: false;
  error: string;
}

export interface PeptidePropertiesSuccess {
  ok: true;
  sequence: string;
  length: number;
  monoisotopicMassDa: number;
  averageMassDa: number;
  mzSeries: { z: number; mz: number }[];
  gravy: number;
  netChargeAtPh: number;
  isoelectricPoint: number;
  tableData: TableData;
}

export type PeptidePropertiesResult = PeptidePropertiesSuccess | CalcError;

function netCharge(seq: string, ph: number): number {
  let q = 1 / (1 + Math.pow(10, ph - PKA_NTERM)) - 1 / (1 + Math.pow(10, PKA_CTERM - ph));
  for (let i = 0; i < seq.length; i++) {
    const aa = seq[i];
    if (PKA_POS[aa] !== undefined) {
      q += 1 / (1 + Math.pow(10, ph - PKA_POS[aa]));
    } else if (PKA_NEG[aa] !== undefined) {
      q -= 1 / (1 + Math.pow(10, PKA_NEG[aa] - ph));
    }
  }
  return q;
}

export function computePeptideProperties(input: {
  sequence: string;
  ph?: number;
}): PeptidePropertiesResult {
  const ph = input.ph ?? 7.4;
  if (!Number.isFinite(ph) || ph < 0 || ph > 14) {
    return { ok: false, error: "pH must be between 0 and 14." };
  }
  const sequence = input.sequence.replace(/\s+/g, "").toUpperCase();
  if (!sequence) {
    return { ok: false, error: "Enter a peptide sequence (1-letter amino acid codes)." };
  }

  let mono = H2O_MONO;
  let avg = H2O_AVG;
  let hydro = 0;
  for (let i = 0; i < sequence.length; i++) {
    const aa = sequence[i];
    if (AA_MONO[aa] === undefined) {
      return { ok: false, error: `Invalid amino acid code "${aa}" at position ${i + 1}.` };
    }
    mono += AA_MONO[aa];
    avg += AA_AVG[aa];
    hydro += KD_HYDRO[aa];
  }

  const gravy = hydro / sequence.length;
  const netChargeAtPh = netCharge(sequence, ph);

  let lo = 0;
  let hi = 14;
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    if (netCharge(sequence, mid) > 0) lo = mid;
    else hi = mid;
  }
  const isoelectricPoint = 0.5 * (lo + hi);

  const mzSeries = [1, 2, 3, 4].map((z) => ({
    z,
    mz: (mono + z * PROTON_MASS) / z,
  }));

  const tableData: TableData = {
    columns: ["Property", "Value", "Units / Notes"],
    rows: [
      ["Sequence", sequence, `${sequence.length} aa`],
      ["Monoisotopic Mass", mono.toFixed(4), "Da"],
      ["Average Mass", avg.toFixed(3), "Da"],
      ["pI (Bjellqvist)", isoelectricPoint.toFixed(2), `Charge @ pH ${ph}: ${netChargeAtPh.toFixed(2)}`],
      ["GRAVY Hydropathy", gravy.toFixed(3), "Kyte-Doolittle"],
      ...mzSeries.map((m): (string | null)[] => [`[M+${m.z}H]^${m.z}+`, m.mz.toFixed(4), "m/z"]),
    ],
  };

  return {
    ok: true,
    sequence,
    length: sequence.length,
    monoisotopicMassDa: mono,
    averageMassDa: avg,
    mzSeries,
    gravy,
    netChargeAtPh,
    isoelectricPoint,
    tableData,
  };
}

export interface ChargeDeconvSuccess {
  ok: true;
  chargeZ: number;
  zFloat: number;
  zResidual: number;
  neutralMassDa: number;
  massFromHighDa: number;
  massFromLowDa: number;
  tableData: TableData;
}

export type ChargeDeconvResult = ChargeDeconvSuccess | CalcError;

export function computeChargeDeconvolution(input: {
  mzHigh: number;
  mzLow: number;
}): ChargeDeconvResult {
  const { mzHigh, mzLow } = input;
  if (!Number.isFinite(mzHigh) || !Number.isFinite(mzLow)) {
    return { ok: false, error: "Both adjacent m/z peaks must be finite numbers." };
  }
  if (mzLow <= PROTON_MASS || mzHigh <= mzLow) {
    return { ok: false, error: "Require mzHigh > mzLow > proton mass (1.0073)." };
  }

  const zFloat = (mzLow - PROTON_MASS) / (mzHigh - mzLow);
  const chargeZ = Math.round(zFloat);
  if (chargeZ < 1) {
    return { ok: false, error: "Inferred charge state must be >= 1." };
  }
  const zResidual = Math.abs(zFloat - chargeZ);
  const massFromHighDa = chargeZ * (mzHigh - PROTON_MASS);
  const massFromLowDa = (chargeZ + 1) * (mzLow - PROTON_MASS);
  const neutralMassDa = 0.5 * (massFromHighDa + massFromLowDa);

  const tableData: TableData = {
    columns: ["Metric", "Value", "Notes"],
    rows: [
      ["Inferred Charge (z)", `+${chargeZ}`, `Raw z = ${zFloat.toFixed(3)} (Δ = ${zResidual.toFixed(3)})`],
      ["Neutral Mass (M)", neutralMassDa.toFixed(2), "Da (averaged)"],
      ["From High Peak", massFromHighDa.toFixed(2), `z = +${chargeZ} @ ${mzHigh}`],
      ["From Low Peak", massFromLowDa.toFixed(2), `z = +${chargeZ + 1} @ ${mzLow}`],
    ],
  };

  return { ok: true, chargeZ, zFloat, zResidual, neutralMassDa, massFromHighDa, massFromLowDa, tableData };
}

export interface PpmErrorSuccess {
  ok: true;
  deltaDa: number;
  deltaMda: number;
  ppmError: number;
  withinTolerance: boolean;
  tableData: TableData;
}

export type PpmErrorResult = PpmErrorSuccess | CalcError;

export function computePpmMassError(input: {
  observedMz: number;
  theoreticalMz: number;
  tolerancePpm?: number;
}): PpmErrorResult {
  const { observedMz, theoreticalMz, tolerancePpm = 5 } = input;
  if (!Number.isFinite(observedMz) || observedMz <= 0 || !Number.isFinite(theoreticalMz) || theoreticalMz <= 0) {
    return { ok: false, error: "Observed and theoretical m/z must be > 0." };
  }
  if (!Number.isFinite(tolerancePpm) || tolerancePpm <= 0) {
    return { ok: false, error: "Tolerance (ppm) must be > 0." };
  }

  const deltaDa = observedMz - theoreticalMz;
  const deltaMda = deltaDa * 1000;
  const ppmError = (deltaDa / theoreticalMz) * 1e6;
  const withinTolerance = Math.abs(ppmError) <= tolerancePpm;

  const tableData: TableData = {
    columns: ["Metric", "Value", "Units / Status"],
    rows: [
      ["Observed m/z", observedMz.toFixed(5), "m/z"],
      ["Theoretical m/z", theoreticalMz.toFixed(5), "m/z"],
      ["Mass Error (ppm)", `${ppmError >= 0 ? "+" : ""}${ppmError.toFixed(2)}`, withinTolerance ? `Pass (≤ ±${tolerancePpm} ppm)` : `Fail (> ±${tolerancePpm} ppm)`],
      ["Mass Error (mDa)", deltaMda.toFixed(3), "mDa"],
    ],
  };

  return { ok: true, deltaDa, deltaMda, ppmError, withinTolerance, tableData };
}
