// Pure size-estimation & recommendation planner for hybrid dense-scatter SVG export (Roadmap G3-4b).
import { HYBRID_POINT_THRESHOLD, shouldUseHybridScatterExport } from "./hybrid-svg-export";

export type HybridExportDpi = 300 | 600;

export interface HybridExportEstimate {
  recommended: boolean;
  pointCount: number;
  threshold: number;
  estimatedRawSvgKb: number;
  estimatedHybridSvgKb: number;
  savingsPercent: number;
}

const BYTES_PER_SVG_POINT = 95;

export function estimateHybridExport(
  pointCount: number,
  rasterPngBytes: number,
  vectorShellBytes: number,
  threshold: number = HYBRID_POINT_THRESHOLD,
): HybridExportEstimate {
  const safePts = Number.isFinite(pointCount) && pointCount > 0 ? Math.floor(pointCount) : 0;
  const safeRaster = Number.isFinite(rasterPngBytes) && rasterPngBytes > 0 ? rasterPngBytes : 0;
  const safeShell = Number.isFinite(vectorShellBytes) && vectorShellBytes > 0 ? vectorShellBytes : 0;

  const rawBytes = safeShell + safePts * BYTES_PER_SVG_POINT;
  const hybridBytes = safeShell + Math.ceil((safeRaster * 4) / 3);
  const savingsPercent =
    rawBytes > 0 ? Math.round(((rawBytes - hybridBytes) / rawBytes) * 100) : 0;

  return {
    recommended: shouldUseHybridScatterExport(safePts, threshold),
    pointCount: safePts,
    threshold,
    estimatedRawSvgKb: Math.round((rawBytes / 1024) * 10) / 10,
    estimatedHybridSvgKb: Math.round((hybridBytes / 1024) * 10) / 10,
    savingsPercent,
  };
}
