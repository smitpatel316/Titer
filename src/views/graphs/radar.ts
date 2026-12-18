// "Radar" (spider): one closed polygon per series across the row categories
// (the axes), drawn on Plotly's polar subplot. On a Grouped table the groups
// are the polygons and each row is an axis — the same reading as Connected
// lines — valued at the group's per-row center (mean/median/geometric mean,
// or the stored Mean on a summary table). On a Parts-of-Whole table each data
// set is a polygon across the categories (its rows).
//
// A polygon needs a value on every axis, and a radius cannot be negative
// (Plotly plots a negative polar radius on the opposite axis — silently the
// wrong place), so a series with a missing or negative center is omitted
// whole and named on the figure, as a pie names its dropped slices. Fewer
// than three axes draw nothing, with the reason on the figure.
import type { GraphOptions, TableType } from "../../store/types";
import type { GraphModule, GraphFigure } from ".";
import { groupsOf, type Column } from "../../lib/dataset";
import type { SummaryFormat } from "../../lib/summary-format";
import { num } from "../../lib/format";
import {
  addNote,
  AUTO_TICKFORMAT,
  chromeLayout,
  legendOf,
  legendRightMargin,
  legendShown,
  perRowStats,
  perRowSummaryStats,
  rowCountOf,
  rowLabels,
  seriesCenter,
  seriesMarker,
  type Paint,
} from "./plot-helpers";

interface RadarSeries {
  /** The series' legend/paint key, and its index for painting (the original
   *  position, so omitting a series never recolors the survivors). */
  name: string;
  index: number;
  values: (number | null)[];
}

function radarSeries(
  columns: Column[],
  options: GraphOptions,
  rows: number,
  summary: SummaryFormat,
  tableType?: TableType,
): RadarSeries[] {
  if (tableType === "parts-of-whole") {
    // One polygon per data set; its value on an axis is that row's cell.
    return columns.map((c, i) => ({
      name: c.name,
      index: i,
      values: Array.from({ length: rows }, (_, r) => c.byRow[r] ?? null),
    }));
  }
  return groupsOf(columns).map((g, i) => ({
    name: g.name,
    index: i,
    values:
      summary === "replicates"
        ? perRowStats(g.columns, rows, seriesCenter(options.series, g.name, options.center), "none").center
        : perRowSummaryStats(g.columns, rows, summary, "none").center,
  }));
}

/** The shared chrome (title, margins) plus the polar axes: the categories
 *  at equal angles from straight up, the radius from zero to a little past
 *  the largest drawn value. The polar domain is inset so the axis labels at
 *  the top/bottom (outside the domain) stay inside the figure instead of
 *  clipping at its edge. The legend shows automatically when more than one
 *  polygon is drawn (the user's toggle still wins) — a radar's polygons are
 *  told apart by name, and the pie layout's auto-off would hide them. */
function radarLayout(
  options: GraphOptions,
  labels: string[],
  radialMax: number,
  seriesNames: string[],
): Record<string, unknown> {
  const shown = legendShown(options, seriesNames.length > 1);
  return {
    ...chromeLayout(options, shown ? legendRightMargin(options, seriesNames) : undefined),
    showlegend: shown,
    ...(shown ? { legend: legendOf(options) } : {}),
    polar: {
      domain: { x: [0.1, 0.9], y: [0.1, 0.9] },
      radialaxis: {
        visible: true,
        range: [0, radialMax],
        // Plain figures like every other automatic axis (seq 951): without
        // this the polar axis alone writes SI suffixes / separators.
        tickformat: AUTO_TICKFORMAT,
        exponentformat: "none",
        tickfont: { size: Math.max(8, options.fontSize - 2) },
      },
      angularaxis: {
        tickvals: labels.map((_, i) => (i * 360) / labels.length),
        ticktext: labels,
        rotation: 90,
        direction: "counterclockwise",
        tickfont: { size: options.fontSize },
      },
    },
  };
}

function buildRadar(
  columns: Column[],
  options: GraphOptions,
  paint: Paint,
  titles?: (string | null)[],
  summary: SummaryFormat = "replicates",
  tableType?: TableType,
): GraphFigure {
  const rows = rowCountOf(columns);
  const labels = rowLabels(rows, titles);
  if (rows < 3) {
    const fig: GraphFigure = { data: [], layout: radarLayout(options, labels, 1, []) };
    addNote(
      fig,
      `A radar chart needs at least three axes — this table has ${rows === 1 ? "one row" : `${rows} rows`} with data, so nothing is drawn. Add rows (categories) to the table first.`,
      options,
    );
    return fig;
  }
  const notes: string[] = [];
  const drawn: { series: RadarSeries; values: number[] }[] = [];
  for (const series of radarSeries(columns, options, rows, summary, tableType)) {
    const missing = labels.filter((_, r) => series.values[r] == null || !Number.isFinite(series.values[r]));
    const negative = labels
      .map((label, r) => ({ label, value: series.values[r] }))
      .filter((s): s is { label: string; value: number } => s.value != null && Number.isFinite(s.value) && s.value < 0);
    if (missing.length || negative.length) {
      const reasons: string[] = [];
      if (missing.length) reasons.push(`${missing.join(", ")} ${missing.length === 1 ? "has" : "have"} no value`);
      if (negative.length)
        reasons.push(
          `${negative.map((s) => `${s.label} (${num(s.value)})`).join(", ")} ${negative.length === 1 ? "is" : "are"} negative — a radar radius cannot be negative`,
        );
      notes.push(`“${series.name}” is not drawn: ${reasons.join("; ")}.`);
      continue;
    }
    drawn.push({ series, values: series.values as number[] });
  }
  const max = drawn.reduce((m, d) => Math.max(m, ...d.values), 0);
  const layout = radarLayout(
    options,
    labels,
    // Capped finite: padding a value near the double limit must not put
    // an Infinity range on the polar axis (sweep 140).
    max > 0 ? Math.min(max * 1.05, Number.MAX_VALUE) : 1,
    drawn.map((d) => d.series.name),
  );
  if (!drawn.length) {
    const fig: GraphFigure = { data: [], layout };
    addNote(fig, notes.length ? notes.join(" ") : "No series to draw — every value is missing.", options);
    return fig;
  }
  const angles = labels.map((_, i) => (i * 360) / rows);
  const fig: GraphFigure = {
    data: drawn.map(({ series, values }) => ({
      type: "scatterpolar",
      name: series.name,
      mode: "lines+markers",
      theta: [...angles, angles[0]!],
      r: [...values, values[0]!],
      text: [...labels, labels[0]!],
      hoverinfo: "text+r",
      line: paint.line(series.name, series.index),
      marker: seriesMarker(paint, series.name, series.index),
      fill: "toself",
      fillcolor: paint.fill(series.name, series.index),
    })),
    layout,
  };
  if (notes.length) addNote(fig, notes.join(" "), options);
  return fig;
}

export const radar: GraphModule = {
  label: "Radar",
  family: "radar",
  axes: () => ({}),
  // Translucent fills so overlapping polygons read.
  defaults: { fill: 0.25 },
  points: () => true,
  lines: () => true,
  summarizes: () => true,
  build: buildRadar,
};
