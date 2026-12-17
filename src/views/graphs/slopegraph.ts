// "Slopegraph": one labelled line per item between its two condition
// values — the first two data sets of a Column table are the conditions
// (left, right), the rows are the items. Each item's name stands at both
// ends of its line, so the figure reads as a ranking at each condition.
// Every item is drawn (past 1,000 paired lines they merge into one
// null-separated trace, the before-and-after plot's dense rule — the same
// lines and points, one trace); an item holding only one condition draws
// its lone point and label. Endpoint labels are the one deliberate limit:
// past 500 items — or whenever a side's endpoints pack tighter than a
// label height (plane6 visual proof: 100 items clustered into a few
// values) — they would print over each other, so they are de-overlapped
// where they fit and left off where they do not, and the figure says so
// — the lines still all draw. Further data sets
// beyond the two conditions are named on the figure, never silently
// dropped.
import type { GraphOptions } from "../../store/types";
import type { GraphModule, GraphFigure } from ".";
import type { Column } from "../../lib/dataset";
import type { SummaryFormat } from "../../lib/summary-format";
import { withOpacity } from "../../lib/palettes";
import { pointKeyOf } from "../../lib/columns";
import {
  addNote,
  baseLayout,
  CATEGORY_AXES,
  graphFamilyOf,
  INK,
  legendRightMargin,
  legendShown,
  marginsFor,
  rowCountOf,
  seriesMarker,
  type Paint,
} from "./plot-helpers";
import { densify } from "./dense-points";

/** The trace-per-item limit the before-and-after plot uses, for the same
 *  reason: past it, one merged null-separated trace carries every line. */
const ITEM_TRACE_LIMIT = 1000;
/** Past this many items, endpoint labels would overlap into noise. */
const LABEL_LIMIT = 500;
/** Page room held for the endpoint labels on each side. */
const LABEL_ROOM = 110;

interface Pt {
  v: number;
  col: Column;
  ci: number;
}

interface ItemLine {
  name: string;
  row: number;
  /** Its present conditions, left then right. */
  pts: Pt[];
}

function markerArrays(pts: Pt[], paint: Paint, row: number) {
  const styles = pts.map((p) => paint.point(pointKeyOf(p.col.name, row), p.col.name, p.ci));
  return {
    customdata: pts.map((p) => pointKeyOf(p.col.name, row)),
    marker: {
      color: styles.map((s) => withOpacity(s.color, s.fill)),
      size: styles.map((s) => s.size),
      symbol: styles.map((s) => s.shape),
      line: { color: styles.map((s) => s.outlineColor), width: styles.map((s) => s.outline) },
    },
  };
}

function build(
  columns: Column[],
  options: GraphOptions,
  paint: Paint,
  titles?: (string | null)[],
  summary?: SummaryFormat,
): GraphFigure {
  // A summary table's sub-columns are Mean/SD/N, not two conditions:
  // creation is restricted to raw tables, but a table switched to a
  // summary format after the graph was made (or a file) would draw
  // Mean-vs-SD slopes — note and refuse, as density/raincloud do
  // (sweep 129 L3).
  if (summary && summary !== "replicates") {
    const fig: GraphFigure = { data: [], layout: baseLayout(options, columns.map((c) => c.name)) };
    addNote(fig, "A slopegraph needs the raw values — this table holds summaries (means and errors).", options);
    return fig;
  }
  const [left, right, ...extra] = columns;
  if (!left || !right) {
    const fig: GraphFigure = { data: [], layout: baseLayout(options, columns.map((c) => c.name)) };
    addNote(fig, "A slopegraph needs two conditions — this table holds fewer than two data sets.", options);
    return fig;
  }
  const names = [left.name, right.name];
  const rows = rowCountOf(columns);
  const items: ItemLine[] = [];
  for (let r = 0; r < rows; r++) {
    const pts: Pt[] = [];
    const lv = left.byRow[r];
    if (lv != null) pts.push({ v: lv, col: left, ci: 0 });
    const rv = right.byRow[r];
    if (rv != null) pts.push({ v: rv, col: right, ci: 1 });
    if (pts.length) items.push({ name: titles?.[r]?.trim() || `Item ${r + 1}`, row: r, pts });
  }

  const data: unknown[] = [];
  const paired = items.filter((it) => it.pts.length === 2);
  const singles = items.filter((it) => it.pts.length === 1);
  const line = { color: INK, width: options.lineWidth, dash: options.lineDash };
  if (paired.length <= ITEM_TRACE_LIMIT) {
    for (const it of paired)
      data.push({
        type: "scatter",
        mode: "lines+markers",
        name: it.name,
        x: it.pts.map((p) => p.ci),
        y: it.pts.map((p) => p.v),
        line,
        ...markerArrays(it.pts, paint, it.row),
        hoverinfo: "x+y",
        showlegend: false,
      });
  } else {
    // One merged trace: nulls lift the pen between items, and every
    // per-point array carries the separator slot so styles stay aligned.
    const xs: (number | null)[] = [];
    const ys: (number | null)[] = [];
    const keys: (string | null)[] = [];
    const colors: (string | null)[] = [];
    const sizes: (number | null)[] = [];
    const symbols: (string | null)[] = [];
    const lineColors: (string | null)[] = [];
    const lineWidths: (number | null)[] = [];
    for (const it of paired) {
      const m = markerArrays(it.pts, paint, it.row);
      xs.push(...it.pts.map((p) => p.ci), null);
      ys.push(...it.pts.map((p) => p.v), null);
      keys.push(...(m.customdata as string[]), null);
      colors.push(...(m.marker.color as string[]), null);
      sizes.push(...(m.marker.size as number[]), null);
      symbols.push(...(m.marker.symbol as string[]), null);
      lineColors.push(...(m.marker.line.color as string[]), null);
      lineWidths.push(...(m.marker.line.width as number[]), null);
    }
    data.push({
      type: "scatter",
      mode: "lines+markers",
      name: "",
      x: xs,
      y: ys,
      connectgaps: false,
      line,
      marker: { color: colors, size: sizes, symbol: symbols, line: { color: lineColors, width: lineWidths } },
      customdata: keys,
      hoverinfo: "x+y",
      showlegend: false,
    });
  }
  if (singles.length) {
    // Singles sit in distinct rows, so each point's style is its own row's.
    const pts = singles.flatMap((it) => it.pts.map((p) => ({ p, row: it.row })));
    const styles = pts.map(({ p, row }) => paint.point(pointKeyOf(p.col.name, row), p.col.name, p.ci));
    data.push({
      type: "scatter",
      mode: "markers",
      x: pts.map(({ p }) => p.ci),
      y: pts.map(({ p }) => p.v),
      customdata: pts.map(({ p, row }) => pointKeyOf(p.col.name, row)),
      marker: {
        color: styles.map((s) => withOpacity(s.color, s.fill)),
        size: styles.map((s) => s.size),
        symbol: styles.map((s) => s.shape),
        line: { color: styles.map((s) => s.outlineColor), width: styles.map((s) => s.outline) },
      },
      hoverinfo: "x+y",
      showlegend: false,
    });
  }
  names.forEach((name, i) =>
    data.push({
      type: "scatter",
      mode: "markers",
      name,
      x: [],
      y: [],
      marker: seriesMarker(paint, name, i),
      hoverinfo: "skip",
    }),
  );

  const shown = legendShown(options, true);
  const base = marginsFor(options);
  // Endpoint labels (plane6 visual proof): a count limit alone does not
  // keep them readable — 100 items clustered into a few values print
  // straight over each other, and even two tied endpoints collide.
  // Labels are de-overlapped per side instead: sorted by value, each is
  // nudged just enough (in data units, from the font size over the
  // plot height) to clear its neighbour. When the side cannot fit at
  // that spacing inside the axis range, the labels are omitted whole
  // and the figure says so — the >500 rule above, by density rather
  // than count. A log value axis keeps the plain at-value labels (the
  // spacing maths is linear).
  const labelYs = new Map<string, number>();
  let labelled = items.length <= LABEL_LIMIT;
  if (labelled && options.yScale === "linear" && items.length) {
    const values = items.flatMap((it) => it.pts.map((p) => p.v));
    const dataLo = Math.min(...values);
    const dataHi = Math.max(...values);
    const span = dataHi - dataLo || 1;
    // Inverted typed limits (yMin above yMax, a reversed axis) swap
    // for the spacing maths (sweep 131): a negative range made
    // minGap negative, so the de-overlap collapsed every label onto
    // its neighbour instead of spacing them.
    const rangeLo = Math.min(options.yMin ?? dataLo - span * 0.1, options.yMax ?? dataHi + span * 0.1);
    const rangeHi = Math.max(options.yMin ?? dataLo - span * 0.1, options.yMax ?? dataHi + span * 0.1);
    const range = rangeHi - rangeLo;
    // Equal typed limits (yMin === yMax, sweep 132 L9) leave range 0
    // and minGap 0, so tied labels stayed stacked with no omission
    // note. Floor the spacing maths at the data span (Plotly expands
    // the degenerate axis for display) and skip the clamp into the
    // zero-height range below, which would collapse them again.
    const effRange = range > 0 ? range : span;
    const plotH = Math.max(60, options.height - 110);
    const minGap = (effRange * options.fontSize * 1.3) / plotH;
    // Opposite-extreme values (-1e308 beside 1e308) overflow the span
    // and range to Infinity (sweep 133): minGap Infinity never trips
    // the fit check below (Inf > Inf is false) and spaced a label to
    // y=Infinity. Omit the labels whole, with the note, instead.
    if (!Number.isFinite(effRange) || !Number.isFinite(minGap)) labelled = false;
    for (const ci of labelled ? [0, 1] : []) {
      const side = items
        .flatMap((it) => it.pts.filter((p) => p.ci === ci).map((p) => ({ v: p.v, row: it.row })))
        .sort((a, b) => a.v - b.v);
      if (side.length < 2) {
        for (const s of side) labelYs.set(`${s.row}:${ci}`, s.v);
        continue;
      }
      if ((side.length - 1) * minGap > effRange) {
        labelled = false;
        break;
      }
      const ys = side.map((s) => s.v);
      for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i], ys[i - 1] + minGap);
      if (range > 0 && ys[ys.length - 1] > rangeHi) {
        ys[ys.length - 1] = Math.min(ys[ys.length - 1], rangeHi);
        for (let i = ys.length - 2; i >= 0; i--) ys[i] = Math.min(ys[i], ys[i + 1] - minGap);
        if (ys[0] < rangeLo) {
          labelled = false;
          break;
        }
      }
      side.forEach((s, i) => labelYs.set(`${s.row}:${ci}`, ys[i]));
    }
    if (!labelled) labelYs.clear();
  }
  const annotations = labelled
    ? items.flatMap((it) =>
        it.pts.map((p) => ({
          x: p.ci,
          y: labelYs.get(`${it.row}:${p.ci}`) ?? p.v,
          xref: "x",
          yref: "y",
          text: it.name,
          xanchor: p.ci === 0 ? "right" : "left",
          yanchor: "middle",
          xshift: p.ci === 0 ? -8 : 8,
          showarrow: false,
          font: { family: graphFamilyOf(options), color: INK, size: options.fontSize },
        })),
      )
    : [];
  const fig = densify(
    {
      data,
      layout: {
        ...baseLayout(options, names),
        showlegend: shown,
        legend: { x: 1.02, y: 1, xanchor: "left", ...options.legend },
        margin: {
          ...base,
          l: Math.max(base.l, LABEL_ROOM),
          r: shown ? legendRightMargin(options, names) : Math.max(base.r, LABEL_ROOM),
        },
        ...(annotations.length ? { annotations } : {}),
      },
    },
    options,
  );
  const notes: string[] = [];
  if (extra.length)
    notes.push(
      `Slopegraph plots “${left.name}” and “${right.name}” only — the first two data sets; ${extra
        .map((c) => `“${c.name}”`)
        .join(", ")} not drawn.`,
    );
  if (!labelled)
    notes.push(`Endpoint labels are omitted for ${items.length} items — too many to read without overlap.`);
  if (notes.length) addNote(fig, notes.join(" "), options);
  return fig;
}

export const slopegraph: GraphModule = {
  label: "Slopegraph",
  family: "column",
  axes: CATEGORY_AXES,
  points: () => true,
  lines: () => true,
  build,
};
