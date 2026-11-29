// The density-plot viewer: dot / 2-D density / contour / pseudocolor
// plots plus per-population histograms, as Plotly figures.
//
// Reads data ONLY through src/flow/store.ts — this file imports nothing
// outside src/flow, never touches the table grid, and holds no second copy
// of any events. Unload a sample and every builder here throws: there is
// nothing else to fall back on.
//
// Scale rule (scope §4): never plot 100k points 1:1. The density grid is
// computed over the FULL data; only the scatter overlays (dot, pseudocolor)
// are capped/downsampled to FLOW_SCATTER_CAP.

import { getColumn, sampleStats } from "./store";
import type { FlowPopulationPredicate, FlowTransformRef } from "./sample";
import { applyTransformValue, flowAxisTicks, transformFromRef } from "./transforms";
import {
  bin2D,
  binCenters,
  downsampleIndices,
  FLOW_SCATTER_CAP,
  histogram1D,
  pointDensities,
  smoothGrid,
} from "./density";

export interface FlowFigure {
  data: unknown[];
  layout: Record<string, unknown>;
}

export interface FlowPlotOptions {
  sampleId: string;
  xParam: string;
  yParam: string;
  /** Density-grid bins per axis (density/contour/pseudocolor). Default 64. */
  bins?: number;
  /** Most dots drawn (dot/pseudocolor). Default FLOW_SCATTER_CAP. */
  downsampleCap?: number;
  /** Display transforms (seq 448, F2b): the plotted values are
   *  transformed COPIES and the axes get the transform's tickvals /
   *  ticktext — the store is never rewritten (the data transform is the
   *  store's `applyTransform`, not this). */
  xTransform?: FlowTransformRef;
  yTransform?: FlowTransformRef;
  /** Backgating (seq 450, F3): a population's events, highlighted on
   *  this parameter pair as a second scatter trace — additive only, the
   *  base plot is unchanged. `indices` are the population's event
   *  indices (from `resolvePopulationIndices`); the trace is capped the
   *  same way the base scatter is. */
  highlightPopulation?: { indices: readonly number[]; name: string };
  /** Gate overlay (seq 450, F3): the drawn gate shapes for this
   *  parameter pair, as Plotly layout shapes. Range / boolean
   *  predicates have no 2-D geometry and contribute no shape. */
  gateOverlay?: FlowPopulationPredicate[];
}

/** A rectangular population gate on two parameters (the per-population
 *  histogram's populations; the gating engine proper is a later lane). */
export interface FlowGateRect {
  xParam: string;
  yParam: string;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

export interface FlowHistogramOptions {
  sampleId: string;
  param: string;
  bins?: number;
  /** Populations to overlay, each a rect gate; omitted, the whole sample. */
  populations?: { name: string; gate: FlowGateRect }[];
  /** Display transform (seq 448, F2b): the histogram bins the transformed
   *  copy and the x-axis gets the transform's ticks. Gates are still
   *  evaluated on RAW values in this lane — transformed-space gating is
   *  the gating lane's (F3) job. */
  transform?: FlowTransformRef;
}

const layoutFor = (
  title: string,
  xName: string,
  yName: string,
  extra: Record<string, unknown> = {},
  xAxisExtra: Record<string, unknown> = {},
  yAxisExtra: Record<string, unknown> = {},
): Record<string, unknown> => ({
  title,
  xaxis: { title: xName, ...xAxisExtra },
  yaxis: { title: yName, ...yAxisExtra },
  ...extra,
});

/** A transformed copy of a column (or the column itself when no
 *  transform) — the viewer never writes the store's arrays. */
function transformedCopy(values: Float32Array, ref?: FlowTransformRef): Float32Array {
  if (!ref) return values;
  const t = transformFromRef(ref);
  const out = new Float32Array(values.length);
  for (let i = 0; i < values.length; i++) out[i] = applyTransformValue(t, values[i]);
  return out;
}

/** The Plotly tickvals/ticktext for a display transform (none when the
 *  axis is untransformed — Plotly's defaults stand). */
function axisTicks(ref?: FlowTransformRef): Record<string, unknown> {
  if (!ref) return {};
  const { tickvals, ticktext } = flowAxisTicks(transformFromRef(ref));
  return { tickvals, ticktext };
}

function columnsFor(
  sampleId: string,
  xParam: string,
  yParam: string,
  xTransform?: FlowTransformRef,
  yTransform?: FlowTransformRef,
): [Float32Array, Float32Array] {
  return [
    transformedCopy(getColumn(sampleId, xParam), xTransform),
    transformedCopy(getColumn(sampleId, yParam), yTransform),
  ];
}

/** The capped, evenly spread event indices a scatter overlay draws. */
function plottedIndices(sampleId: string, cap: number): Uint32Array {
  return downsampleIndices(sampleStats(sampleId).eventCount, cap, 7);
}

const pick = <T>(values: Float32Array, idx: Uint32Array): T[] => {
  const out: unknown[] = new Array(idx.length);
  for (let i = 0; i < idx.length; i++) out[i] = values[idx[i]];
  return out as T[];
};

/** One gate predicate as a Plotly layout shape (seq 450, F3), or null
 *  when the predicate has no 2-D geometry on this plot (range / boolean
 *  gates, or a gate on other parameters). Rects are native rects;
 *  polygons and ellipses are SVG paths (ellipses sampled at 64 points,
 *  rotation applied); quadrants are full-height / full-width divider
 *  lines at the thresholds. */
export function gateShapeForPredicate(
  predicate: FlowPopulationPredicate,
  xParam: string,
  yParam: string,
): Record<string, unknown> | null {
  const line = { color: "#ef4444", width: 2 };
  const fill = "rgba(239,68,68,0.05)";
  switch (predicate.kind) {
    case "rect": {
      if (predicate.xParam !== xParam || predicate.yParam !== yParam) return null;
      return { type: "rect", x0: predicate.xMin, y0: predicate.yMin, x1: predicate.xMax, y1: predicate.yMax, xref: "x", yref: "y", line, fillcolor: fill };
    }
    case "polygon": {
      if (predicate.xParam !== xParam || predicate.yParam !== yParam) return null;
      const path = predicate.vertices.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x},${y}`).join(" ") + " Z";
      return { type: "path", path, xref: "x", yref: "y", line, fillcolor: fill };
    }
    case "ellipse": {
      if (predicate.xParam !== xParam || predicate.yParam !== yParam) return null;
      const theta = ((predicate.rotation ?? 0) * Math.PI) / 180;
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);
      const points: string[] = [];
      for (let k = 0; k <= 64; k++) {
        const a = (2 * Math.PI * k) / 64;
        const px = predicate.rx * Math.cos(a);
        const py = predicate.ry * Math.sin(a);
        const x = predicate.cx + px * cos - py * sin;
        const y = predicate.cy + px * sin + py * cos;
        points.push(`${k === 0 ? "M" : "L"}${x},${y}`);
      }
      return { type: "path", path: points.join(" ") + " Z", xref: "x", yref: "y", line, fillcolor: fill };
    }
    case "quadrant": {
      if (predicate.xParam !== xParam || predicate.yParam !== yParam) return null;
      return {
        type: "line",
        x0: predicate.xThreshold,
        x1: predicate.xThreshold,
        y0: 0,
        y1: 1,
        xref: "x",
        yref: "paper",
        line,
      };
    }
    default:
      return null;
  }
}

/** The gate shapes for a list of predicates on this plot. */
export function gateShapesForPredicates(
  predicates: readonly FlowPopulationPredicate[],
  xParam: string,
  yParam: string,
): Record<string, unknown>[] {
  return predicates
    .map((p) => gateShapeForPredicate(p, xParam, yParam))
    .filter((s): s is Record<string, unknown> => s !== null);
}

/** Dot plot: WebGL scattergl, density-aware by construction — the capped
 *  overlay sits on the full-data computation underneath, never 1:1. */
export function buildFlowDotPlot(opts: FlowPlotOptions): FlowFigure {
  const [x, y] = columnsFor(opts.sampleId, opts.xParam, opts.yParam, opts.xTransform, opts.yTransform);
  const idx = plottedIndices(opts.sampleId, opts.downsampleCap ?? FLOW_SCATTER_CAP);
  const data: unknown[] = [
    {
      type: "scattergl",
      mode: "markers",
      x: pick<number>(x, idx),
      y: pick<number>(y, idx),
      marker: { color: "#3b82f6", size: 4, opacity: 0.6 },
      showlegend: false,
    },
  ];
  // Backgating (F3): the highlighted population's events as a second,
  // capped scatter trace on the same axes.
  if (opts.highlightPopulation) {
    const { indices, name } = opts.highlightPopulation;
    const cap = opts.downsampleCap ?? FLOW_SCATTER_CAP;
    const kept = indices.length > cap ? downsampleIndices(indices.length, cap, 7).map((k) => indices[k]) : [...indices];
    const hi = Uint32Array.from(kept);
    data.push({
      type: "scattergl",
      mode: "markers",
      name,
      x: pick<number>(x, hi),
      y: pick<number>(y, hi),
      marker: { color: "#ef4444", size: 5, opacity: 0.9 },
      showlegend: true,
    });
  }
  const shapes = opts.gateOverlay ? gateShapesForPredicates(opts.gateOverlay, opts.xParam, opts.yParam) : [];
  return {
    data,
    layout: layoutFor(
      `Dot plot: ${opts.yParam} vs ${opts.xParam}`,
      opts.xParam,
      opts.yParam,
      shapes.length ? { shapes } : {},
      axisTicks(opts.xTransform),
      axisTicks(opts.yTransform),
    ),
  };
}

/** The smoothed 2-D density grid the density/contour/pseudocolor plots
 *  share — binned + Gaussian-smoothed over the FULL sample. */
function densityGrid(opts: FlowPlotOptions) {
  const bins = opts.bins ?? 64;
  const [x, y] = columnsFor(opts.sampleId, opts.xParam, opts.yParam, opts.xTransform, opts.yTransform);
  const grid = bin2D(x, y, bins, bins);
  return { grid, smoothed: smoothGrid(grid.counts, 1.5), x, y };
}

/** 2-D density plot: a heatmap over the smoothed binned grid. */
export function buildFlowDensityPlot(opts: FlowPlotOptions): FlowFigure {
  const { grid, smoothed } = densityGrid(opts);
  return {
    data: [
      {
        type: "heatmap",
        x: binCenters(grid.xEdges),
        y: binCenters(grid.yEdges),
        z: smoothed,
        colorscale: "Viridis",
        showscale: true,
        hoverongaps: false,
      },
    ],
    layout: layoutFor(
      `Density: ${opts.yParam} vs ${opts.xParam}`,
      opts.xParam,
      opts.yParam,
      {},
      axisTicks(opts.xTransform),
      axisTicks(opts.yTransform),
    ),
  };
}

/** Contour plot: contour lines over the same smoothed grid. */
export function buildFlowContourPlot(opts: FlowPlotOptions): FlowFigure {
  const { grid, smoothed } = densityGrid(opts);
  return {
    data: [
      {
        type: "contour",
        x: binCenters(grid.xEdges),
        y: binCenters(grid.yEdges),
        z: smoothed,
        colorscale: "Viridis",
        showscale: true,
        contours: { coloring: "heatmap", showlines: true },
      },
    ],
    layout: layoutFor(
      `Contour: ${opts.yParam} vs ${opts.xParam}`,
      opts.xParam,
      opts.yParam,
      {},
      axisTicks(opts.xTransform),
      axisTicks(opts.yTransform),
    ),
  };
}

/** Pseudocolor plot: capped scattergl dots, each coloured by its local
 *  density (the FlowJo pseudocolor look) on the Viridis scale. */
export function buildFlowPseudocolorPlot(opts: FlowPlotOptions): FlowFigure {
  const { grid, smoothed, x, y } = densityGrid(opts);
  const densities = pointDensities(x, y, smoothed, grid.xEdges, grid.yEdges);
  const idx = plottedIndices(opts.sampleId, opts.downsampleCap ?? FLOW_SCATTER_CAP);
  return {
    data: [
      {
        type: "scattergl",
        mode: "markers",
        x: pick<number>(x, idx),
        y: pick<number>(y, idx),
        marker: {
          color: pick<number>(densities, idx),
          colorscale: "Viridis",
          cmin: 0,
          cmax: 1,
          showscale: true,
          size: 4,
        },
        showlegend: false,
      },
    ],
    layout: layoutFor(
      `Pseudocolor: ${opts.yParam} vs ${opts.xParam}`,
      opts.xParam,
      opts.yParam,
      {},
      axisTicks(opts.xTransform),
      axisTicks(opts.yTransform),
    ),
  };
}

/** The events inside a rect gate, as a filtered copy of one parameter. */
function gatedValues(sampleId: string, param: string, gate: FlowGateRect): Float32Array {
  const values = getColumn(sampleId, param);
  const [gx, gy] = columnsFor(sampleId, gate.xParam, gate.yParam);
  const kept: number[] = [];
  const n = Math.min(values.length, gx.length, gy.length);
  for (let r = 0; r < n; r++) {
    const xv = gx[r];
    const yv = gy[r];
    if (xv >= gate.xMin && xv <= gate.xMax && yv >= gate.yMin && yv <= gate.yMax) kept.push(values[r]);
  }
  return Float32Array.from(kept);
}

/** Per-population histogram: one overlaid bar trace per population, all
 *  binned on the whole sample's range so the overlays compare directly. */
export function buildFlowHistogram(opts: FlowHistogramOptions): FlowFigure {
  const raw = getColumn(opts.sampleId, opts.param);
  const values = transformedCopy(raw, opts.transform);
  const bins = opts.bins ?? 32;
  let lo = Infinity;
  let hi = -Infinity;
  for (let r = 0; r < values.length; r++) {
    const v = values[r];
    if (Number.isFinite(v)) {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }
  const range: [number, number] = lo === Infinity ? [0, 0] : [lo, hi];
  const populations: { name: string; gate: FlowGateRect | null }[] = opts.populations ?? [
    { name: opts.param, gate: null },
  ];
  const data = populations.map(({ name, gate }) => {
    const subset = gate ? transformedCopy(gatedValues(opts.sampleId, opts.param, gate), opts.transform) : values;
    const { edges, counts } = histogram1D(subset, bins, range);
    return {
      type: "bar",
      name,
      x: binCenters(edges),
      y: counts,
      width: edges.map((e, i) => (i + 1 < edges.length ? edges[i + 1] - e : 0)).slice(0, bins),
      opacity: 0.7,
    };
  });
  return {
    data,
    layout: layoutFor(
      `Histogram: ${opts.param}`,
      opts.param,
      "Count",
      { bargap: 0, barmode: "overlay" },
      axisTicks(opts.transform),
    ),
  };
}
