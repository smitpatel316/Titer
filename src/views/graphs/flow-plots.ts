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
import { XY_AXES, xAxisRange, yAxisRange } from "./plot-helpers";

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
const withAxes = (fig: GraphFigure, options: GraphOptions): GraphFigure => ({
  ...fig,
  layout: {
    ...fig.layout,
    xaxis: {
      ...((fig.layout.xaxis as Record<string, unknown> | undefined) ?? {}),
      ...xAxisRange(options, undefined, options.gridX),
    },
    yaxis: {
      ...((fig.layout.yaxis as Record<string, unknown> | undefined) ?? {}),
      ...yAxisRange(options, undefined, options.gridY),
    },
  },
});

const axesOnly = (xName: string, yName: string, options: GraphOptions): GraphFigure =>
  withAxes(
    {
      data: [],
      layout: { xaxis: { title: { text: xName || "X" } }, yaxis: { title: { text: yName || "Y" } } },
    },
    options,
  );

/** Every population's gate geometry, drawn on the plot so a gate the
 *  user drew (or edited in the tree) is visible where it was drawn. */
const gateOverlayOf = (options: GraphOptions) =>
  (options.flowPopulations ?? []).flatMap((p) => (p.predicate ? [p.predicate] : []));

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
    if (!options.flowSampleId || !options.flowXParam || !options.flowYParam) {
      return axesOnly(options.flowXParam ?? "", options.flowYParam ?? "", options);
    }
    return safeBuild(
      options,
      () =>
        buildFlowDotPlot({
          sampleId: options.flowSampleId!,
          xParam: options.flowXParam!,
          yParam: options.flowYParam!,
          bins: options.flowBins,
          downsampleCap: options.flowDownsampleCap,
          populationId: options.flowPopulationId,
          gatingPopulations: options.flowPopulations,
          gateOverlay: gateOverlayOf(options),
        }),
      options.flowXParam,
      options.flowYParam,
    );
  },
};

const densityPlot: GraphModule = {
  label: "Flow density plot",
  family: "heatmap",
  axes: XY_AXES,
  palette: "viridis",
  build: (_columns: Column[], options: GraphOptions) => {
    if (!options.flowSampleId || !options.flowXParam || !options.flowYParam) {
      return axesOnly(options.flowXParam ?? "", options.flowYParam ?? "", options);
    }
    return safeBuild(
      options,
      () =>
        buildFlowDensityPlot({
          sampleId: options.flowSampleId!,
          xParam: options.flowXParam!,
          yParam: options.flowYParam!,
          bins: options.flowBins,
          populationId: options.flowPopulationId,
          gatingPopulations: options.flowPopulations,
          gateOverlay: gateOverlayOf(options),
        }),
      options.flowXParam,
      options.flowYParam,
    );
  },
};

const contourPlot: GraphModule = {
  label: "Flow contour plot",
  family: "heatmap",
  axes: XY_AXES,
  palette: "viridis",
  build: (_columns: Column[], options: GraphOptions) => {
    if (!options.flowSampleId || !options.flowXParam || !options.flowYParam) {
      return axesOnly(options.flowXParam ?? "", options.flowYParam ?? "", options);
    }
    return safeBuild(
      options,
      () =>
        buildFlowContourPlot({
          sampleId: options.flowSampleId!,
          xParam: options.flowXParam!,
          yParam: options.flowYParam!,
          bins: options.flowBins,
          populationId: options.flowPopulationId,
          gatingPopulations: options.flowPopulations,
          gateOverlay: gateOverlayOf(options),
        }),
      options.flowXParam,
      options.flowYParam,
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
    if (!options.flowSampleId || !options.flowXParam || !options.flowYParam) {
      return axesOnly(options.flowXParam ?? "", options.flowYParam ?? "", options);
    }
    return safeBuild(
      options,
      () =>
        buildFlowPseudocolorPlot({
          sampleId: options.flowSampleId!,
          xParam: options.flowXParam!,
          yParam: options.flowYParam!,
          bins: options.flowBins,
          downsampleCap: options.flowDownsampleCap,
          populationId: options.flowPopulationId,
          gatingPopulations: options.flowPopulations,
          gateOverlay: gateOverlayOf(options),
        }),
      options.flowXParam,
      options.flowYParam,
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
    if (!options.flowSampleId || !options.flowXParam) {
      return axesOnly(options.flowXParam ?? "", "Count", options);
    }
    return safeBuild(
      options,
      () =>
        buildFlowHistogram({
          sampleId: options.flowSampleId!,
          param: options.flowXParam!,
          bins: options.flowBins,
          populationId: options.flowPopulationId,
          overlayPopulationIds: options.flowPopulationIds,
          gatingPopulations: options.flowPopulations,
        }),
      options.flowXParam,
      "Count",
    );
  },
};

export const flowDotPlot = dotPlot;
export const flowDensityPlot = densityPlot;
export const flowContourPlot = contourPlot;
export const flowPseudocolorPlot = pseudocolorPlot;
export const flowHistogramPlot = flowHistogram;
