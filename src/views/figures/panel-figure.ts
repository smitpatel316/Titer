// A figure panel's Plotly figure, built the way the graph's own view builds
// it — from the same `GRAPHS` module, the same columns and the same paint —
// but without the overlays that need a live analysis run (significance
// brackets, regression and dose-response curves, the forest/scree/PCA/K-means
// overlays in graph-view.tsx). Those overlays need an analysis result, so
// they live in the shared async builder `buildGraphFigure`
// (`src/views/graphs/graph-figure.ts`), which the headless exports use; this
// synchronous builder draws the graph's base chart (its data, colours,
// styles and titles) exactly as the graph view does, and a graph whose chart
// *is* its overlay (a forest plot with no Cox analysis, a scree plot with no
// PCA) draws only its axes here, exactly as it does in its own view without
// the analysis. The live figure preview (`panel-plot.tsx`) starts from this
// builder and upgrades to the full figure when the overlays resolve.

import { DEFAULT_GRAPH_OPTIONS, type ProjectNode, type TableData } from "../../store/types";
import { infoSheetsOf, resolveGraphOptions } from "../../lib/info-sheets";
import { mergedGraphData } from "../../lib/multi-table";
import { GRAPHS, graphSeriesDataset, plotColumns, type GraphFigure } from "../graphs";
import { isFlowGraphType, withFlowPopulations } from "../graphs/flow-plots";
import { applyNumberFormats, paintOf } from "../graphs/plot-helpers";
import { applyAxisBreaks } from "../graphs/axis-breaks";
import { withInset } from "../graphs/graph-inset";
import { formatFigureLabels } from "../../lib/label-format";

/** A frozen figure's nodes for drawing: each panel graph's parent table
 *  is replaced by its snapshot, and the graph itself is re-pointed at
 *  that snapshot — `mergedGraphData` / `buildGraphFigure` prefer
 *  `graph.frozen && graph.frozenData` over the parent table, so handing
 *  them the live graph would let a later re-freeze of the graph override
 *  the figure's snapshot (Issue #73). A multi-table graph's extra tables
 *  ride the same way: the figure's extra snapshots replace the graph's
 *  own, so a graph re-frozen after the figure can't move its panel's
 *  secondary series either. Unfrozen figures pass `nodes` through
 *  unchanged. */
export function frozenFigureNodes(
  figure: ProjectNode,
  nodes: Record<string, ProjectNode>,
): Record<string, ProjectNode> {
  if (!figure.frozen || !figure.frozenDataByGraph) return nodes;
  const next = { ...nodes };
  for (const [graphId, data] of Object.entries(figure.frozenDataByGraph)) {
    const graph = nodes[graphId];
    const parent = graph?.parentId ? nodes[graph.parentId] : undefined;
    if (parent) next[parent.id] = { ...parent, data };
    if (graph) {
      const override: ProjectNode = { ...graph, frozen: true, frozenData: data };
      // A figure frozen before the extra snapshots existed carries no
      // map, and the graph's own snapshots stand.
      if (figure.frozenDataByTable) {
        const extras: Record<string, TableData> = {};
        for (const id of graph.sourceTableIds ?? []) {
          const snapshot = figure.frozenDataByTable[id];
          if (snapshot) extras[id] = snapshot;
        }
        if (Object.keys(extras).length) override.frozenDataByTable = extras;
        else delete override.frozenDataByTable;
      }
      next[graph.id] = override;
    }
  }
  return next;
}

/** The panel's figure, or null when its graph has nothing to draw (no table,
 *  no numeric columns, or an unknown graph type). With `hideLegend`, the
 *  panel draws no legend of its own — a figure with a shared legend promises
 *  "per-panel legends are hidden", so a panel that draws a legend (an XY
 *  scatter with >1 Y series, a grouped scatter…) must not draw it here.
 *  The graph's own view is untouched: only figure panels hide it. */
export function buildPanelFigure(
  graph: ProjectNode,
  nodes: Record<string, ProjectNode>,
  opts: { hideLegend?: boolean } = {},
): GraphFigure | null {
  if (graph.type !== "graph" || !graph.graphType || !Object.hasOwn(GRAPHS, graph.graphType)) return null;
  // FlowJo (seq 450): a flow graph panels its sample, not a table — build
  // directly through the flow module, as `buildBaseFigure` does.
  if (isFlowGraphType(graph.graphType)) {
    const sample = graph.parentId ? nodes[graph.parentId] : undefined;
    if (sample?.type !== "sample") return null;
    const sheets = infoSheetsOf(nodes, Object.keys(nodes));
    const options = resolveGraphOptions(
      withFlowPopulations({ ...DEFAULT_GRAPH_OPTIONS, ...graph.graphOptions }, nodes),
      sheets,
    );
    const fig = GRAPHS[graph.graphType].build([], options, paintOf(options, 1));
    applyNumberFormats(fig, options, GRAPHS[graph.graphType].horizontal);
    applyAxisBreaks(fig, options, GRAPHS[graph.graphType].horizontal);
    const formatted = formatFigureLabels(fig);
    return opts.hideLegend ? { ...formatted, layout: { ...formatted.layout, showlegend: false } } : formatted;
  }
  const parent = graph.parentId ? nodes[graph.parentId] : undefined;
  if (!parent?.data || !parent.tableType) return null;
  // A multi-table graph (#48) draws its merged dataset — the same one its
  // own view draws — so a figure panel and an export show every table.
  // A frozen graph (seq 237) draws its snapshot: `mergedGraphData` reads
  // the graph's `frozenData` for its primary table, so a figure panel
  // shows the same frozen data as the graph's own view. (A frozen figure
  // hands its snapshots in through `nodes` instead — see figure-view.tsx.)
  // A merge problem draws nothing here; the graph's own view says why.
  const merged = mergedGraphData(graph, nodes);
  if (!merged || merged.problem) return null;
  const dataset = merged.dataset;
  // The graph's own view resolves the same hooks (see graph-view.tsx), so a
  // panel's titles and axis limits match the graph exactly.
  const sheets = infoSheetsOf(nodes, Object.keys(nodes));
  const options = resolveGraphOptions({ ...DEFAULT_GRAPH_OPTIONS, ...graph.graphOptions }, sheets);
  const columns = plotColumns(dataset, graph.graphType, options, parent.tableType);
  if (!columns.some((c) => c.values.length > 0)) return null;
  // The series order goes to `paintOf` as the graph view passes it
  // (graph-view.tsx), so a subset series keeps its table-place color here
  // instead of taking the first drawn series' color.
  const seriesOrder = graphSeriesDataset(graph.graphType, dataset, parent.tableType, options);
  const paint = paintOf(options, seriesOrder.length, seriesOrder);
  const fig = GRAPHS[graph.graphType].build(columns, options, paint, dataset.titles);
  applyNumberFormats(fig, options, GRAPHS[graph.graphType].horizontal);
  // The inset panel (parity/graph-inset-zoom), before the breaks' remap.
  withInset(fig, options);
  applyAxisBreaks(fig, options, GRAPHS[graph.graphType].horizontal);
  // Labels render with super/subscripts (seq 548).
  const formatted = formatFigureLabels(fig);
  return opts.hideLegend ? { ...formatted, layout: { ...formatted.layout, showlegend: false } } : formatted;
}
