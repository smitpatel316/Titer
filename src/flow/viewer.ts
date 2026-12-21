// The density-plot viewer: dot / 2-D density / contour / pseudocolor
// plots plus per-population histograms, as Plotly figures.
//
// Reads events only through src/flow/store.ts and holds no second copy
// of them. Unload a sample and every builder here throws: there is
// nothing else to fall back on.
//
// Scale rule (scope §4): never plot 100k points 1:1. The density grid is
// computed over the FULL data; only the scatter overlays (dot, pseudocolor)
// are capped/downsampled to FLOW_SCATTER_CAP.

import { getColumn, sampleStats } from "./store";
import type { FlowPopulationPredicate, FlowPopulationRef, FlowTransformRef } from "./sample";
import { applyTransformValue, flowAxisTicks, transformFromRef } from "./transforms";
import {
  bin2D,
  binCenters,
  boundedFlowCount,
  downsampleIndices,
  effectiveDownsampleCap,
  finiteRange,
  FLOW_BIN_LIMITS,
  FLOW_SCATTER_CAP,
  histogram1D,
  pointDensities,
  smoothGrid,
} from "./density";
import { resolvePopulationIndices } from "./stats";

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
   *  predicates have no 2-D geometry and contribute no shape. An entry
   *  may carry a label (the population's name + % — Dec 18 QA: a drawn
   *  gate must say what it caught, on the plot). */
  gateOverlay?: (FlowPopulationPredicate | { predicate: FlowPopulationPredicate; label: string; id?: string })[];
  /** Restrict the plot to one gated population (seq 450, F3): only that
   *  population's events are binned / drawn. The population's predicate
   *  comes from `gatingPopulations` (the sample's gating tree) and is
   *  resolved by the stats engine (`resolvePopulationIndices`), so the
   *  plot's membership is exactly the population stats' membership.
   *  Omitted: the whole sample. */
  populationId?: string;
  /** The sample's gating tree — the population's predicate comes from
   *  here. Required when `populationId` is set; the caller (graph view,
   *  export) attaches the live tree, so a gate edit moves the plot. */
  gatingPopulations?: FlowPopulationRef[];
}

/** A rectangular population gate on two parameters (the legacy
 *  per-population histogram overlay: a gate without a gating-tree
 *  population behind it). New code names populations by id instead. */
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
   *  copy and the x-axis gets the transform's ticks. Gates evaluate on
   *  the plotted (compensated + transformed) values — the same values the
   *  plot shows — so a gate drawn on the axis selects exactly the events
   *  the plot shows inside it. */
  transform?: FlowTransformRef;
  /** Restrict the histogram to one gated population (its events only). */
  populationId?: string;
  /** Overlay one trace per named population, each binned on the whole
   *  sample's range so the overlays compare directly. Wins over
   *  `populationId` when non-empty. */
  overlayPopulationIds?: string[];
  /** The sample's gating tree — the populations' predicates come from
   *  here. Required when `populationId` / `overlayPopulationIds` is set. */
  gatingPopulations?: FlowPopulationRef[];
}

// Axis titles in Plotly's object form ({ title: { text } }), as every
// other graph family draws them, with automargin so the title always has
// room (Dec 18 QA: string titles on flow graphs never showed — Smit
// couldn't tell X=FSC-A from Y=SSC-A on the dot plot).
const layoutFor = (
  title: string,
  xName: string,
  yName: string,
  extra: Record<string, unknown> = {},
  xAxisExtra: Record<string, unknown> = {},
  yAxisExtra: Record<string, unknown> = {},
): Record<string, unknown> => ({
  title: { text: title },
  xaxis: { title: { text: xName }, automargin: true, ...xAxisExtra },
  yaxis: { title: { text: yName }, automargin: true, ...yAxisExtra },
  ...extra,
});

/** A transformed copy of a column (or the column itself when no
 *  transform) — the viewer never writes the store's arrays. */
function transformedCopy(values: Float32Array, ref?: FlowTransformRef): Float32Array {
  if (!ref) return values;
  const t = transformFromRef(ref);
  const out = new Float32Array(values.length);
  // Bug 127: a non-finite event plots as NaN (Plotly drops it) — never
  // as the bogus finite coordinate solveMonotonic used to return (-2/0).
  for (let i = 0; i < values.length; i++) out[i] = Number.isFinite(values[i]) ? applyTransformValue(t, values[i]) : NaN;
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

/** Every population of a gating tree, resolved to its event indices by
 *  the stats engine — the same membership the population stats report.
 *  `plotted` overrides columns with the display-transformed copies the
 *  plot shows, so a gate evaluates on the plotted values; every other
 *  parameter reads the store's readable column (compensated when active,
 *  else raw, plus any store-level transform). */
function gatingIndices(
  sampleId: string,
  gatingPopulations: readonly FlowPopulationRef[],
  plotted: ReadonlyMap<string, Float32Array>,
): Map<string, number[]> {
  const paramNames = sampleStats(sampleId).params.map((p) => p.name);
  const columns = paramNames.map((name) => plotted.get(name) ?? getColumn(sampleId, name));
  return resolvePopulationIndices(columns, paramNames, gatingPopulations);
}

/** One population's event indices, or null when no population is named.
 *  Throws when the tree is missing or the id is not in it — a plot
 *  restricted to a population that does not exist draws nothing silently
 *  nowhere; the caller says so instead. */
function populationIndices(
  sampleId: string,
  populationId: string | undefined,
  gatingPopulations: FlowPopulationRef[] | undefined,
  plotted: ReadonlyMap<string, Float32Array>,
): number[] | null {
  if (!populationId) return null;
  if (!gatingPopulations?.length) {
    throw new Error(`flow plot: population "${populationId}" needs the sample's gating tree`);
  }
  const indices = gatingIndices(sampleId, gatingPopulations, plotted).get(populationId);
  if (!indices) throw new Error(`flow plot: unknown population "${populationId}"`);
  return indices;
}

const populationName = (gatingPopulations: readonly FlowPopulationRef[] | undefined, id: string): string =>
  gatingPopulations?.find((p) => p.id === id)?.name ?? id;

/** The columns a 2-D builder plots: the full sample, or one gated
 *  population's events when `populationId` is set. The density grid is
 *  binned over the FULL population (never downsampled); only the scatter
 *  overlays draw a capped subset of it. The grid keeps the whole
 *  sample's ranges, so a gated plot sits on the same axes as its parent. */
function plottedColumns(opts: FlowPlotOptions): {
  fullX: Float32Array;
  fullY: Float32Array;
  x: Float32Array;
  y: Float32Array;
  count: number;
  populationName?: string;
} {
  const [fullX, fullY] = columnsFor(opts.sampleId, opts.xParam, opts.yParam, opts.xTransform, opts.yTransform);
  const indices = populationIndices(
    opts.sampleId,
    opts.populationId,
    opts.gatingPopulations,
    new Map([
      [opts.xParam, fullX],
      [opts.yParam, fullY],
    ]),
  );
  if (!indices) {
    return { fullX, fullY, x: fullX, y: fullY, count: sampleStats(opts.sampleId).eventCount };
  }
  return {
    fullX,
    fullY,
    x: Float32Array.from(indices, (i) => fullX[i]),
    y: Float32Array.from(indices, (i) => fullY[i]),
    count: indices.length,
    populationName: populationName(opts.gatingPopulations, opts.populationId!),
  };
}

/** The capped, evenly spread event indices a scatter overlay draws. */
function plottedIndices(count: number, cap: unknown): Uint32Array {
  // bug138: the cap is bounded here (invalid caps fall back to the default)
  // so a raw file/caller value can neither empty the trace nor draw past it.
  return downsampleIndices(count, effectiveDownsampleCap(cap), 7);
}

/** The on-figure note when a scatter overlay drew a capped subset of the
 *  events: the cap must be loud on the plot (and in its exports), never
 *  a silently thinned dot plot. `what` names the population the count
 *  belongs to and `row` stacks a second note above the first, so the
 *  main and highlight caps never overprint at one position (sweep 128). */
const cappedNote = (drawn: number, total: number, what = "Dots", row = 0): Record<string, unknown>[] =>
  total > drawn
    ? [
        {
          text: `${what} capped for speed: showing ${drawn} of ${total} events.`,
          xref: "paper",
          yref: "paper",
          x: 0.02,
          y: 0.02 + row * 0.045,
          xanchor: "left",
          yanchor: "bottom",
          showarrow: false,
          font: { size: 11 },
        },
      ]
    : [];

const pick = <T>(values: Float32Array, idx: Uint32Array): T[] => {
  const out: unknown[] = new Array(idx.length);
  for (let i = 0; i < idx.length; i++) out[i] = values[idx[i]];
  return out as T[];
};

/** One gate predicate as Plotly layout shapes (seq 450, F3) — usually
 *  one; a quadrant gate is two divider lines, one per threshold — or an
 *  empty list when the predicate has no 2-D geometry on this plot
 *  (range / boolean gates, or a gate on other parameters). Rects are
 *  native rects; polygons and ellipses are SVG paths (ellipses sampled
 *  at 64 points, rotation applied); quadrants are full-height /
 *  full-width divider lines at the thresholds. */
export function gateShapeForPredicate(
  predicate: FlowPopulationPredicate,
  xParam: string,
  yParam: string,
): Record<string, unknown>[] {
  const line = { color: "#ef4444", width: 2 };
  const fill = "rgba(239,68,68,0.05)";
  switch (predicate.kind) {
    case "rect": {
      if (predicate.xParam !== xParam || predicate.yParam !== yParam) return [];
      return [{ type: "rect", x0: predicate.xMin, y0: predicate.yMin, x1: predicate.xMax, y1: predicate.yMax, xref: "x", yref: "y", line, fillcolor: fill }];
    }
    case "polygon": {
      if (predicate.xParam !== xParam || predicate.yParam !== yParam) return [];
      const path = predicate.vertices.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x},${y}`).join(" ") + " Z";
      return [{ type: "path", path, xref: "x", yref: "y", line, fillcolor: fill }];
    }
    case "ellipse": {
      if (predicate.xParam !== xParam || predicate.yParam !== yParam) return [];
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
      return [{ type: "path", path: points.join(" ") + " Z", xref: "x", yref: "y", line, fillcolor: fill }];
    }
    case "quadrant": {
      if (predicate.xParam !== xParam || predicate.yParam !== yParam) return [];
      return [
        {
          type: "line",
          x0: predicate.xThreshold,
          x1: predicate.xThreshold,
          y0: 0,
          y1: 1,
          xref: "x",
          yref: "paper",
          line,
        },
        {
          type: "line",
          x0: 0,
          x1: 1,
          y0: predicate.yThreshold,
          y1: predicate.yThreshold,
          xref: "paper",
          yref: "y",
          line,
        },
      ];
    }
    default:
      return [];
  }
}

/** Where a gate's label sits: the top-centre of its geometry, in axis
 *  values; none when the predicate has no 2-D geometry on this pair. */
function gateLabelAt(
  predicate: FlowPopulationPredicate,
  xParam: string,
  yParam: string,
): { x: number; y: number } | undefined {
  switch (predicate.kind) {
    case "rect":
      if (predicate.xParam !== xParam || predicate.yParam !== yParam) return undefined;
      return { x: (predicate.xMin + predicate.xMax) / 2, y: predicate.yMax };
    case "ellipse":
      if (predicate.xParam !== xParam || predicate.yParam !== yParam) return undefined;
      return { x: predicate.cx, y: predicate.cy + predicate.ry };
    case "polygon": {
      if (predicate.xParam !== xParam || predicate.yParam !== yParam || !predicate.vertices.length)
        return undefined;
      // Loop, never spread: a workspace polygon can carry more
      // vertices than the argument stack holds (sweep 142).
      let minX = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const [x, y] of predicate.vertices) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
      return { x: (minX + maxX) / 2, y: maxY };
    }
    default:
      return undefined;
  }
}

/** The layout pieces a gate overlay contributes: its shapes plus a label
 *  annotation per labelled gate on this parameter pair. */
function gateOverlayParts(opts: FlowPlotOptions): {
  shapes: Record<string, unknown>[];
  annotations: Record<string, unknown>[];
} {
  const shapes: Record<string, unknown>[] = [];
  const annotations: Record<string, unknown>[] = [];
  for (const entry of opts.gateOverlay ?? []) {
    const predicate = "predicate" in entry ? entry.predicate : entry;
    // Named for the drag-edit preview (Dec 20 QA): the plot finds a
    // gate's shape/label by population id to move it live.
    const id = "predicate" in entry ? entry.id : undefined;
    shapes.push(
      ...gateShapeForPredicate(predicate, opts.xParam, opts.yParam).map((shape) =>
        id ? { ...shape, name: `flow-gate:${id}` } : shape,
      ),
    );
    if ("label" in entry) {
      const at = gateLabelAt(predicate, opts.xParam, opts.yParam);
      if (at) {
        annotations.push({
          ...(entry.id ? { name: `flow-gate-label:${entry.id}` } : {}),
          text: entry.label,
          x: at.x,
          y: at.y,
          xref: "x",
          yref: "y",
          xanchor: "center",
          yanchor: "bottom",
          showarrow: false,
          font: { size: 12, color: "#ef4444" },
        });
      }
    }
  }
  return { shapes, annotations };
}

/** The layout extra a gate overlay contributes (shapes + labels). */
function gateExtra(opts: FlowPlotOptions): Record<string, unknown> {
  const gates = gateOverlayParts(opts);
  return {
    ...(gates.shapes.length ? { shapes: gates.shapes } : {}),
    ...(gates.annotations.length ? { annotations: gates.annotations } : {}),
  };
}

/** Dot plot: WebGL scattergl, density-aware by construction — the capped
 *  overlay sits on the full-data computation underneath, never 1:1. When
 *  restricted to a population, the cap applies to that population's
 *  events, and every dot drawn is inside the gate. */
export function buildFlowDotPlot(opts: FlowPlotOptions): FlowFigure {
  const { x, y, count, populationName: pop } = plottedColumns(opts);
  const idx = plottedIndices(count, opts.downsampleCap ?? FLOW_SCATTER_CAP);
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
  let highlightDrawn = 0;
  let highlightTotal = 0;
  if (opts.highlightPopulation) {
    const { indices, name } = opts.highlightPopulation;
    // bug138: the highlight trace goes through the same bound as
    // plottedIndices — a raw cap no longer draws up to 100k dots or none.
    const cap = effectiveDownsampleCap(opts.downsampleCap);
    const kept = indices.length > cap ? downsampleIndices(indices.length, cap, 7).map((k) => indices[k]) : [...indices];
    highlightDrawn = kept.length;
    highlightTotal = indices.length;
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
  const gates = gateOverlayParts(opts);
  const shapes = gates.shapes;
  const notes = cappedNote(idx.length, count);
  if (opts.highlightPopulation)
    notes.push(...cappedNote(highlightDrawn, highlightTotal, "Highlight", notes.length));
  notes.push(...gates.annotations);

  return {
    data,
    layout: layoutFor(
      `Dot plot: ${opts.yParam} vs ${opts.xParam}${pop ? ` — ${pop}` : ""}`,
      opts.xParam,
      opts.yParam,
      { ...(shapes.length ? { shapes } : {}), ...(notes.length ? { annotations: notes } : {}) },
      axisTicks(opts.xTransform),
      axisTicks(opts.yTransform),
    ),
  };
}

/** The smoothed 2-D density grid the density/contour/pseudocolor plots
 *  share — binned + Gaussian-smoothed over the FULL sample (or the FULL
 *  gated population when restricted), on the whole sample's ranges. */
function densityGrid(opts: FlowPlotOptions) {
  // Audit bound: non-integer / out-of-range bins clamp to [8, 256] (8.6 -> 9).
  const bins = boundedFlowCount(opts.bins, FLOW_BIN_LIMITS) ?? 64;
  const { fullX, fullY, x, y, populationName: pop } = plottedColumns(opts);
  const grid = bin2D(x, y, bins, bins, finiteRange(fullX), finiteRange(fullY));
  return { grid, smoothed: smoothGrid(grid.counts, 1.5), x, y, populationName: pop };
}

/** 2-D density plot: a heatmap over the smoothed binned grid. */
export function buildFlowDensityPlot(opts: FlowPlotOptions): FlowFigure {
  const { grid, smoothed, populationName: pop } = densityGrid(opts);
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
      `Density: ${opts.yParam} vs ${opts.xParam}${pop ? ` — ${pop}` : ""}`,
      opts.xParam,
      opts.yParam,
      gateExtra(opts),
      axisTicks(opts.xTransform),
      axisTicks(opts.yTransform),
    ),
  };
}

/** Contour plot: contour lines over the same smoothed grid. */
export function buildFlowContourPlot(opts: FlowPlotOptions): FlowFigure {
  const { grid, smoothed, populationName: pop } = densityGrid(opts);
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
      `Contour: ${opts.yParam} vs ${opts.xParam}${pop ? ` — ${pop}` : ""}`,
      opts.xParam,
      opts.yParam,
      gateExtra(opts),
      axisTicks(opts.xTransform),
      axisTicks(opts.yTransform),
    ),
  };
}

/** Pseudocolor plot: capped scattergl dots, each coloured by its local
 *  density (the FlowJo pseudocolor look) on the Viridis scale. */
export function buildFlowPseudocolorPlot(opts: FlowPlotOptions): FlowFigure {
  const { grid, smoothed, x, y, populationName: pop } = densityGrid(opts);
  const densities = pointDensities(x, y, smoothed, grid.xEdges, grid.yEdges);
  const idx = plottedIndices(x.length, opts.downsampleCap ?? FLOW_SCATTER_CAP);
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
      `Pseudocolor: ${opts.yParam} vs ${opts.xParam}${pop ? ` — ${pop}` : ""}`,
      opts.xParam,
      opts.yParam,
      (() => {
        const gates = gateOverlayParts(opts);
        const notes = [...cappedNote(idx.length, x.length), ...gates.annotations];
        return {
          ...(gates.shapes.length ? { shapes: gates.shapes } : {}),
          ...(notes.length ? { annotations: notes } : {}),
        };
      })(),
      axisTicks(opts.xTransform),
      axisTicks(opts.yTransform),
    ),
  };
}

/** Per-population histogram: one overlaid bar trace per population, all
 *  binned on the whole sample's range so the overlays compare directly.
 *  Populations come from the gating tree by id (`overlayPopulationIds` /
 *  `populationId`, resolved by the stats engine — the same membership the
 *  population stats report), or from legacy rect gates, which are run
 *  through the same engine so their counts match too. */
export function buildFlowHistogram(opts: FlowHistogramOptions): FlowFigure {
  const raw = getColumn(opts.sampleId, opts.param);
  const values = transformedCopy(raw, opts.transform);
  const bins = boundedFlowCount(opts.bins, FLOW_BIN_LIMITS) ?? 32;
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
  const plotted = new Map([[opts.param, values]]);
  // The overlaid populations, each as its name + its events' values.
  let overlays: { name: string; values: Float32Array }[];
  const overlayIds = opts.overlayPopulationIds?.length
    ? opts.overlayPopulationIds
    : opts.populationId
      ? [opts.populationId]
      : undefined;
  if (overlayIds) {
    if (!opts.gatingPopulations?.length) {
      throw new Error(`flow histogram: population "${overlayIds[0]}" needs the sample's gating tree`);
    }
    const byId = gatingIndices(opts.sampleId, opts.gatingPopulations, plotted);
    overlays = overlayIds.map((id) => {
      const indices = byId.get(id);
      if (!indices) throw new Error(`flow plot: unknown population "${id}"`);
      return {
        name: populationName(opts.gatingPopulations, id),
        values: Float32Array.from(indices, (i) => values[i]),
      };
    });
  } else if (opts.populations?.length) {
    // Legacy rect gates as a one-level tree under a root, resolved by the
    // same engine — their membership is the engine's, not a second copy.
    const tree: FlowPopulationRef[] = [
      { id: "__root__", name: "All events", parentId: null },
      ...opts.populations.map(({ name, gate }, k) => ({
        id: `__pop_${k}__`,
        name,
        parentId: "__root__" as string | null,
        predicate: {
          kind: "rect" as const,
          xParam: gate.xParam,
          yParam: gate.yParam,
          xMin: gate.xMin,
          xMax: gate.xMax,
          yMin: gate.yMin,
          yMax: gate.yMax,
        },
      })),
    ];
    const byId = gatingIndices(opts.sampleId, tree, plotted);
    overlays = opts.populations.map(({ name }, k) => ({
      name,
      values: Float32Array.from(byId.get(`__pop_${k}__`) ?? [], (i) => values[i]),
    }));
  } else {
    overlays = [{ name: opts.param, values }];
  }
  const data = overlays.map(({ name, values: subset }) => {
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
