// "Raincloud plot": the composed distribution figure — a half-violin (one
// side of the Gaussian KDE of lib/kde.ts, Silverman's rule × the graph's
// `densityBandwidth`) on one side of each category, its box (quartiles and
// whiskers per `options.whisker`, the box-and-whisker trace) on the other,
// and every individual value jittered over the box. A Column table's
// columns are the categories; a Grouped table's groups are (replicates
// pooled, as on the density plot). Every value is drawn: the points go
// through the dense layer (WebGL on screen past the cap, whole again in
// exports), the KDE contributes every value, and nothing is thinned. A
// series with fewer than 2 values gets no violin or box — its point (if
// any) still draws and the figure says so.
import type { GraphOptions, TableType } from "../../store/types";
import type { GraphFigure, GraphModule } from ".";
import { groupsOf, type Column } from "../../lib/dataset";
import type { SummaryFormat } from "../../lib/summary-format";
import { gaussianKde, silvermanBandwidth } from "../../lib/kde";
import { maxOf } from "../../lib/summary";
import { pointKeyOf } from "../../lib/columns";
import {
  addNote,
  baseLayout,
  boxTrace,
  CATEGORY_AXES,
  scatterOffsets,
  seriesPoints,
  type Paint,
} from "./plot-helpers";
import { densify } from "./dense-points";

interface RainPoint {
  v: number;
  row: number;
  col: string;
}

interface RainSeries {
  name: string;
  pts: RainPoint[];
}

/** The categories a raincloud draws: a grouped table's groups (replicates
 *  pooled), else one per column — with each value's row, so its point keeps
 *  its own style. */
function rainSeries(columns: Column[], tableType?: TableType): RainSeries[] {
  const of = (name: string, cols: Column[]): RainSeries => ({
    name,
    pts: cols.flatMap((c) => c.values.map((v, i) => ({ v, row: c.rows[i], col: c.name }))),
  });
  if (tableType === "grouped") return groupsOf(columns).map((g) => of(g.name, g.columns));
  return columns.map((c) => of(c.name, [c]));
}

/** How far the half-violin reaches from its category line, and where the
 *  box (and its jittered points) sits on the other side. */
const VIOLIN_REACH = 0.42;
const BOX_AT = -0.28;

function build(
  columns: Column[],
  options: GraphOptions,
  paint: Paint,
  _titles?: (string | null)[],
  summary?: SummaryFormat,
  tableType?: TableType,
): GraphFigure {
  const series = rainSeries(columns, tableType);
  const layout = baseLayout(
    options,
    series.map((s) => s.name),
  );
  if (summary && summary !== "replicates") {
    const fig: GraphFigure = { data: [], layout };
    addNote(fig, "A raincloud needs the raw values — this table holds summaries (means and errors).", options);
    return fig;
  }
  const m = options.densityBandwidth;
  const factor = m != null && Number.isFinite(m) && m > 0 ? m : 1;
  const data: unknown[] = [];
  const skipped: string[] = [];

  series.forEach((s, i) => {
    const values = s.pts.map((p) => p.v);
    const named = options.showLegend ? { name: s.name } : {};
    if (values.length >= 2) {
      const h = silvermanBandwidth(values) * factor;
      if (Number.isFinite(h) && h > 0) {
        const { x: grid, y: density } = gaussianKde(values, h, 128);
        const peak = maxOf(density);
        if (peak > 0) {
          // One side only: the curve out from the category line and back
          // along it, a closed polygon (the ridgeline's shape, turned).
          data.push({
            type: "scatter",
            mode: "lines",
            ...named,
            x: [...density.map((d) => i + (d / peak) * VIOLIN_REACH), ...grid.map(() => i)],
            y: [...grid, ...[...grid].reverse()],
            fill: "toself",
            fillcolor: paint.fill(s.name, i),
            line: paint.edge(s.name, i),
            hoverinfo: "skip",
            ...(!options.showLegend ? { showlegend: false } : {}),
          });
        }
      }
      data.push({
        type: "box",
        ...named,
        ...boxTrace([i + BOX_AT], [values], options.whisker),
        y: undefined,
        fillcolor: paint.fill(s.name, i),
        line: paint.edge(s.name, i),
        boxpoints: false,
        whiskerwidth: options.whiskerWidth ?? 0.5,
        width: 0.35,
        hoverinfo: "y",
        ...(!options.showLegend ? { showlegend: false } : {}),
      });
    }
    if (values.length < 2)
      skipped.push(`“${s.name}” has fewer than 2 values, so it has no half-violin or box.`);
    if (values.length) {
      const offs = scatterOffsets(values, options.scatterStyle, i);
      data.push({
        type: "scatter",
        mode: "markers",
        x: values.map((_, k) => i + BOX_AT + offs[k]),
        y: values,
        ...seriesPoints(
          paint,
          s.name,
          i,
          s.pts.map((p) => pointKeyOf(p.col, p.row)),
        ),
        hoverinfo: "y",
        showlegend: false,
      });
    }
  });

  const fig = densify({ data, layout }, options);
  if (skipped.length) addNote(fig, skipped.join(" "), options);
  return fig;
}

export const raincloudPlot: GraphModule = {
  label: "Raincloud plot",
  family: "column",
  axes: CATEGORY_AXES,
  defaults: { fill: 0.5, pointSize: 5, outline: 2, densityBandwidth: 1 },
  points: () => true,
  patterns: () => true,
  build,
};
