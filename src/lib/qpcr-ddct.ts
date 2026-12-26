// Pure qPCR ΔΔCt (Livak) & Pfaffl efficiency-corrected relative expression engine (Roadmap S2-7).
//
// Zero external dependencies. Computes technical replicate means/SDs, flags
// high Ct (>35) and high technical replicate SD (>0.5), and emits a Prism-ready
// Column TableData of relative fold-changes grouped by experimental condition.
import type { TableData } from "../store/types";

export interface QpcrSampleInput {
  sample: string;
  group: string;
  targetCts: readonly (number | null)[];
  referenceCts: readonly (number | null)[];
}

export interface QpcrOptions {
  controlGroup: string;
  /** Amplification factor (2.0 = 100% efficiency). Default 2.0. */
  targetEfficiency?: number;
  /** Amplification factor (2.0 = 100% efficiency). Default 2.0. */
  referenceEfficiency?: number;
  /** High-Ct QC warning threshold. Default 35. */
  maxCt?: number;
  /** Mode: Livak (2^-ΔΔCt) or Pfaffl (efficiency-corrected ratio). Default "livak". */
  mode?: "livak" | "pfaffl";
}

export interface QpcrSampleResult {
  sample: string;
  group: string;
  targetMeanCt: number;
  targetSdCt: number | null;
  refMeanCt: number;
  refSdCt: number | null;
  deltaCt: number;
  deltaDeltaCt: number;
  foldChange: number;
  log2FoldChange: number;
  highCtFlag: boolean;
  highTechSdFlag: boolean;
}

export interface QpcrResult {
  mode: "livak" | "pfaffl";
  controlGroup: string;
  controlMeanDeltaCt: number;
  samples: QpcrSampleResult[];
  table: TableData;
  warnings: string[];
}

function statsOf(
  values: readonly (number | null)[],
): { mean: number; sd: number | null; dropped: number } | null {
  const clean = values.filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0);
  const dropped = values.length - clean.length;
  if (clean.length === 0) return null;
  const mean = clean.reduce((a, b) => a + b, 0) / clean.length;
  if (clean.length < 2) return { mean, sd: null, dropped };
  const ss = clean.reduce((acc, v) => acc + (v - mean) ** 2, 0);
  return { mean, sd: Math.sqrt(ss / (clean.length - 1)), dropped };
}

export function computeQpcrDdct(
  inputs: readonly QpcrSampleInput[],
  opts: QpcrOptions,
): QpcrResult | { error: string } {
  const mode = opts.mode ?? "livak";
  const maxCt = opts.maxCt ?? 35;
  const eTarget = opts.targetEfficiency ?? 2.0;
  const eRef = opts.referenceEfficiency ?? 2.0;

  if (inputs.length === 0) {
    return { error: "At least one qPCR sample is required." };
  }
  if (mode === "pfaffl") {
    if (!Number.isFinite(eTarget) || eTarget <= 1 || eTarget > 2.5) {
      return { error: `Invalid target efficiency (${eTarget}); expected between 1.01 and 2.5.` };
    }
    if (!Number.isFinite(eRef) || eRef <= 1 || eRef > 2.5) {
      return { error: `Invalid reference efficiency (${eRef}); expected between 1.01 and 2.5.` };
    }
  }

  const warnings: string[] = [];
  const parsed: {
    sample: string;
    group: string;
    tMean: number;
    tSd: number | null;
    rMean: number;
    rSd: number | null;
    deltaCt: number;
  }[] = [];

  for (const row of inputs) {
    const t = statsOf(row.targetCts);
    const r = statsOf(row.referenceCts);
    if (!t || !r) {
      return { error: `Sample "${row.sample}" is missing valid positive target or reference Ct values.` };
    }
    // Undetermined replicates (null / Ct <= 0 / non-finite) must not vanish
    // from the mean silently.
    if (t.dropped > 0) {
      warnings.push(
        `Sample "${row.sample}": dropped ${t.dropped} undetermined/invalid target Ct replicate(s) (null, <= 0, or non-finite) before averaging.`,
      );
    }
    if (r.dropped > 0) {
      warnings.push(
        `Sample "${row.sample}": dropped ${r.dropped} undetermined/invalid reference Ct replicate(s) (null, <= 0, or non-finite) before averaging.`,
      );
    }
    parsed.push({
      sample: row.sample,
      group: row.group,
      tMean: t.mean,
      tSd: t.sd,
      rMean: r.mean,
      rSd: r.sd,
      deltaCt: t.mean - r.mean,
    });
  }

  const controlSamples = parsed.filter((s) => s.group === opts.controlGroup);
  if (controlSamples.length === 0) {
    return { error: `Control group "${opts.controlGroup}" was not found in samples.` };
  }

  const controlMeanDeltaCt =
    controlSamples.reduce((a, b) => a + b.deltaCt, 0) / controlSamples.length;
  const controlMeanTargetCt =
    controlSamples.reduce((a, b) => a + b.tMean, 0) / controlSamples.length;
  const controlMeanRefCt =
    controlSamples.reduce((a, b) => a + b.rMean, 0) / controlSamples.length;

  const samples: QpcrSampleResult[] = parsed.map((s) => {
    const deltaDeltaCt = s.deltaCt - controlMeanDeltaCt;
    const foldChange =
      mode === "pfaffl"
        ? eTarget ** (controlMeanTargetCt - s.tMean) / eRef ** (controlMeanRefCt - s.rMean)
        : 2 ** -deltaDeltaCt;
    const log2FoldChange = Math.log2(foldChange);
    const highCtFlag = s.tMean > maxCt || s.rMean > maxCt;
    const highTechSdFlag =
      (s.tSd !== null && s.tSd > 0.5) || (s.rSd !== null && s.rSd > 0.5);

    if (highCtFlag) {
      warnings.push(`Sample "${s.sample}" has mean Ct > ${maxCt} (low abundance / late amplification).`);
    }
    if (highTechSdFlag) {
      warnings.push(`Sample "${s.sample}" has technical replicate SD > 0.5 Ct.`);
    }

    return {
      sample: s.sample,
      group: s.group,
      targetMeanCt: s.tMean,
      targetSdCt: s.tSd,
      refMeanCt: s.rMean,
      refSdCt: s.rSd,
      deltaCt: s.deltaCt,
      deltaDeltaCt,
      foldChange,
      log2FoldChange,
      highCtFlag,
      highTechSdFlag,
    };
  });

  // Build Prism-ready Column TableData grouped by condition.
  const groups: string[] = [];
  const byGroup = new Map<string, number[]>();
  for (const s of samples) {
    if (!byGroup.has(s.group)) {
      byGroup.set(s.group, []);
      groups.push(s.group);
    }
    byGroup.get(s.group)!.push(s.foldChange);
  }
  const maxRows = Math.max(...groups.map((g) => byGroup.get(g)!.length));
  const rows: (string | null)[][] = Array.from({ length: maxRows }, (_, r) => [
    String(r + 1),
    ...groups.map((g) => {
      const val = byGroup.get(g)![r];
      // Significant figures: toFixed(6) would export a 4e-7 fold as "0.000000".
      return val === undefined ? null : String(Number(val.toPrecision(6)));
    }),
  ]);

  return {
    mode,
    controlGroup: opts.controlGroup,
    controlMeanDeltaCt,
    samples,
    table: { columns: ["Title", ...groups], rows },
    warnings,
  };
}
