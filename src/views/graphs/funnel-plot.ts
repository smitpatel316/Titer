// Pure Funnel Plot geometry builder linked to Meta-Analysis results (Roadmap S2-5).
//
// Produces inverted Y-axis (SE = 0 at top, max SE at bottom), pseudo-95%
// (and optional 99%) confidence funnel triangle vertices, study scatter points,
// and central pooled-effect reference line. Zero React/Plotly runtime deps.
import type { MetaAnalysisResult, MetaStudy } from "../../stats/column/meta-analysis";

export interface FunnelLine {
  x: number[];
  y: number[];
}

export interface FunnelPlotData {
  yAxisRange: [number, number];
  centerLine: FunnelLine;
  funnel95: FunnelLine;
  funnel99?: FunnelLine;
  points: { name: string; x: number; y: number }[];
  /** Studies left out because their effect/SE cannot be drawn (sweep 173
   *  C8): a non-finite effect, or an SE that is not a positive finite
   *  number. Named so the caller can say so instead of silently
   *  dropping them. */
  omittedStudies: string[];
  /** False when there is nothing drawable: no valid studies, or a
   *  non-finite pooled estimate. The geometry is then empty (no funnel
   *  triangle around a meaningless centre) and the caller shows its
   *  empty state. */
  valid: boolean;
}

const Z_95 = 1.959963984540054;
const Z_99 = 2.5758293035489004;

/** A study that can be drawn: finite effect, positive finite SE. */
export const isDrawableStudy = (s: MetaStudy): boolean =>
  Number.isFinite(s.effect) && Number.isFinite(s.se) && s.se > 0;

/** Build inverted-SE funnel plot geometry from studies and pooled meta result. */
export function buildFunnelPlotData(
  studies: readonly MetaStudy[],
  meta: Pick<MetaAnalysisResult, "estimate">,
  opts?: { show99?: boolean },
): FunnelPlotData {
  const drawable = studies.filter(isDrawableStudy);
  const omittedStudies = studies.filter((s) => !isDrawableStudy(s)).map((s) => s.name);
  const est = meta.estimate;
  if (!drawable.length || !Number.isFinite(est)) {
    return {
      yAxisRange: [0, 0],
      centerLine: { x: [], y: [] },
      funnel95: { x: [], y: [] },
      points: [],
      omittedStudies,
      valid: false,
    };
  }
  let maxSe = 0.01;
  for (const s of drawable) maxSe = Math.max(maxSe, s.se);
  const yMax = maxSe * 1.1;

  const data: FunnelPlotData = {
    yAxisRange: [yMax, 0],
    centerLine: { x: [est, est], y: [0, yMax] },
    funnel95: {
      x: [est - Z_95 * yMax, est, est + Z_95 * yMax],
      y: [yMax, 0, yMax],
    },
    points: drawable.map((s) => ({ name: s.name, x: s.effect, y: s.se })),
    omittedStudies,
    valid: true,
  };

  if (opts?.show99) {
    data.funnel99 = {
      x: [est - Z_99 * yMax, est, est + Z_99 * yMax],
      y: [yMax, 0, yMax],
    };
  }
  return data;
}
