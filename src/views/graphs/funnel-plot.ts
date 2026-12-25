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
}

const Z_95 = 1.959963984540054;
const Z_99 = 2.5758293035489004;

/** Build inverted-SE funnel plot geometry from studies and pooled meta result. */
export function buildFunnelPlotData(
  studies: readonly MetaStudy[],
  meta: Pick<MetaAnalysisResult, "estimate">,
  opts?: { show99?: boolean },
): FunnelPlotData {
  const maxSe = Math.max(0.01, ...studies.map((s) => s.se));
  const yMax = maxSe * 1.1;
  const est = meta.estimate;

  const data: FunnelPlotData = {
    yAxisRange: [yMax, 0],
    centerLine: { x: [est, est], y: [0, yMax] },
    funnel95: {
      x: [est - Z_95 * yMax, est, est + Z_95 * yMax],
      y: [yMax, 0, yMax],
    },
    points: studies.map((s) => ({ name: s.name, x: s.effect, y: s.se })),
  };

  if (opts?.show99) {
    data.funnel99 = {
      x: [est - Z_99 * yMax, est, est + Z_99 * yMax],
      y: [yMax, 0, yMax],
    };
  }
  return data;
}
