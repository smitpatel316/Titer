// Nucleic Acid Mass/Molarity/Copies, Primer Tm & PCR Master Mix Calculator (Roadmap D4-12).
import type { TableData } from "../store/types";

export type NucleicAcidType = "dsdna" | "ssdna" | "rna";

const AVOGADRO = 6.02214076e23;
const MW_PER_UNIT: Record<NucleicAcidType, number> = {
  dsdna: 660,
  ssdna: 330,
  rna: 340,
};

export interface NucleicAcidConversion {
  kind: NucleicAcidType;
  length: number;
  massNg: number;
  molesPmol: number;
  molesFmol: number;
  copies: number;
  mwGPerMol: number;
}

export function convertNucleicAcid(input: {
  kind: NucleicAcidType;
  length: number;
  massNg?: number;
  molesPmol?: number;
}): NucleicAcidConversion | { error: string } {
  if (!Number.isInteger(input.length) || input.length <= 0) {
    return { error: "Sequence length (bp/nt) must be a positive integer." };
  }
  if (input.massNg !== undefined && input.molesPmol !== undefined) {
    return {
      error: "Provide only one of massNg or molesPmol, not both; the other is derived.",
    };
  }
  const mwGPerMol = input.length * MW_PER_UNIT[input.kind];
  let massNg: number;
  let molesPmol: number;

  if (input.massNg !== undefined) {
    if (!Number.isFinite(input.massNg) || input.massNg < 0) {
      return { error: "Mass (ng) must be a non-negative finite number." };
    }
    massNg = input.massNg;
    // pmol = (ng / (g/mol)) * 1e3
    molesPmol = (massNg / mwGPerMol) * 1e3;
  } else if (input.molesPmol !== undefined) {
    if (!Number.isFinite(input.molesPmol) || input.molesPmol < 0) {
      return { error: "Molar amount (pmol) must be a non-negative finite number." };
    }
    molesPmol = input.molesPmol;
    massNg = (molesPmol * mwGPerMol) / 1e3;
  } else {
    return { error: "Provide either massNg or molesPmol." };
  }

  return {
    kind: input.kind,
    length: input.length,
    massNg,
    molesPmol,
    molesFmol: molesPmol * 1000,
    copies: molesPmol * 1e-12 * AVOGADRO,
    mwGPerMol,
  };
}

export interface OligoAnalysis {
  sequence: string;
  length: number;
  gcPct: number;
  mwGPerMol: number;
  tmBasicC: number;
  tmSaltAdjustedC: number;
  saltMm: number;
  method: "wallace" | "salt-adjusted";
  warnings: string[];
}

export function analyzeOligo(
  rawSequence: string,
  saltMm = 50,
): OligoAnalysis | { error: string } {
  const sequence = rawSequence.replace(/[\s\d-]/g, "").toUpperCase();
  if (sequence.length === 0) {
    return { error: "Enter a primer/oligo sequence (A, C, G, T, or U)." };
  }
  if (/[^ACGTU]/.test(sequence)) {
    return { error: "Sequence may only contain A, C, G, T, or U bases." };
  }
  if (!Number.isFinite(saltMm) || saltMm <= 0) {
    return { error: "Salt concentration (mM Na⁺) must be greater than 0." };
  }

  let a = 0, c = 0, g = 0, t = 0, u = 0;
  for (const ch of sequence) {
    if (ch === "A") a++;
    else if (ch === "C") c++;
    else if (ch === "G") g++;
    else if (ch === "T") t++;
    else u++;
  }
  const len = sequence.length;
  const gcPct = ((g + c) / len) * 100;
  // Deoxy residue weights throughout: U is treated as deoxyuridine (dU) in a
  // DNA oligo, NOT as ribo-U in an RNA sequence (which would be ~16 Da/base
  // heavier). Label that assumption instead of silently understating RNA MW.
  const warnings: string[] = [];
  if (u > 0) {
    warnings.push(
      "Sequence contains U: treated as deoxyuridine (dU) in a DNA oligo, so MW uses deoxy residue weights. For an RNA sequence the true MW is ~16 Da per base higher.",
    );
  }
  const mwGPerMol = a * 313.21 + t * 304.2 + u * 290.17 + c * 289.18 + g * 329.21 - 61.96;
  const tmBasicC =
    len < 14
      ? 2 * (a + t + u) + 4 * (g + c)
      : 64.9 + (41 * (g + c - 16.4)) / len;
  const saltM = saltMm / 1000;
  const tmSaltAdjustedC =
    len < 14
      ? tmBasicC
      : 81.5 + 16.6 * Math.log10(saltM) + 0.41 * gcPct - 600 / len;

  return {
    sequence,
    length: len,
    gcPct,
    mwGPerMol,
    tmBasicC,
    tmSaltAdjustedC,
    saltMm,
    method: len < 14 ? "wallace" : "salt-adjusted",
    warnings,
  };
}

export interface PcrComponent {
  name: string;
  perRxnUl: number;
}

export interface PcrMasterMixResult {
  reactions: number;
  overagePct: number;
  effectiveReactions: number;
  rxnVolumeUl: number;
  waterPerRxnUl: number;
  components: { name: string; perRxnUl: number; masterMixUl: number }[];
  totalMasterMixUl: number;
  table: TableData;
}

export function computePcrMasterMix(input: {
  reactions: number;
  rxnVolumeUl: number;
  overagePct?: number;
  components: readonly PcrComponent[];
}): PcrMasterMixResult | { error: string } {
  const overagePct = input.overagePct ?? 10;
  if (!Number.isInteger(input.reactions) || input.reactions <= 0) {
    return { error: "Number of reactions must be a positive integer." };
  }
  if (!Number.isFinite(input.rxnVolumeUl) || input.rxnVolumeUl <= 0) {
    return { error: "Reaction volume (µL) must be greater than 0." };
  }
  if (!Number.isFinite(overagePct) || overagePct < 0) {
    return { error: "Overage % cannot be negative." };
  }
  const compSum = input.components.reduce((s, c) => s + c.perRxnUl, 0);
  if (input.components.some((c) => !Number.isFinite(c.perRxnUl) || c.perRxnUl < 0)) {
    return { error: "Component volumes must be non-negative finite numbers." };
  }
  if (compSum > input.rxnVolumeUl + 1e-9) {
    return {
      error: `Component sum (${compSum.toFixed(2)} µL) exceeds reaction volume (${input.rxnVolumeUl} µL).`,
    };
  }

  const effectiveReactions = input.reactions * (1 + overagePct / 100);
  const waterPerRxnUl = Math.max(0, input.rxnVolumeUl - compSum);
  const components = [
    ...input.components.map((c) => ({
      name: c.name,
      perRxnUl: c.perRxnUl,
      masterMixUl: c.perRxnUl * effectiveReactions,
    })),
    {
      name: "Nuclease-free water",
      perRxnUl: waterPerRxnUl,
      masterMixUl: waterPerRxnUl * effectiveReactions,
    },
  ];
  const totalMasterMixUl = input.rxnVolumeUl * effectiveReactions;

  const table: TableData = {
    columns: ["Component", "Per Rxn (µL)", `Master Mix (${effectiveReactions.toFixed(1)}×, µL)`],
    rows: [
      ...components.map((c) => [c.name, c.perRxnUl.toFixed(2), c.masterMixUl.toFixed(2)]),
      ["Total", input.rxnVolumeUl.toFixed(2), totalMasterMixUl.toFixed(2)],
    ],
  };

  return {
    reactions: input.reactions,
    overagePct,
    effectiveReactions,
    rxnVolumeUl: input.rxnVolumeUl,
    waterPerRxnUl,
    components,
    totalMasterMixUl,
    table,
  };
}
