// CRISPR Editing Efficiency, RNP Complex & Clonal Screening Calculator (Roadmap D4-40).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type EditingOutcomesResult =
  | {
      ok: true;
      wtAllelePct: number;
      homozygousKoPct: number;
      atLeastOneHdrPct: number;
      homozygousHdrPct: number;
      hdrToIndelRatio: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeEditingOutcomes(input: {
  indelPct: number;
  hdrPct: number;
  ploidy?: number;
}): EditingOutcomesResult {
  const { indelPct, hdrPct, ploidy = 2 } = input;
  if (!Number.isFinite(indelPct) || !Number.isFinite(hdrPct) || !Number.isFinite(ploidy)) {
    return { ok: false, error: "Indel %, HDR %, and ploidy must be finite numbers." };
  }
  if (indelPct < 0 || hdrPct < 0 || indelPct + hdrPct > 100) {
    return { ok: false, error: "Indel % and HDR % must be ≥ 0 and sum to ≤ 100%." };
  }
  if (!Number.isInteger(ploidy) || ploidy < 1 || ploidy > 4) {
    return { ok: false, error: "Ploidy must be an integer between 1 and 4." };
  }

  const wtAllelePct = 100 - indelPct - hdrPct;
  const pKo = indelPct / 100;
  const pHdr = hdrPct / 100;
  const homozygousKoPct = 100 * Math.pow(pKo, ploidy);
  const atLeastOneHdrPct = 100 * (1 - Math.pow(1 - pHdr, ploidy));
  const homozygousHdrPct = 100 * Math.pow(pHdr, ploidy);
  // 0/0 is undefined, not infinity (no editing at all).
  const hdrToIndelRatio = indelPct > 0 ? hdrPct / indelPct : hdrPct > 0 ? Infinity : NaN;

  return {
    ok: true,
    wtAllelePct,
    homozygousKoPct,
    atLeastOneHdrPct,
    homozygousHdrPct,
    hdrToIndelRatio,
    tableData: {
      columns: ["Outcome", "Value", "Notes"],
      rows: [
        ["Wild-type alleles", `${wtAllelePct.toFixed(1)}%`, "100 − Indel − HDR"],
        [`Homozygous KO (${ploidy}n)`, `${homozygousKoPct.toFixed(2)}%`, "(Indel/100)^ploidy"],
        [`≥1 HDR allele (${ploidy}n)`, `${atLeastOneHdrPct.toFixed(2)}%`, "1 − (1 − HDR)^ploidy"],
        [`Homozygous HDR (${ploidy}n)`, `${homozygousHdrPct.toFixed(2)}%`, "(HDR/100)^ploidy"],
        [
          "HDR : Indel ratio",
          Number.isFinite(hdrToIndelRatio) ? hdrToIndelRatio.toFixed(2) : hdrPct > 0 ? "∞" : "—",
          "Allelic preference",
        ],
      ],
    },
  };
}

export type RnpComplexResult =
  | {
      ok: true;
      sgrnaPmol: number;
      cas9VolUl: number;
      sgrnaVolUl: number;
      totalCas9VolUl: number;
      totalSgrnaVolUl: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeRnpComplex(input: {
  cas9Pmol: number;
  sgrnaToCas9Ratio: number;
  cas9StockUm: number;
  sgrnaStockUm: number;
  reactions: number;
}): RnpComplexResult {
  const { cas9Pmol, sgrnaToCas9Ratio, cas9StockUm, sgrnaStockUm, reactions } = input;
  if (
    !Number.isFinite(cas9Pmol) ||
    !Number.isFinite(sgrnaToCas9Ratio) ||
    !Number.isFinite(cas9StockUm) ||
    !Number.isFinite(sgrnaStockUm) ||
    !Number.isFinite(reactions)
  ) {
    return { ok: false, error: "All RNP parameters must be finite numbers." };
  }
  if (
    cas9Pmol <= 0 ||
    sgrnaToCas9Ratio <= 0 ||
    cas9StockUm <= 0 ||
    sgrnaStockUm <= 0 ||
    !Number.isInteger(reactions) ||
    reactions < 1
  ) {
    return { ok: false, error: "Amounts, molar ratio, and stocks must be positive; reactions a positive integer." };
  }

  const sgrnaPmol = cas9Pmol * sgrnaToCas9Ratio;
  // pmol / µM = µL
  const cas9VolUl = cas9Pmol / cas9StockUm;
  const sgrnaVolUl = sgrnaPmol / sgrnaStockUm;
  const totalCas9VolUl = cas9VolUl * reactions;
  const totalSgrnaVolUl = sgrnaVolUl * reactions;

  return {
    ok: true,
    sgrnaPmol,
    cas9VolUl,
    sgrnaVolUl,
    totalCas9VolUl,
    totalSgrnaVolUl,
    tableData: {
      columns: ["Reagent", "Per Rxn (µL)", `Total (${reactions} rxn, µL)`],
      rows: [
        [`Cas9 (${cas9Pmol} pmol)`, cas9VolUl.toFixed(2), totalCas9VolUl.toFixed(2)],
        [`sgRNA (${sgrnaPmol.toFixed(1)} pmol)`, sgrnaVolUl.toFixed(2), totalSgrnaVolUl.toFixed(2)],
      ],
    },
  };
}

export type ClonalScreeningResult =
  | {
      ok: true;
      clonesRequired: number;
      expectedHits: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeClonalScreening(input: {
  targetClonePct: number;
  confidencePct: number;
}): ClonalScreeningResult {
  const { targetClonePct, confidencePct } = input;
  if (!Number.isFinite(targetClonePct) || !Number.isFinite(confidencePct)) {
    return { ok: false, error: "Target clone % and confidence % must be finite numbers." };
  }
  if (targetClonePct <= 0 || targetClonePct > 100) {
    return { ok: false, error: "Target clone % must be in (0, 100]." };
  }
  if (confidencePct <= 0 || confidencePct >= 100) {
    return { ok: false, error: "Confidence % must be strictly between 0 and 100." };
  }

  const p = targetClonePct / 100;
  // log1p: for tiny p, log(1-p) rounds to -0 and the quotient is -Infinity.
  const clonesRequired =
    p === 1 ? 1 : Math.ceil(Math.log1p(-confidencePct / 100) / Math.log1p(-p));
  const expectedHits = clonesRequired * p;
  if (!Number.isFinite(clonesRequired) || clonesRequired < 1 || !Number.isFinite(expectedHits)) {
    return { ok: false, error: "Clonal screening result is out of range (overflow); check target frequency." };
  }

  return {
    ok: true,
    clonesRequired,
    expectedHits,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Target clone frequency", `${targetClonePct.toFixed(2)}%`, "Estimated from bulk pool"],
        ["Detection confidence", `${confidencePct.toFixed(1)}%`, "P(≥1 desired clone)"],
        ["Clones to screen", String(clonesRequired), "⌈ln(1−C) / ln(1−p)⌉"],
        ["Expected hits", expectedHits.toFixed(2), "Mean positive clones"],
      ],
    },
  };
}
