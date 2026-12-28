// Strict IUPAC Peptide Net Charge/pI, Pace 280 nm Extinction & Kyte-Doolittle Hydropathy (Roadmap D4-89).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

const VALID_AA_RE = /^[ACDEFGHIKLMNPQRSTVWY]+$/;

// Average residue molecular masses (Da)
const AA_MASS: Record<string, number> = {
  A: 71.0788, C: 103.1388, D: 115.0886, E: 129.1155, F: 147.1766,
  G: 57.0519, H: 137.1411, I: 113.1594, K: 128.1741, L: 113.1594,
  M: 131.1926, N: 114.1038, P: 97.1167, Q: 128.1307, R: 156.1875,
  S: 87.0782, T: 101.1051, V: 99.1326, W: 186.2132, Y: 163.176,
};
const H2O_MASS = 18.01528;

// EMBOSS/Bjellqvist standard pKa values
const PKA_NTERM = 8.6;
const PKA_CTERM = 3.6;
const PKA_POS: Record<string, number> = { H: 6.5, K: 10.8, R: 12.5 };
const PKA_NEG: Record<string, number> = { D: 3.9, E: 4.1, C: 8.5, Y: 10.1 };

// Kyte-Doolittle hydropathy scale
const KD_SCALE: Record<string, number> = {
  A: 1.8, C: 2.5, D: -3.5, E: -3.5, F: 2.8,
  G: -0.4, H: -3.2, I: 4.5, K: -3.9, L: 3.8,
  M: 1.9, N: -3.5, P: -1.6, Q: -3.5, R: -4.5,
  S: -0.8, T: -0.7, V: 4.2, W: -0.9, Y: -1.3,
};

function validateSequence(raw: string): { ok: true; seq: string; mwDa: number; counts: Record<string, number> } | { ok: false; error: string } {
  if (typeof raw !== "string") return { ok: false, error: "Sequence must be a string." };
  const seq = raw.trim().toUpperCase();
  if (seq.length === 0) return { ok: false, error: "Enter a peptide sequence using the 20 standard IUPAC amino acids." };
  if (!VALID_AA_RE.test(seq)) {
    const bad = [...new Set(seq.split("").filter((ch) => !(ch in AA_MASS)))].slice(0, 6).join(", ");
    return { ok: false, error: `Invalid amino acid symbol(s): ${bad}. Use standard 20-letter IUPAC codes only.` };
  }
  const counts: Record<string, number> = {};
  let mwDa = H2O_MASS;
  for (const ch of seq) {
    counts[ch] = (counts[ch] ?? 0) + 1;
    mwDa += AA_MASS[ch];
  }
  return { ok: true, seq, mwDa, counts };
}

function netChargeAtPh(counts: Record<string, number>, ph: number): number {
  let pos = 1 / (1 + 10 ** (ph - PKA_NTERM));
  for (const [aa, pka] of Object.entries(PKA_POS)) {
    const n = counts[aa] ?? 0;
    if (n > 0) pos += n / (1 + 10 ** (ph - pka));
  }
  let neg = 1 / (1 + 10 ** (PKA_CTERM - ph));
  for (const [aa, pka] of Object.entries(PKA_NEG)) {
    const n = counts[aa] ?? 0;
    if (n > 0) neg += n / (1 + 10 ** (pka - ph));
  }
  return pos - neg;
}

export type PeptideChargePiResult =
  | {
      ok: true;
      length: number;
      mwDa: number;
      ph: number;
      netCharge: number;
      pi: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computePeptideChargePi(input: { sequence: string; ph?: number }): PeptideChargePiResult {
  const { sequence, ph = 7.4 } = input;
  if (!Number.isFinite(ph) || ph < 0 || ph > 14) {
    return { ok: false, error: "pH must lie in [0, 14]." };
  }
  const parsed = validateSequence(sequence);
  if (!parsed.ok) return parsed;
  const { seq, mwDa, counts } = parsed;

  const netCharge = netChargeAtPh(counts, ph);
  let lo = 0;
  let hi = 14;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (netChargeAtPh(counts, mid) > 0) lo = mid;
    else hi = mid;
  }
  const pi = (lo + hi) / 2;
  // Sweep 185: poly-Arg peptides are still net-positive at pH 14, so
  // the bisection clamps at 14; label it as a bound, not an exact pI.
  const piAboveRange = netChargeAtPh(counts, 14) > 0;

  return {
    ok: true,
    length: seq.length,
    mwDa,
    ph,
    netCharge,
    pi,
    tableData: {
      columns: ["Property", "Value", "Units / Note"],
      rows: [
        ["Length", String(seq.length), "residues"],
        ["Average MW", mwDa.toFixed(2), "Da"],
        ["Isoelectric Point (pI)", piAboveRange ? ">14.00" : pi.toFixed(2), piAboveRange ? "still net-positive at pH 14 (EMBOSS pKa set)" : "EMBOSS pKa set"],
        [`Net Charge @ pH ${ph.toFixed(2)}`, netCharge.toFixed(2), "elementary charges"],
      ],
    },
  };
}

export type PeptideExtinctionResult =
  | {
      ok: true;
      length: number;
      mwDa: number;
      nTrp: number;
      nTyr: number;
      nCys: number;
      cystines: number;
      epsilon280M: number;
      a280At1MgMl: number;
      concMgMl: number | null;
      expectedA280: number | null;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computePeptideExtinction(input: {
  sequence: string;
  cystines?: number;
  concMgMl?: number;
}): PeptideExtinctionResult {
  const { sequence, cystines = 0, concMgMl } = input;
  const parsed = validateSequence(sequence);
  if (!parsed.ok) return parsed;
  const { seq, mwDa, counts } = parsed;
  const nTrp = counts.W ?? 0;
  const nTyr = counts.Y ?? 0;
  const nCys = counts.C ?? 0;
  const maxCystines = Math.floor(nCys / 2);

  if (!Number.isInteger(cystines) || cystines < 0 || cystines > maxCystines) {
    return {
      ok: false,
      error: `Disulfide bond count (cystines) must be an integer in [0, ${maxCystines}] for ${nCys} Cys residue(s).`,
    };
  }
  if (concMgMl !== undefined && (!Number.isFinite(concMgMl) || concMgMl < 0)) {
    return { ok: false, error: "Concentration (mg/mL) must be finite and >= 0." };
  }

  // Pace et al. (1995): e280 = 5500*W + 1490*Y + 125*SS
  const epsilon280M = 5500 * nTrp + 1490 * nTyr + 125 * cystines;
  const a280At1MgMl = epsilon280M / mwDa;
  const expectedA280 = concMgMl !== undefined ? a280At1MgMl * concMgMl : null;

  return {
    ok: true,
    length: seq.length,
    mwDa,
    nTrp,
    nTyr,
    nCys,
    cystines,
    epsilon280M,
    a280At1MgMl,
    concMgMl: concMgMl ?? null,
    expectedA280,
    tableData: {
      columns: ["Property", "Value", "Units / Note"],
      rows: [
        ["W / Y / C / SS", `${nTrp} / ${nTyr} / ${nCys} / ${cystines}`, "counts"],
        ["ε₂₈₀ (molar)", String(epsilon280M), "M⁻¹·cm⁻¹"],
        ["Abs 0.1% (1 mg/mL)", a280At1MgMl.toFixed(4), "1 cm path"],
        ...(expectedA280 !== null
          ? [["Expected A₂₈₀", expectedA280.toFixed(4), `at ${concMgMl} mg/mL`]]
          : []),
      ],
    },
  };
}

export type PeptideHydropathyResult =
  | {
      ok: true;
      length: number;
      gravy: number;
      aliphaticIndex: number;
      hydrophobicPct: number;
      aromaticPct: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computePeptideHydropathy(input: { sequence: string }): PeptideHydropathyResult {
  const parsed = validateSequence(input.sequence);
  if (!parsed.ok) return parsed;
  const { seq, counts } = parsed;
  const n = seq.length;

  let kdSum = 0;
  let hydroCount = 0;
  for (const ch of seq) {
    const kd = KD_SCALE[ch];
    kdSum += kd;
    if (kd > 0) hydroCount++;
  }
  const gravy = kdSum / n;
  const x = (aa: string) => (100 * (counts[aa] ?? 0)) / n;
  // Ikai (1980) aliphatic index
  const aliphaticIndex = x("A") + 2.9 * x("V") + 3.9 * (x("I") + x("L"));
  const hydrophobicPct = (100 * hydroCount) / n;
  const aromaticPct = (100 * ((counts.F ?? 0) + (counts.W ?? 0) + (counts.Y ?? 0))) / n;

  return {
    ok: true,
    length: n,
    gravy,
    aliphaticIndex,
    hydrophobicPct,
    aromaticPct,
    tableData: {
      columns: ["Property", "Value", "Units / Note"],
      rows: [
        ["GRAVY (Kyte–Doolittle)", gravy.toFixed(3), gravy > 0 ? "Hydrophobic" : "Hydrophilic"],
        ["Aliphatic Index (Ikai)", aliphaticIndex.toFixed(2), "thermostability"],
        ["Hydrophobic Residues", `${hydrophobicPct.toFixed(1)}%`, "KD > 0"],
        ["Aromatic Residues (F/W/Y)", `${aromaticPct.toFixed(1)}%`, "mol%"],
      ],
    },
  };
}
