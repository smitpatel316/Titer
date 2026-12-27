// Population Genetics: Exact Hardy-Weinberg (Wigginton 2005), LD & SNP Association (Roadmap S2-58).
import { centralChiSquareCdf, lgamma } from "../distributions";
import type { TableData } from "../../store/types";

export interface HweResult {
  nTotal: number;
  p: number;
  q: number;
  maf: number;
  hObs: number;
  hExp: number;
  inbreedingF: number;
  chi2: number;
  pChi2: number;
  pExact: number;
  inEquilibrium: boolean;
  table: TableData;
}

function hweLogProb(nAB: number, nAA: number, nBB: number, nTot: number, nA: number, nB: number): number {
  return (
    lgamma(nTot + 1) -
    lgamma(nAA + 1) -
    lgamma(nAB + 1) -
    lgamma(nBB + 1) +
    lgamma(nA + 1) +
    lgamma(nB + 1) -
    lgamma(2 * nTot + 1) +
    nAB * Math.LN2
  );
}

export function testHardyWeinberg(input: {
  nAA: number;
  nAB: number;
  nBB: number;
  alpha?: number;
}): HweResult | { error: string } {
  const alpha = input.alpha ?? 0.05;
  const { nAA, nAB, nBB } = input;
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { error: "Alpha must be strictly between 0 and 1." };
  }
  for (const [label, v] of [
    ["nAA", nAA],
    ["nAB", nAB],
    ["nBB", nBB],
  ] as const) {
    if (!Number.isInteger(v) || v < 0) {
      return { error: `${label} must be a non-negative integer.` };
    }
  }
  const nTot = nAA + nAB + nBB;
  if (nTot < 1) return { error: "Total genotype count must be >= 1." };

  const nA = 2 * nAA + nAB;
  const nB = 2 * nBB + nAB;
  const p = nA / (2 * nTot);
  const q = 1 - p;
  const maf = Math.min(p, q);
  const hObs = nAB / nTot;
  const hExp = 2 * p * q;
  const inbreedingF = hExp > 0 ? 1 - hObs / hExp : 0;

  const expAA = nTot * p * p;
  const expAB = nTot * 2 * p * q;
  const expBB = nTot * q * q;
  let chi2 = 0;
  if (expAA > 0) chi2 += ((nAA - expAA) * (nAA - expAA)) / expAA;
  if (expAB > 0) chi2 += ((nAB - expAB) * (nAB - expAB)) / expAB;
  if (expBB > 0) chi2 += ((nBB - expBB) * (nBB - expBB)) / expBB;
  const pChi2 = hExp > 0 ? Math.max(0, Math.min(1, 1 - centralChiSquareCdf(chi2, 1))) : 1;

  // Wigginton, Cutler & Abecasis (2005) exact two-sided HWE test
  const nRare = Math.min(nA, nB);
  if (nRare > 2_000_000) {
    return { error: "Exact HWE enumeration is capped at 2,000,000 rare alleles; use the chi-square p-value at this scale." };
  }
  let pExact = 1;
  if (nRare > 0) {
    const startH = nRare % 2;
    const logProbs: number[] = [];
    let maxLog = -Infinity;
    for (let h = startH; h <= nRare; h += 2) {
      const nR = (nRare - h) / 2;
      const nC = nTot - h - nR;
      const lp = hweLogProb(h, nR, nC, nTot, nRare, 2 * nTot - nRare);
      logProbs.push(lp);
      if (lp > maxLog) maxLog = lp;
    }
    const obsIdx = Math.round((nAB - startH) / 2);
    const obsLp = logProbs[obsIdx]!;
    let sumAll = 0;
    let sumLe = 0;
    for (const lp of logProbs) {
      const w = Math.exp(lp - maxLog);
      sumAll += w;
      if (lp <= obsLp + 1e-12) sumLe += w;
    }
    pExact = Math.max(0, Math.min(1, sumLe / sumAll));
  }

  const table: TableData = {
    columns: ["Genotype", "Observed", "Expected", "Residual"],
    rows: [
      ["AA", String(nAA), expAA.toFixed(2), (nAA - expAA).toFixed(2)],
      ["AB", String(nAB), expAB.toFixed(2), (nAB - expAB).toFixed(2)],
      ["BB", String(nBB), expBB.toFixed(2), (nBB - expBB).toFixed(2)],
    ],
  };

  return {
    nTotal: nTot,
    p,
    q,
    maf,
    hObs,
    hExp,
    inbreedingF,
    chi2,
    pChi2,
    pExact,
    inEquilibrium: pExact >= alpha,
    table,
  };
}

export interface LdResult {
  nTotal: number;
  d: number;
  dPrime: number;
  rSquared: number;
  chi2: number;
  pValue: number;
  table: TableData;
}

export function computeLinkageDisequilibrium(input: {
  nAB: number;
  nAb: number;
  naB: number;
  nab: number;
}): LdResult | { error: string } {
  const { nAB, nAb, naB, nab } = input;
  for (const [label, v] of [
    ["nAB", nAB],
    ["nAb", nAb],
    ["naB", naB],
    ["nab", nab],
  ] as const) {
    if (!Number.isFinite(v) || v < 0) return { error: `${label} must be non-negative.` };
  }
  const nTotal = nAB + nAb + naB + nab;
  if (nTotal < 4) return { error: "Total haplotype count must be >= 4." };

  const fAB = nAB / nTotal;
  const fAb = nAb / nTotal;
  const faB = naB / nTotal;
  const fab = nab / nTotal;
  const pA = fAB + fAb;
  const pa = 1 - pA;
  const pB = fAB + faB;
  const pb = 1 - pB;

  if (pA === 0 || pa === 0 || pB === 0 || pb === 0) {
    return { error: "Both loci must be polymorphic to compute linkage disequilibrium." };
  }

  const d = fAB * fab - fAb * faB;
  // Lewontin D' keeps the sign of D: divide by Dmax (D>0) or |Dmin| (D<0).
  const dBound = d >= 0 ? Math.min(pA * pb, pa * pB) : Math.abs(Math.max(-pA * pB, -pa * pb));
  const dPrime = dBound !== 0 ? d / dBound : 0;
  const rSquared = (d * d) / (pA * pa * pB * pb);
  const chi2 = nTotal * rSquared;
  const pValue = Math.max(0, Math.min(1, 1 - centralChiSquareCdf(chi2, 1)));

  const table: TableData = {
    columns: ["Metric", "Value", "Notes"],
    rows: [
      ["D", d.toFixed(4), "Gametic phase disequilibrium"],
      ["D'", dPrime.toFixed(3), "Normalized LD"],
      ["r²", rSquared.toFixed(3), "Squared allele correlation"],
      ["χ² (df=1)", chi2.toFixed(2), `p = ${pValue < 0.0001 ? pValue.toExponential(2) : pValue.toFixed(4)}`],
    ],
  };

  return { nTotal, d, dPrime, rSquared, chi2, pValue, table };
}

function twoByTwoChi2(a: number, b: number, c: number, d: number): { chi2: number; p: number; or: number | null } {
  const n = a + b + c + d;
  const denom = (a + b) * (c + d) * (a + c) * (b + d);
  const chi2 = denom > 0 ? (n * (a * d - b * c) * (a * d - b * c)) / denom : 0;
  const p = denom > 0 ? Math.max(0, Math.min(1, 1 - centralChiSquareCdf(chi2, 1))) : 1;
  const or = b * c > 0 ? (a * d) / (b * c) : a * d > 0 ? Infinity : null;
  return { chi2, p, or };
}

export interface SnpAssociationResult {
  allelicChi2: number;
  allelicP: number;
  allelicOr: number | null;
  dominantChi2: number;
  dominantP: number;
  recessiveChi2: number;
  recessiveP: number;
  trendChi2: number;
  trendP: number;
  table: TableData;
}

export function testSnpAssociation(input: {
  cases: [number, number, number];
  controls: [number, number, number];
}): SnpAssociationResult | { error: string } {
  const [r0, r1, r2] = input.cases;
  const [s0, s1, s2] = input.controls;
  if ([r0, r1, r2, s0, s1, s2].some((v) => !Number.isFinite(v) || v < 0)) {
    return { error: "All SNP genotype counts must be non-negative finite numbers." };
  }
  const R = r0 + r1 + r2;
  const S = s0 + s1 + s2;
  const N = R + S;
  if (R < 1 || S < 1) return { error: "Both cases and controls must have total count >= 1." };
  const n0 = r0 + s0;
  const n1 = r1 + s1;
  const n2 = r2 + s2;
  if ((n0 === N) || (n1 === N) || (n2 === N)) {
    return { error: "SNP must be polymorphic across cases and controls." };
  }

  const allelic = twoByTwoChi2(2 * r0 + r1, 2 * r2 + r1, 2 * s0 + s1, 2 * s2 + s1);
  const dominant = twoByTwoChi2(r0 + r1, r2, s0 + s1, s2);
  const recessive = twoByTwoChi2(r0, r1 + r2, s0, s1 + s2);

  // Cochran-Armitage trend test with additive scores [0, 1, 2]
  const num = N * (r1 + 2 * r2) - R * (n1 + 2 * n2);
  const den = R * S * (N * (n1 + 4 * n2) - (n1 + 2 * n2) * (n1 + 2 * n2));
  const trendChi2 = den > 0 ? (N * num * num) / den : 0;
  const trendP = den > 0 ? Math.max(0, Math.min(1, 1 - centralChiSquareCdf(trendChi2, 1))) : 1;

  const fmtP = (p: number) => (p < 0.0001 ? p.toExponential(2) : p.toFixed(4));
  const table: TableData = {
    columns: ["Model", "Statistic (χ²)", "p-value", "OR / Detail"],
    rows: [
      ["Allelic (A vs B)", allelic.chi2.toFixed(2), fmtP(allelic.p), allelic.or !== null ? `OR = ${allelic.or.toFixed(2)}` : "—"],
      ["Dominant (AA+AB vs BB)", dominant.chi2.toFixed(2), fmtP(dominant.p), dominant.or !== null ? `OR = ${dominant.or.toFixed(2)}` : "—"],
      ["Recessive (AA vs AB+BB)", recessive.chi2.toFixed(2), fmtP(recessive.p), recessive.or !== null ? `OR = ${recessive.or.toFixed(2)}` : "—"],
      ["Cochran-Armitage Trend", trendChi2.toFixed(2), fmtP(trendP), "Additive [0, 1, 2]"],
    ],
  };

  return {
    allelicChi2: allelic.chi2,
    allelicP: allelic.p,
    allelicOr: allelic.or,
    dominantChi2: dominant.chi2,
    dominantP: dominant.p,
    recessiveChi2: recessive.chi2,
    recessiveP: recessive.p,
    trendChi2,
    trendP,
    table,
  };
}
