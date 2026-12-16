// "Waterfall": a sequence of changes drawn as floating bars — each bar
// starts at the running total before its step and spans its own value, so
// the eye follows the cumulative in the bar tops, joined by dashed
// connectors. Steps are one data set's values in order: an XY table's
// first shown Y data set holding a step — a value on a row where X
// stands (its replicates at each X as their center, as on XY
// column/bar; the X values label the steps), or a
// Column table's first shown column holding numbers (its row titles
// label the steps). Other shown data sets are not drawn, and steps with
// no value are skipped — the figure says both, so the cumulative never
// reads as more complete than it is (sweep 128 #2/#12).
import type { GraphOptions, TableType } from "../../store/types";
import type { GraphFigure, GraphModule } from ".";
import { splitXY, type Column, type DataSet } from "../../lib/dataset";
import type { SummaryFormat } from "../../lib/summary-format";
import { num } from "../../lib/format";
import { addNote, baseLayout, CATEGORY_AXES, GUIDE, xyDrawn, type Paint } from "./plot-helpers";

interface Step {
  label: string;
  value: number;
}

/** The one data set a waterfall draws, as every reader of it must agree
 *  (sweep 128 #2): the first shown set holding a step (XY: a value
 *  where X stands; Column: a number) — shown as
 *  `options.sets` chooses (absent: all; empty: none, as every other
 *  graph reads it), in table order. `plotColumns` hands the builder
 *  `columns` (the drawn set plus the other shown sets, so the builder
 *  can count `extraSets` for its note), `graphSeriesDataset` lists
 *  `name` as the graph's one series, and the builder draws from
 *  `x`/`set` (XY) or `column` (Column). Before this, the Column branch
 *  sliced the first column whatever it held (text drew blank), extra
 *  columns vanished without the XY branch's note, and the series list
 *  ignored `sets`, so the drawn series could not be styled. */
export interface WaterfallDrawn {
  /** The drawn set's series name; absent when nothing is drawn. */
  name?: string;
  /** The columns `plotColumns` hands the builder. */
  columns: Column[];
  /** Shown numeric sets past the drawn one, for the on-figure note. */
  extraSets: number;
  x?: Column;
  set?: DataSet;
  column?: Column;
}

export function waterfallDrawn(
  columns: Column[],
  options: GraphOptions,
  tableType?: TableType,
): WaterfallDrawn {
  if (tableType === "xy") {
    const { x, ys } = splitXY(columns);
    const shown = options.sets ? ys.filter((s) => options.sets!.includes(s.name)) : ys;
    // The first shown set that can actually step (sweep 129 M7):
    // `splitXY` already drops a set holding no numbers, but a set whose
    // numbers all sit on rows where X is blank draws no step either —
    // it must not blank the graph while a later set steps. Sets that
    // cannot step are not "extra" sets for the note (as a text column
    // is not on the Column side); drawable sets past the drawn one are.
    const drawable = (s: DataSet) =>
      !!x && x.byRow.some((xv, r) => xv != null && s.columns.some((c) => c.byRow[r] != null));
    const drawnAt = shown.findIndex(drawable);
    const set = drawnAt >= 0 ? shown[drawnAt] : undefined;
    return {
      ...(x && set ? { name: set.name } : {}),
      columns: x ? [x, ...shown.flatMap((s) => s.columns)] : [],
      extraSets: set ? shown.slice(drawnAt + 1).filter(drawable).length : 0,
      ...(x ? { x } : {}),
      ...(set ? { set } : {}),
    };
  }
  const shown = columns.filter(
    (c) => c.values.length > 0 && (!options.sets || options.sets.includes(c.set ?? c.name)),
  );
  const column = shown[0];
  return {
    ...(column ? { name: column.name } : {}),
    columns: shown,
    extraSets: Math.max(shown.length - 1, 0),
    ...(column ? { column } : {}),
  };
}

function build(
  columns: Column[],
  options: GraphOptions,
  paint: Paint,
  titles?: (string | null)[],
  summary?: SummaryFormat,
  tableType?: TableType,
): GraphFigure {
  const drawnSet = waterfallDrawn(columns, options, tableType);
  let steps: Step[] = [];
  const seriesName = drawnSet.name ?? "";
  const extraSets = drawnSet.extraSets;
  // Steps with no value, skipped below: counted so the figure can say
  // the cumulative excludes them (sweep 128 #12). A blank row past the
  // last step is table padding, not a step, and does not count; a
  // trailing row that evidences a step (a title, or an X without its Y)
  // does.
  let missingSteps = 0;
  if (tableType === "xy") {
    const { x: xCol, set } = drawnSet;
    if (xCol && set) {
      const drawn = xyDrawn(xCol, set, { ...options, xyReplicates: "mean" }, summary);
      steps = drawn.x.map((xv, i) => ({ label: String(xv), value: drawn.y[i] })).filter((s) => Number.isFinite(s.value));
      const yPresent = (r: number) => set.columns.some((c) => c.byRow[r] != null);
      const totalRows = Math.max(xCol.byRow.length, ...set.columns.map((c) => c.byRow.length));
      let lastPresent = -1;
      for (let r = 0; r < totalRows; r++) if (xCol.byRow[r] != null && yPresent(r)) lastPresent = r;
      missingSteps = Math.max(lastPresent + 1 - steps.length, 0);
      for (let r = lastPresent + 1; r < totalRows; r++)
        if (
          (xCol.byRow[r] != null) !== yPresent(r) ||
          (titles?.[r]?.trim() && xCol.byRow[r] == null && !yPresent(r))
        )
          missingSteps++;
    }
  } else {
    const c = drawnSet.column;
    if (c) {
      steps = c.values
        .map((v, i) => {
          const row = c.rows[i];
          return { label: titles?.[row]?.trim() || String(row + 1), value: v };
        })
        .filter((s) => Number.isFinite(s.value));
      const lastRow = c.rows[c.rows.length - 1] ?? -1;
      missingSteps = Math.max(lastRow + 1 - steps.length, 0);
      for (let r = lastRow + 1; r < (titles?.length ?? 0); r++)
        if (titles![r]?.trim() && c.byRow[r] == null) missingSteps++;
    }
  }

  const labels = steps.map((s) => s.label);
  const layout = baseLayout(options, labels);
  if (!steps.length || !seriesName) return { data: [], layout };

  const bases: number[] = [];
  const after: number[] = [];
  let running = 0;
  for (const s of steps) {
    bases.push(running);
    running += s.value;
    after.push(running);
  }
  const at = steps.map((_, i) => i);
  // Connectors: from each bar's top-right to the next bar's top-left, at
  // the cumulative level between them (nulls lift the pen between segments).
  const cx: (number | null)[] = [];
  const cy: (number | null)[] = [];
  for (let i = 0; i + 1 < steps.length; i++) {
    cx.push(i + 0.4, i + 1 - 0.4, null);
    cy.push(after[i], after[i], null);
  }
  const fig: GraphFigure = {
    data: [
      {
        type: "bar",
        name: seriesName,
        x: at,
        y: steps.map((s) => s.value),
        base: bases,
        width: 0.8,
        marker: paint.bars(seriesName, 0),
        text: steps.map((s, i) => `${s.label}: ${num(s.value)} (cumulative ${num(after[i])})`),
        hoverinfo: "text",
        showlegend: false,
      },
      ...(cx.length
        ? [
            {
              type: "scatter",
              mode: "lines",
              name: "connector",
              x: cx,
              y: cy,
              line: { color: GUIDE, width: 1.5, dash: "dash" },
              hoverinfo: "skip",
              showlegend: false,
            },
          ]
        : []),
    ],
    layout,
  };
  // One note, however many lines: two `addNote` calls would land in the
  // same emptiest corner and overprint.
  const notes: string[] = [];
  if (extraSets > 0) notes.push(`Waterfall plots “${seriesName}” only — the first data set.`);
  if (missingSteps > 0)
    notes.push(
      missingSteps === 1
        ? "1 step with no value was skipped; cumulative totals exclude it."
        : `${missingSteps} steps with no value were skipped; cumulative totals exclude them.`,
    );
  if (notes.length) addNote(fig, notes.join("<br>"), options);
  return fig;
}

export const waterfall: GraphModule = {
  label: "Waterfall",
  family: "xy",
  axes: CATEGORY_AXES,
  patterns: () => true,
  build,
};
