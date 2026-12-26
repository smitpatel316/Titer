// Pure Western Blot / Densitometry lane normalization & fold-change engine (Roadmap D4-8).
// Optional background subtraction, loading-control %CV QC, and Prism Column TableData export.
import type { TableData } from "../store/types";

export interface WesternLaneInput {
  lane: string;
  group: string;
  targetIntensity: number;
  loadingIntensity: number;
  targetBg?: number;
  loadingBg?: number;
}

export interface WesternNormOptions {
  controlGroup: string;
  subtractBackground?: boolean;
  maxLoadingCvPct?: number;
}

export interface WesternLaneResult {
  lane: string;
  group: string;
  netTarget: number;
  netLoading: number;
  ratio: number;
  relativeFold: number;
  log2Fold: number | null;
}

export interface WesternNormResult {
  controlGroup: string;
  controlMeanRatio: number;
  loadingCvPct: number | null;
  lanes: WesternLaneResult[];
  table: TableData;
  warnings: string[];
}

export function normalizeWesternBlot(
  inputs: readonly WesternLaneInput[],
  opts: WesternNormOptions,
): WesternNormResult | { error: string } {
  if (inputs.length === 0) {
    return { error: "At least one western blot lane is required." };
  }
  const subBg = opts.subtractBackground ?? true;
  const maxCv = opts.maxLoadingCvPct ?? 25;
  if (!Number.isFinite(maxCv) || maxCv < 0) {
    return { error: `maxLoadingCvPct must be a finite number >= 0 (got ${opts.maxLoadingCvPct}).` };
  }

  const parsed: {
    lane: string;
    group: string;
    netTarget: number;
    netLoading: number;
    ratio: number;
  }[] = [];

  for (const row of inputs) {
    if (!Number.isFinite(row.targetIntensity) || !Number.isFinite(row.loadingIntensity)) {
      return { error: `Lane "${row.lane}" has non-finite intensity values.` };
    }
    if (
      subBg &&
      ((row.targetBg !== undefined && !Number.isFinite(row.targetBg)) ||
        (row.loadingBg !== undefined && !Number.isFinite(row.loadingBg)))
    ) {
      return { error: `Lane "${row.lane}" has non-finite background values.` };
    }
    const netTarget = subBg ? row.targetIntensity - (row.targetBg ?? 0) : row.targetIntensity;
    const netLoading = subBg ? row.loadingIntensity - (row.loadingBg ?? 0) : row.loadingIntensity;
    if (!Number.isFinite(netTarget) || !Number.isFinite(netLoading)) {
      return { error: `Lane "${row.lane}" has non-finite net intensity values.` };
    }
    if (netTarget < 0) {
      return { error: `Lane "${row.lane}" has negative net target intensity (${netTarget}).` };
    }
    if (netLoading <= 0) {
      return { error: `Lane "${row.lane}" has non-positive net loading-control intensity (${netLoading}).` };
    }
    parsed.push({
      lane: row.lane,
      group: row.group,
      netTarget,
      netLoading,
      ratio: netTarget / netLoading,
    });
  }

  const ctrlLanes = parsed.filter((l) => l.group === opts.controlGroup);
  if (ctrlLanes.length === 0) {
    return { error: `Control group "${opts.controlGroup}" was not found.` };
  }
  const controlMeanRatio =
    ctrlLanes.reduce((acc, l) => acc + l.ratio, 0) / ctrlLanes.length;
  if (!(controlMeanRatio > 0)) {
    return { error: "Control group mean target/loading ratio must be > 0." };
  }

  const warnings: string[] = [];
  let loadingCvPct: number | null = null;
  if (parsed.length >= 2) {
    const loadings = parsed.map((l) => l.netLoading);
    const meanLoad = loadings.reduce((a, b) => a + b, 0) / loadings.length;
    const ss = loadings.reduce((acc, v) => acc + (v - meanLoad) ** 2, 0);
    const sdLoad = Math.sqrt(ss / (loadings.length - 1));
    loadingCvPct = meanLoad > 0 ? (sdLoad / meanLoad) * 100 : null;
    if (loadingCvPct !== null && loadingCvPct > maxCv) {
      warnings.push(
        `High loading-control variability (%CV = ${loadingCvPct.toFixed(1)}% > ${maxCv}%).`,
      );
    }
  }

  const lanes: WesternLaneResult[] = parsed.map((l) => {
    const relativeFold = l.ratio / controlMeanRatio;
    return {
      lane: l.lane,
      group: l.group,
      netTarget: l.netTarget,
      netLoading: l.netLoading,
      ratio: l.ratio,
      relativeFold,
      log2Fold: relativeFold > 0 ? Math.log2(relativeFold) : null,
    };
  });

  const groups: string[] = [];
  const byGroup = new Map<string, number[]>();
  for (const l of lanes) {
    if (!byGroup.has(l.group)) {
      byGroup.set(l.group, []);
      groups.push(l.group);
    }
    byGroup.get(l.group)!.push(l.relativeFold);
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
    controlGroup: opts.controlGroup,
    controlMeanRatio,
    loadingCvPct,
    lanes,
    table: { columns: ["Title", ...groups], rows },
    warnings,
  };
}
