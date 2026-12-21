// FlowJo graph modules (seq 442 + seq 450): the density-plot viewer's Plotly
// figures as GraphModules, so they ride the existing registry + export
// pipeline (PNG/TIFF/SVG; scattergl traces convert to plain scatter on
// export via `vectorTraces`, as the volcano does).
//
// A flow graph reads its events from the event store
// (src/flow/store.ts), not from a table — `build` ignores the table
// columns and plots the sample + parameters named by the graph options
// (`flowSampleId` / `flowXParam` / `flowYParam` / `flowBins` /
// `flowDownsampleCap`). With no sample named it draws its axes only, never
// crashes. A graph restricted to a population (`flowPopulationId`, or the
// histogram's `flowPopulationIds`) plots exactly that population's events,
// resolved by the stats engine over the same compensated + transformed
// values the plot shows; the gating tree behind the ids is attached live
// at render time (`withFlowPopulations`), so a gate edit moves the plot.
// A graph whose sample is not loaded (or whose population is gone) also
// draws its axes only — the Format panel's pickers are where the user
// fixes it. These types are NOT in GRAPH_OPTIONS_BY_TABLE: no picker offers
// them while the flow toggle is off (opt-in, off by default); the sample
// picker lists them as FLOW_GRAPH_OPTIONS (see src/views/graphs/index.ts).
import type { GraphOptions, ProjectNode } from "../../store/types";
import type { Column } from "../../lib/dataset";
import type { GraphFigure, GraphModule } from ".";
import {
  buildFlowContourPlot,
  buildFlowDensityPlot,
  buildFlowDotPlot,
  buildFlowHistogram,
  buildFlowPseudocolorPlot,
  type FlowFigure,
} from "../../flow/viewer";
import { chromeLayout, titleOf, XY_AXES, xAxisRange, yAxisRange } from "./plot-helpers";
import { defaultFlowParams, gateLabel } from "../../flow/gate-draw";
import { getColumn, sampleStats } from "../../flow/store";
import { resolvePopulationIndices } from "../../flow/stats";
import type { FlowPopulationPredicate } from "../../flow/sample";

/** The live gating tree for a flow graph's options: the sample node's
 *  gating populations, attached at render time (never persisted) so a
 *  gate edit moves the plot without re-saving the graph. The options
 *  come back unchanged when there is no sample or no tree — the builders
 *  then throw a clear error only if a population is actually named. */
export function withFlowPopulations(
  options: GraphOptions,
  nodes: Record<string, ProjectNode>,
): GraphOptions {
  if (!options.flowSampleId) return options;
  const sample = nodes[options.flowSampleId];
  const populations =
    sample?.type === "sample" ? sample.flowSample?.gating?.populations : undefined;
  if (!populations?.length) return options;
  return { ...options, flowPopulations: populations };
}

/** A flow graph is one of the five flow modules. */
export const isFlowGraphType = (type: string): boolean => type.startsWith("flow-");

/** A graph's Format panel's axis scale/range/step applied to its layout:
 *  the flow builders draw values on both axes (XY_AXES), so a
 *  log scale or a typed bound must reach the layout — the viewer itself
 *  knows nothing of GraphOptions (it never imports outside src/flow).
 *  The axes-only figure gets it too, so the settings move the axes even
 *  before a sample is named. Titles are untouched: the range helpers
 *  return only type/ticks/range, never a title. */
const axisTitleText = (axis: unknown): string => {
  const title = (axis as { title?: { text?: string } | string } | undefined)?.title;
  return typeof title === "string" ? title : (title?.text ?? "");
};

const withAxes = (fig: GraphFigure, options: GraphOptions): GraphFigure => {
  const chrome = chromeLayout(options);
  // A title typed by hand wins over the builder's parameter title; a
  // deleted title stays deleted (titleOf). The graph title likewise:
  // the user's, else the builder's "Dot plot: Y vs X".
  const xText = titleOf(options, "x", axisTitleText(fig.layout.xaxis));
  const yText = titleOf(options, "y", axisTitleText(fig.layout.yaxis));
  return {
    ...fig,
    layout: {
      ...chrome,
      ...fig.layout,
      ...(options.title ? { title: chrome.title } : {}),
      xaxis: {
        ...((fig.layout.xaxis as Record<string, unknown> | undefined) ?? {}),
        ...xAxisRange(options, undefined, options.gridX),
        title: { text: xText },
        automargin: true,
      },
      yaxis: {
        ...((fig.layout.yaxis as Record<string, unknown> | undefined) ?? {}),
        ...yAxisRange(options, undefined, options.gridY),
        title: { text: yText },
        automargin: true,
      },
    },
  };
};

/** The parameters a flow graph plots: the picks in its options, else the
 *  defaults for its sample (FSC-A × SSC-A when present — Dec 18 QA), so a
 *  graph whose picks were cleared (sample changed) still draws labelled
 *  axes instead of empty ones. Undefined when no sample is loaded. */
export function effectiveFlowParams(options: GraphOptions): { x?: string; y?: string } {
  if (options.flowXParam && options.flowYParam) {
    return { x: options.flowXParam, y: options.flowYParam };
  }
  let defaults: { x?: string; y?: string } = {};
  if (options.flowSampleId) {
    try {
      defaults = defaultFlowParams(sampleStats(options.flowSampleId).params.map((p) => p.name));
    } catch {
      defaults = {};
    }
  }
  const x = options.flowXParam ?? defaults.x;
  const y = options.flowYParam ?? defaults.y;
  // A lone pick equal to the other axis's default (X picked as
  // SSC-A, Y unpicked) must not plot a parameter against itself
  // (sweep 142): the unpicked axis stays unpicked.
  return {
    x: options.flowXParam || x !== y ? x : undefined,
    y: options.flowYParam || x !== y ? y : undefined,
  };
}

/** The gate overlay for a 2-D flow graph: every population gated on this
 *  parameter pair, labelled with its % of parent (Dec 18 QA: drawing a
 *  gate must show what it caught). Membership is the stats engine's, so
 *  the % is the population stats' %. Empty when the sample is unloaded
 *  or no gate sits on this pair — the viewer filters by pair too. */
function gateOverlayFor(
  options: GraphOptions,
): { predicate: FlowPopulationPredicate; label: string; id: string }[] {
  const populations = options.flowPopulations ?? [];
  const gated = populations.filter((p) => p.predicate);
  if (!options.flowSampleId || !gated.length) return [];
  try {
    const paramNames = sampleStats(options.flowSampleId).params.map((p) => p.name);
    const columns = paramNames.map((name) => getColumn(options.flowSampleId!, name));
    const indices = resolvePopulationIndices(columns, paramNames, populations);
    const total = sampleStats(options.flowSampleId).eventCount;
    return gated.map((p) => {
      const count = indices.get(p.id)?.length ?? 0;
      const parentCount =
        p.parentId === null ? total : (indices.get(p.parentId)?.length ?? total);
      const pct = parentCount > 0 ? (count / parentCount) * 100 : 0;
      return { predicate: p.predicate!, label: gateLabel(p.name, pct), id: p.id };
    });
  } catch {
    return [];
  }
}

const axesOnly = (xName: string, yName: string, options: GraphOptions): GraphFigure =>
  withAxes(
    {
      data: [],
      layout: {
        xaxis: { title: { text: xName || "X" }, automargin: true },
        yaxis: { title: { text: yName || "Y" }, automargin: true },
      },
    },
    options,
  );

const asFigure = (fig: FlowFigure, options: GraphOptions): GraphFigure =>
  withAxes({ data: fig.data, layout: fig.layout }, options);

/** Build a flow figure, or its axes only when the sample behind it is
 *  not there to draw from (unloaded sample, unknown parameter, a
 *  population that no longer exists): a flow graph never crashes its
 *  view. The builders themselves still throw (the checks pin that), so
 *  a builder regression is caught by the suite, not masked here. */
const safeBuild = (
  options: GraphOptions,
  build: () => FlowFigure,
  xName: string,
  yName: string,
): GraphFigure => {
  try {
    return asFigure(build(), options);
  } catch {
    return axesOnly(xName, yName, options);
  }
};

const dotPlot: GraphModule = {
  label: "Flow dot plot",
  family: "xy",
  axes: XY_AXES,
  defaults: { pointSize: 4 },
  points: () => true,
  build: (_columns: Column[], options: GraphOptions) => {
    const { x: xParam, y: yParam } = effectiveFlowParams(options);
    if (!options.flowSampleId || !xParam || !yParam) {
      return axesOnly(xParam ?? "", yParam ?? "", options);
    }
    return safeBuild(
      options,
      () =>
        buildFlowDotPlot({
          sampleId: options.flowSampleId!,
          xParam,
          yParam,
          bins: options.flowBins,
          downsampleCap: options.flowDownsampleCap,
          populationId: options.flowPopulationId,
          gatingPopulations: options.flowPopulations,
          gateOverlay: gateOverlayFor(options),
        }),
      xParam,
      yParam,
    );
  },
};

const densityPlot: GraphModule = {
  label: "Flow density plot",
  family: "heatmap",
  axes: XY_AXES,
  palette: "viridis",
  build: (_columns: Column[], options: GraphOptions) => {
    const { x: xParam, y: yParam } = effectiveFlowParams(options);
    if (!options.flowSampleId || !xParam || !yParam) {
      return axesOnly(xParam ?? "", yParam ?? "", options);
    }
    return safeBuild(
      options,
      () =>
        buildFlowDensityPlot({
          sampleId: options.flowSampleId!,
          xParam,
          yParam,
          bins: options.flowBins,
          populationId: options.flowPopulationId,
          gatingPopulations: options.flowPopulations,
          gateOverlay: gateOverlayFor(options),
        }),
      xParam,
      yParam,
    );
  },
};

const contourPlot: GraphModule = {
  label: "Flow contour plot",
  family: "heatmap",
  axes: XY_AXES,
  palette: "viridis",
  build: (_columns: Column[], options: GraphOptions) => {
    const { x: xParam, y: yParam } = effectiveFlowParams(options);
    if (!options.flowSampleId || !xParam || !yParam) {
      return axesOnly(xParam ?? "", yParam ?? "", options);
    }
    return safeBuild(
      options,
      () =>
        buildFlowContourPlot({
          sampleId: options.flowSampleId!,
          xParam,
          yParam,
          bins: options.flowBins,
          populationId: options.flowPopulationId,
          gatingPopulations: options.flowPopulations,
          gateOverlay: gateOverlayFor(options),
        }),
      xParam,
      yParam,
    );
  },
};

const pseudocolorPlot: GraphModule = {
  label: "Flow pseudocolor plot",
  family: "xy",
  axes: XY_AXES,
  defaults: { pointSize: 4 },
  points: () => true,
  build: (_columns: Column[], options: GraphOptions) => {
    const { x: xParam, y: yParam } = effectiveFlowParams(options);
    if (!options.flowSampleId || !xParam || !yParam) {
      return axesOnly(xParam ?? "", yParam ?? "", options);
    }
    return safeBuild(
      options,
      () =>
        buildFlowPseudocolorPlot({
          sampleId: options.flowSampleId!,
          xParam,
          yParam,
          bins: options.flowBins,
          downsampleCap: options.flowDownsampleCap,
          populationId: options.flowPopulationId,
          gatingPopulations: options.flowPopulations,
          gateOverlay: gateOverlayFor(options),
        }),
      xParam,
      yParam,
    );
  },
};

const flowHistogram: GraphModule = {
  label: "Flow histogram",
  family: "histogram",
  axes: XY_AXES,
  defaults: { fill: 0.7 },
  patterns: () => true,
  build: (_columns: Column[], options: GraphOptions) => {
    // A histogram has no Y axis, so a stale Y pick equal to the
    // default X must not suppress that X (CodeRabbit #425).
    const { x: xParam } = effectiveFlowParams({ ...options, flowYParam: undefined });
    if (!options.flowSampleId || !xParam) {
      return axesOnly(xParam ?? "", "Count", options);
    }
    return safeBuild(
      options,
      () =>
        buildFlowHistogram({
          sampleId: options.flowSampleId!,
          param: xParam,
          bins: options.flowBins,
          populationId: options.flowPopulationId,
          overlayPopulationIds: options.flowPopulationIds,
          gatingPopulations: options.flowPopulations,
        }),
      xParam,
      "Count",
    );
  },
};

export const flowDotPlot = dotPlot;
export const flowDensityPlot = densityPlot;
export const flowContourPlot = contourPlot;
export const flowPseudocolorPlot = pseudocolorPlot;
export const flowHistogramPlot = flowHistogram;
