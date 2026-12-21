/** Seq 956: double-clicking a graph element opens its settings. This maps
 *  the Plotly SVG node under the pointer to the Format-panel section that
 *  owns it. Pure and structural so the node harness can pin every class
 *  name without a browser. Drawings keep their own double-click (text
 *  editing) and never classify here. */

export type GraphElementSection = "Axes" | "Text" | "Series";

interface ClosestLike {
  closest(selector: string): unknown;
}

const has = (target: ClosestLike, selector: string) => {
  try {
    return target.closest(selector) !== null;
  } catch {
    return false;
  }
};

export function graphElementSection(target: unknown): GraphElementSection | null {
  if (!target || typeof (target as ClosestLike).closest !== "function") return null;
  const el = target as ClosestLike;
  // A drawing object edits its own text on double-click (seq 954-era
  // behavior preserved); the Format panel must not steal the gesture.
  if (has(el, "[data-drawing-object]")) return null;
  // Axis titles, tick labels and axis lines/spines.
  if (
    has(
      el,
      ".xtitle, .ytitle, .xtick, .ytick, .xaxislayer-above, .yaxislayer-above, .xaxislayer-below, .yaxislayer-below",
    )
  )
    return "Axes";
  // Graph title and legend live in Text (title/legend controls).
  if (has(el, ".gtitle, .legend, .infolayer .annotation")) return "Text";
  // Traces: points, bars, lines, boxes, violins, heatmap cells, pie slices.
  if (
    has(
      el,
      ".scatterlayer, .barlayer, .boxlayer, .violinlayer, .heatmaplayer, .pielayer, .funnellayer, .waterfalllayer, .trace, .point, .points path, .lines path",
    )
  )
    return "Series";
  return null;
}
