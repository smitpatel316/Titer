// The Format panel's Match, as pure functions (Prism's Magic): a graph
// takes what the user switches on of another graph of the project, its
// example, in the panel's order; a property that would change nothing is
// grayed. Series take the example's styles in order: the first series the
// first's, and so on.
//
// Moved here from views/graphs/match-graph.tsx (seq 458) so the store and
// the unify plan (lib/graph-unify.ts) can use it without importing a view
// — the view imports the store, so the reverse would be a cycle.

import { paletteOf } from "./palettes";
import {
  DEFAULT_GRAPH_OPTIONS,
  type GraphOptions,
  type GraphType,
  type ProjectNode,
  type SeriesStyle,
} from "../store/types";
import { axisKind, GRAPHS, graphSeries } from "../views/graphs";
import type { OutlineNode } from "../store/use-project-store";

export interface Property {
  id: string;
  label: string;
  keys?: (keyof GraphOptions)[];
  series?: (keyof SeriesStyle)[];
  /** Off until the user switches it on once. */
  off?: boolean;
}

// prettier-ignore
export const PROPERTIES: Property[] = [
  { id: "significance", label: "Significance brackets", keys: ["sigDisplay", "sigEnds", "sigSize", "sigGap", "sigEndLength", "sigLabelPosition", "sigLabelColor"] },
  { id: "points", label: "Points", keys: ["pointSize", "pointShape", "pointFill", "pointOutline", "pointOutlineColor"] },
  { id: "shapes", label: "Fill and outline", keys: ["fill", "outline", "outlineColor", "barGap"] },
  { id: "lines", label: "Lines", keys: ["lineWidth", "lineDash"] },
  { id: "errors", label: "Error bars", keys: ["errorWidth", "errorCaps", "errorColor", "errorDirection", "errorStyle", "errorFill", "errorBandOpacity", "showLegend", "lineColor", "sigWidth", "sigColor", "guideColor", "guideWidth", "guideDash", "survivalBandFill", "survivalBandColor", "censorSize", "censorWidth", "censorSymbol", "survivalAtRiskSize", "whiskerWidth"] },
  { id: "colors", label: "Colors", keys: ["palette"], series: ["color"] },
  { id: "marks", label: "Series marks", series: ["shape", "dash", "pattern"] },
  { id: "styled", label: "Points styled one by one", keys: ["points"], off: true },
  { id: "text", label: "Text font, size and spacing", keys: ["fontFamily", "fontSize", "xTitleGap", "yTitleGap"] },
  { id: "titles", label: "Titles", keys: ["title", "xLabel", "yLabel"], off: true },
  { id: "ranges", label: "Axis ranges", keys: ["xMin", "xMax", "xStep", "yMin", "yMax", "yStep"], off: true },
  { id: "refLines", label: "Reference lines", keys: ["refLines"], off: true },
  { id: "axes", label: "Axis scales and thickness", keys: ["xScale", "yScale", "axisWidth"] },
  { id: "sheet", label: "Size and background", keys: ["width", "height", "background"] },
];

/** A graph as matching sees it: its type, its table, its options and its series. */
export interface Matched {
  type: GraphType;
  table: string;
  options: GraphOptions;
  series: string[];
}

/** `target`'s options with the properties `ids` of `example`. Left out: a palette that
 *  isn't a gradient for a heatmap, points styled one by one from another table, an axis's
 *  range or scale where the axes differ (an XY graph's X step is no step of columns). */
export function matched(target: Matched, example: Matched, ids: string[]): GraphOptions {
  const picked = PROPERTIES.filter((p) => ids.includes(p.id));
  const axisOf = (k: string) => /^([xy])(Min|Max|Step|Scale)$/.exec(k)?.[1] as "x" | "y" | undefined;
  const takes = (k: keyof GraphOptions) => {
    const axis = axisOf(k);
    if (axis) return axisKind(target.type, target.options, axis) === axisKind(example.type, example.options, axis);
    return k === "points"
      ? target.table === example.table
      : k !== "palette" ||
          GRAPHS[target.type].family !== "heatmap" ||
          paletteOf(example.options).kind !== "categorical";
  };
  const keys = picked.flatMap((p) => p.keys ?? []).filter(takes);
  const options: GraphOptions = { ...target.options };
  for (const k of keys)
    Object.assign(options, { [k]: k === "palette" ? paletteOf(example.options) : example.options[k] });
  const fields = picked.flatMap((p) => p.series ?? []);
  if (fields.length) {
    const series = { ...target.options.series };
    target.series.forEach((name, i) => {
      const theirs: SeriesStyle = example.options.series?.[example.series[i]] ?? {};
      const own = { ...series[name] };
      for (const f of fields) Object.assign(own, { [f]: theirs[f] });
      const style = Object.fromEntries(Object.entries(own).filter(([, v]) => v !== undefined));
      if (Object.keys(style).length) series[name] = style;
      else delete series[name];
    });
    options.series = Object.keys(series).length ? series : undefined;
  }
  return options;
}

export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A node as matching sees it: its type, its table, its options and its series. */
export const asMatched = (node: ProjectNode, nodes: Record<string, ProjectNode>): Matched => {
  const table = nodes[node.parentId!];
  const options = { ...DEFAULT_GRAPH_OPTIONS, ...node.graphOptions };
  return {
    type: node.graphType!,
    table: table.id,
    options,
    series: graphSeries(node.graphType!, table.data!, table.tableType!, options),
  };
};

/** Batch Magic (Prism's Magic over many graphs): `matched()` for each target,
 *  leaving out the ones it would not change — the same gray-out as Match's
 *  toggles, so an Apply never dirties a graph it leaves alone. */
export function batchMatched(
  targets: { id: string; matched: Matched }[],
  example: Matched,
  ids: string[],
): { id: string; options: GraphOptions }[] {
  return targets.flatMap(({ id, matched: target }) => {
    const options = matched(target, example, ids);
    return same(options, target.options) ? [] : [{ id, options }];
  });
}

/** The project's other graphs Titer can draw, under their table, in sidebar order: the
 *  examples a graph can take after (one from a newer Titer can't be read, so can't be one). */
export const examplesFor = (
  graphId: string,
  tables: (OutlineNode & { children: OutlineNode[] })[],
  nodes: Record<string, ProjectNode>,
) =>
  tables
    .map((t) => ({
      table: t.name,
      graphs: t.children.filter((c) => c.id !== graphId && Object.hasOwn(GRAPHS, nodes[c.id]?.graphType ?? "")),
    }))
    .filter((t) => t.graphs.length);
