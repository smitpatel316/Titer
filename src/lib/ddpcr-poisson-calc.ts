// Droplet Digital PCR (ddPCR) Poisson Calculator (Roadmap D4-44).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type DdpcrConcResult =
  | {
      ok: true;
      pPos: number;
      cpd: number;
      copiesPerUl: number;
      ciLowCopiesUl: number;
      ciHighCopiesUl: number;
      saturationWarning: boolean;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeDdpcrConcentration(input: {
  positiveDroplets: number;
  totalDroplets: number;
  dropletVolNl?: number;
  dilutionFactor?: number;
}): DdpcrConcResult {
  const { positiveDroplets, totalDroplets, dropletVolNl = 0.85, dilutionFactor = 1 } = input;
  if (
    !Number.isFinite(positiveDroplets) ||
    !Number.isFinite(totalDroplets) ||
    !Number.isFinite(dropletVolNl) ||
    !Number.isFinite(dilutionFactor)
  ) {
    return { ok: false, error: "All ddPCR inputs must be finite numbers." };
  }
  if (!Number.isInteger(totalDroplets) || totalDroplets < 100) {
    return { ok: false, error: "Total droplets must be an integer ≥ 100." };
  }
  if (!Number.isInteger(positiveDroplets) || positiveDroplets < 0 || positiveDroplets >= totalDroplets) {
    return {
      ok: false,
      error: "Positive droplets must be an integer with 0 ≤ positive < total.",
    };
  }
  if (dropletVolNl <= 0 || dilutionFactor < 1) {
    return { ok: false, error: "Droplet volume must be > 0 nL and dilution factor ≥ 1." };
  }

  const pPos = positiveDroplets / totalDroplets;
  const cpd = -Math.log(1 - pPos) + 0; // +0 normalizes -0 at pPos=0
  const scale = (1 / (dropletVolNl * 1e-3)) * dilutionFactor; // 1 nL = 1e-3 µL
  const copiesPerUl = cpd * scale;

  // Wilson score interval for p: the Wald interval collapses to [0, 0]
  // at p = 0 (false certainty; the rule-of-three upper bound is ~3/n)
  // and overshoots past 1 near saturation.
  const z = 1.96;
  const denom = 1 + (z * z) / totalDroplets;
  const centre = (pPos + (z * z) / (2 * totalDroplets)) / denom;
  const half =
    (z * Math.sqrt((pPos * (1 - pPos)) / totalDroplets + (z * z) / (4 * totalDroplets ** 2))) /
    denom;
  const pLo = Math.max(0, centre - half);
  const pHi = Math.min(1 - 1e-12, centre + half);
  const ciLowCopiesUl = -Math.log(1 - pLo) * scale + 0;
  const ciHighCopiesUl = -Math.log(1 - pHi) * scale;
  if (![cpd, copiesPerUl, ciLowCopiesUl, ciHighCopiesUl].every(Number.isFinite)) {
    return { ok: false, error: "ddPCR concentration is out of range (overflow); check droplet volume/dilution." };
  }
  const saturationWarning = pPos > 0.95;

  return {
    ok: true,
    pPos,
    cpd,
    copiesPerUl,
    ciLowCopiesUl,
    ciHighCopiesUl,
    saturationWarning,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Positive fraction", `${(pPos * 100).toFixed(2)}%`, `${positiveDroplets} / ${totalDroplets} droplets`],
        ["Copies / droplet (λ)", cpd.toFixed(4), "−ln(1 − p)"],
        ["Concentration", `${copiesPerUl.toFixed(1)} cp/µL`, `95% CI [${ciLowCopiesUl.toFixed(1)}, ${ciHighCopiesUl.toFixed(1)}]`],
        ["Saturation check", saturationWarning ? "WARNING (>95%)" : "OK (≤95%)", `${dropletVolNl} nL, ${dilutionFactor}×`],
      ],
    },
  };
}

export type DdpcrCnvResult =
  | {
      ok: true;
      cnv: number;
      ratio: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeDdpcrCnv(input: {
  targetCopiesUl: number;
  refCopiesUl: number;
  refPloidy?: number;
}): DdpcrCnvResult {
  const { targetCopiesUl, refCopiesUl, refPloidy = 2 } = input;
  if (!Number.isFinite(targetCopiesUl) || !Number.isFinite(refCopiesUl) || !Number.isFinite(refPloidy)) {
    return { ok: false, error: "All CNV inputs must be finite numbers." };
  }
  if (targetCopiesUl < 0 || refCopiesUl <= 0 || refPloidy <= 0) {
    return { ok: false, error: "Target ≥ 0, reference > 0, and ploidy > 0 required." };
  }
  const ratio = targetCopiesUl / refCopiesUl;
  const cnv = refPloidy * ratio;
  if (!Number.isFinite(ratio) || !Number.isFinite(cnv)) {
    return { ok: false, error: "CNV result is out of range (overflow); check magnitudes." };
  }
  return {
    ok: true,
    cnv,
    ratio,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Target / Reference", ratio.toFixed(4), `${targetCopiesUl} / ${refCopiesUl} cp/µL`],
        ["Copy Number (CNV)", cnv.toFixed(3), `Ref ploidy = ${refPloidy}`],
      ],
    },
  };
}

export type RareMutationResult =
  | {
      ok: true;
      fractionalAbundancePct: number;
      wtToMutantRatio: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeRareMutationFa(input: {
  mutantCopiesUl: number;
  wtCopiesUl: number;
}): RareMutationResult {
  const { mutantCopiesUl, wtCopiesUl } = input;
  if (!Number.isFinite(mutantCopiesUl) || !Number.isFinite(wtCopiesUl)) {
    return { ok: false, error: "Mutant and wild-type concentrations must be finite numbers." };
  }
  if (mutantCopiesUl < 0 || wtCopiesUl < 0 || mutantCopiesUl + wtCopiesUl <= 0) {
    return { ok: false, error: "Concentrations must be ≥ 0 with positive sum." };
  }
  // Scale by the larger concentration: mutant+wt overflows to Infinity
  // for two large-but-finite inputs, reporting FA 0% instead of ~50%.
  const scaleFa = Math.max(mutantCopiesUl, wtCopiesUl);
  const fractionalAbundancePct =
    (100 * (mutantCopiesUl / scaleFa)) / (mutantCopiesUl / scaleFa + wtCopiesUl / scaleFa);
  const wtToMutantRatio = mutantCopiesUl > 0 ? wtCopiesUl / mutantCopiesUl : Infinity;
  return {
    ok: true,
    fractionalAbundancePct,
    wtToMutantRatio,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Fractional Abundance", `${fractionalAbundancePct.toFixed(3)}%`, "Mut / (Mut + WT)"],
        ["WT : Mutant ratio", Number.isFinite(wtToMutantRatio) ? wtToMutantRatio.toFixed(1) : "∞", "Background excess"],
      ],
    },
  };
}
