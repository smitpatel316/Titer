// One panel of the figure editor: the graph's chart drawn with Plotly at the
// panel's size (see panel-figure.ts for what it draws), or the placeholder
// when the graph is gone or has nothing to draw.
//
// The panel starts from the synchronous base figure (`buildPanelFigure`) so
// it paints at once, then upgrades to the full figure (`buildGraphFigure`,
// seq 173) when the graph's overlay analyses resolve — so the preview shows
// the same brackets and curves the export draws, instead of the bare base
// chart. A re-run that lands late (after the graph changed again) is
// dropped, and a failed overlay run leaves the base figure up.
import * as React from "react";
import type { ProjectNode } from "../../store/types";
import { GRAPHS } from "../graphs";
import { loadPlotly } from "../graphs/plotly";
import { revealDrawingsAfterReact } from "../graphs/drawings/drawings";
import { buildPanelFigure } from "./panel-figure";
import { buildGraphFigure } from "../graphs/graph-figure";
import type { GraphFigure } from "../graphs";
import type { DefaultFont } from "../../lib/preferences";

export function PanelPlot({
  graph,
  nodes,
  width,
  height,
  hideLegend,
  defaultFont,
  pValueTick,
  onPlot,
}: {
  graph: ProjectNode;
  nodes: Record<string, ProjectNode>;
  width: number;
  height: number;
  /** True while the figure shows one shared legend: the panel draws none. */
  hideLegend?: boolean;
  /** The Default font preference (bug 140) and the P-value format tick:
   *  the panel's figure is built in them, so a changed preference rebuilds
   *  the panel. Values only — the figure builders re-read the preferences. */
  defaultFont?: DefaultFont;
  pValueTick?: number;
  /** The drawn element (for per-panel export, which reuses `saveGraphImage`). */
  onPlot: (el: HTMLElement | null) => void;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const plottedRef = React.useRef<HTMLDivElement | null>(null);
  const [fig, setFig] = React.useState<GraphFigure | null>(() =>
    buildPanelFigure(graph, nodes, { hideLegend }),
  );

  React.useEffect(() => {
    let current = true;
    // The base figure paints at once (below); the full figure replaces it
    // when the overlays resolve. A base figure that is already the full
    // figure (no overlays to resolve) stays as it is.
    setFig(buildPanelFigure(graph, nodes, { hideLegend }));
    void buildGraphFigure(graph, nodes, { hideLegend }).then(({ figure }) => {
      if (current && figure) setFig(figure);
    });
    return () => {
      current = false;
    };
  }, [graph, nodes, hideLegend, defaultFont, pValueTick]);

  const onPlotRef = React.useRef(onPlot);
  onPlotRef.current = onPlot;

  React.useEffect(() => {
    const el = ref.current;
    if (!el || !fig) return;
    let current = true;
    void loadPlotly().then(async (Plotly) => {
      if (!current) return;
      await Plotly.react(
        el,
        fig.data,
        { ...fig.layout, width, height },
        { displayModeBar: false, scrollZoom: false, doubleClick: false },
      );
      if (!current) return;
      await revealDrawingsAfterReact(el, Plotly);
      if (!current) return;
      plottedRef.current = el;
      onPlotRef.current(el);
    });
    return () => {
      current = false;
    };
  }, [fig, width, height]);

  React.useEffect(
    () => () => {
      const el = plottedRef.current;
      plottedRef.current = null;
      if (el) void loadPlotly().then((Plotly) => Plotly.purge(el));
    },
    [],
  );

  if (!fig)
    return (
      <div
        role="status"
        className="flex h-full w-full items-center justify-center bg-white px-2 text-center text-small text-secondary"
      >
        Graph “{graph.name}” has nothing to draw yet.
      </div>
    );
  // A focusable, named image (L5 a11y, as the graph view's canvas): each
  // figure panel is one Tab stop a screen reader can identify by its
  // graph's name and type; open the graph itself for its data summary.
  const panelLabel = graph.graphType
    ? `${graph.name}, ${GRAPHS[graph.graphType].label} graph panel`
    : `${graph.name} graph panel`;
  /* eslint-disable jsx-a11y/no-noninteractive-tabindex -- a chart panel's summary image is deliberately focusable, as the graph view's canvas */
  return (
    <div
      ref={ref}
      role="img"
      tabIndex={0}
      aria-label={panelLabel}
      className="focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
      style={{ width, height }}
    />
  );
  /* eslint-enable jsx-a11y/no-noninteractive-tabindex */
}
