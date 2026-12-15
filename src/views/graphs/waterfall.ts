// "Waterfall": a sequence of changes drawn as floating bars — each bar
// starts at the running total before its step and spans its own value, so
// the eye follows the cumulative in the bar tops, joined by dashed
// connectors. Steps are one data set's values in order: an XY table's
// first Y data set (its replicates at each X as their center, as on XY
// column/bar; the X values label the steps), or a Column table's first
// column (its row titles label the steps). Other data sets are not drawn —
// the figure says so when an XY table holds more than one.
import type { GraphOptions, TableType } from "../../store/types";
import type { GraphFigure, GraphModule } from ".";
import { splitXY, type Column } from "../../lib/dataset";
import type { SummaryFormat } from "../../lib/summary-format";
import { num } from "../../lib/format";
import { addNote, baseLayout, CATEGORY_AXES, GUIDE, xyDrawn, type Paint } from "./plot-helpers";

interface Step {
  label: string;
  value: number;
}

function build(
  columns: Column[],
  options: GraphOptions,
  paint: Paint,
  titles?: (string | null)[],
  summary?: SummaryFormat,
  tableType?: TableType,
): GraphFigure {
  let steps: Step[] = [];
  let seriesName = "";
  let extraSets = 0;
  if (tableType === "xy") {
    const { x: xCol, ys } = splitXY(columns);
    const set = ys[0];
    if (xCol && set) {
      seriesName = set.name;
      extraSets = ys.length - 1;
      const drawn = xyDrawn(xCol, set, { ...options, xyReplicates: "mean" }, summary);
      steps = drawn.x.map((xv, i) => ({ label: String(xv), value: drawn.y[i] })).filter((s) => Number.isFinite(s.value));
    }
  } else {
    const c = columns[0];
    if (c) {
      seriesName = c.name;
      steps = c.values.map((v, i) => {
        const row = c.rows[i];
        return { label: titles?.[row]?.trim() || String(row + 1), value: v };
      });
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
  if (extraSets > 0)
    addNote(fig, `Waterfall plots “${seriesName}” only — the first data set.`, options);
  return fig;
}

export const waterfall: GraphModule = {
  label: "Waterfall",
  family: "xy",
  axes: CATEGORY_AXES,
  patterns: () => true,
  build,
};
