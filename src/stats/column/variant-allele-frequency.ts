// Variant allele frequency (VAF) from alt/ref read counts per
// variant: VAF with Wilson 95% CI, mean depth, and the depth
// needed to detect a variant at a target VAF with 95% probability
// of at least 3 alt reads (Poisson/binomial tail) (Roadmap S2-240).
import type { TableData } from "../../store/types";
import { normalQuantile } from "../distributions";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface VariantCounts { alt: number; ref: number }

export function parseVariantCountsText(raw: string): Result<{ variants: VariantCounts[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const variants: VariantCounts[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,;\t\s]+/).filter(Boolean);
    if (parts.length !== 2) return { ok: false, error: `Row ${i + 1} must be: alt reads, ref reads.` };
    if (parts.some((t) => /^[+-]?(nan|inf(inity)?)$/i.test(t) || !Number.isFinite(Number(t)))) {
      if (i === 0 && parts.every((t) => /^[a-z]/i.test(t) && !/^(nan|inf(inity)?)$/i.test(t))) continue;
      return { ok: false, error: `Row ${i + 1} contains an invalid value.` };
    }
    variants.push({ alt: Number(parts[0]), ref: Number(parts[1]) });
  }
  if (variants.length < 1) return { ok: false, error: "Provide at least 1 variant." };
  return { ok: true, variants };
}

function wilson(alt: number, ref: number): [number, number] {
  const z = normalQuantile(0.975);
  const depth = alt + ref;
  // Scale before dividing so alt = ref = 1e308 does not give phat = 0
  // via alt / Infinity; depth = Infinity then correctly gives half = 0.
  const m = Math.max(alt, ref);
  const phat = m > 0 ? (alt / m) / (alt / m + ref / m) : 0;
  const denom = 1 + (z * z) / depth;
  const centre = (phat + (z * z) / (2 * depth)) / denom;
  const half = (z * Math.sqrt((phat * (1 - phat)) / depth + (z * z) / (4 * depth * depth))) / denom;
  return [Math.max(0, centre - half), Math.min(1, centre + half)];
}

export interface VafResult {
  variants: number;
  meanVaf: number;
  meanDepth: number;
  firstVaf: number;
  firstCiLo: number;
  firstCiHi: number;
  depthForDetection: number;
  tableData: TableData;
}

export function computeVariantAlleleFrequency(input: {
  variants: VariantCounts[]; targetVaf?: number;
}): Result<VafResult> {
  const variants = input?.variants;
  const targetVaf = input?.targetVaf ?? 0.05;
  if (!Array.isArray(variants) || variants.length < 1) return { ok: false, error: "Provide at least 1 variant." };
  if (variants.length > 50000) return { ok: false, error: "At most 50000 variants are supported." };
  if (variants.some((v) => ![v?.alt, v?.ref].every((x) => Number.isInteger(x) && x >= 0) || v.alt + v.ref === 0)) {
    return { ok: false, error: "Alt/ref reads must be non-negative integers with positive depth." };
  }
  if (!Number.isFinite(targetVaf) || targetVaf <= 0 || targetVaf >= 1) {
    return { ok: false, error: "Target VAF must lie in (0, 1)." };
  }
  const vafs = variants.map((v) => {
    const m = Math.max(v.alt, v.ref);
    return (v.alt / m) / (v.alt / m + v.ref / m);
  });
  const meanVaf = vafs.reduce((a, b) => a + b, 0) / variants.length;
  // Incremental mean of half-depths: a plain sum overflows for many
  // large-depth variants even when the mean itself is representable.
  const meanDepth = 2 * variants.reduce(
    (a, v, i) => a + (v.alt / 2 + v.ref / 2 - a) / (i + 1), 0);
  const first = variants[0];
  const [firstCiLo, firstCiHi] = wilson(first.alt, first.ref);
  // Smallest depth with P(>=3 alt reads) >= 0.95 at targetVaf (binomial),
  // by binary search on log P(<3 alt reads). The previous linear scan
  // stopped at 100001 and reported it as sufficient for any smaller
  // target VAF, however far below the true required depth.
  const logPLt3 = (d: number): number => {
    const logP = Math.log(targetVaf);
    const logQ = Math.log1p(-targetVaf);
    const terms = [
      d * logQ,
      Math.log(d) + logP + (d - 1) * logQ,
      Math.log(d) + Math.log(d - 1) - Math.LN2 + 2 * logP + (d - 2) * logQ,
    ];
    const mx = Math.max(...terms);
    return mx + Math.log(terms.reduce((a, t) => a + Math.exp(t - mx), 0));
  };
  const logThreshold = Math.log(0.05);
  let depthForDetection = 3;
  if (logPLt3(3) > logThreshold) {
    let lo = 3;
    let hi = 6;
    while (logPLt3(hi) > logThreshold) {
      lo = hi;
      hi *= 2;
      if (hi > 1e15) {
        return { ok: false, error: "Target VAF is too small: detection depth exceeds 1e15." };
      }
    }
    while (lo + 1 < hi) {
      const midD = Math.floor((lo + hi) / 2);
      if (logPLt3(midD) <= logThreshold) hi = midD;
      else lo = midD;
    }
    depthForDetection = hi;
  }
  if (![meanVaf, meanDepth, firstCiLo, firstCiHi, depthForDetection].every(Number.isFinite)) {
    return { ok: false, error: "Result is not finite; check input magnitudes." };
  }
  const tableData: TableData = {
    columns: ["Variant allele frequency", "Value"],
    rows: [
      ["Variants / mean depth", `${variants.length} / ${meanDepth.toFixed(1)}x`],
      ["Mean VAF", meanVaf.toPrecision(4)],
      ["First variant VAF (Wilson 95% CI)", `${vafs[0].toPrecision(4)} (${firstCiLo.toPrecision(4)} to ${firstCiHi.toPrecision(4)})`],
      ["Depth for >=3 alt reads at VAF " + targetVaf + " (95%)", `${depthForDetection}x`],
    ],
  };
  return { ok: true, variants: variants.length, meanVaf, meanDepth, firstVaf: vafs[0], firstCiLo, firstCiHi, depthForDetection, tableData };
}
