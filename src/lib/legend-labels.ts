// Edited legend text + key shape (seq 355, Prism: edit a legend
// directly, breaking the column-title hot-link; Format Graph reverts;
// bar-graph keys square or rectangular). Pure: the figure builders
// apply it to trace names, the Format panel edits the same record.

import type { GraphOptions } from "../store/types";

/** The legend text for a series: its edited label, else its name. */
export function legendLabelFor(options: GraphOptions, series: string): string {
  const edited = options.legendLabels?.[series];
  return edited && edited.trim() ? edited : series;
}

/** Set (or, with empty text, revert) one series' legend label. */
export function withLegendLabel(
  options: GraphOptions,
  series: string,
  text: string,
): Record<string, string> | undefined {
  const next = { ...(options.legendLabels ?? {}) };
  if (text.trim() && text !== series) next[series] = text.slice(0, 500);
  else delete next[series];
  return Object.keys(next).length ? next : undefined;
}

type Trace = Record<string, unknown>;

/** Apply edited legend text and the rectangular key shape to a built
 *  figure's traces, in place. Only traces that show in the legend
 *  rename; hover keeps the series name via `hovertext` untouched —
 *  Plotly shows the trace name in hover too, so a renamed trace also
 *  gets its original name pinned as the hover title when it has no
 *  hovertemplate of its own. */
export function applyLegendLabels(
  fig: { data: unknown[]; layout: Record<string, unknown> },
  options: GraphOptions,
): void {
  const labels = options.legendLabels;
  const rectangular = options.legendKeyShape === "rectangular";
  if (!labels && !rectangular) return;
  for (const raw of fig.data) {
    if (!raw || typeof raw !== "object") continue;
    const trace = raw as Trace;
    if (rectangular && trace.type === "bar") trace.legendwidth = 40;
    if (!labels || trace.showlegend === false) continue;
    const name = trace.name;
    if (typeof name !== "string") continue;
    const edited = labels[name];
    if (edited && edited.trim() && edited !== name) trace.name = edited;
  }
  if (rectangular) {
    const legend = (fig.layout.legend ?? {}) as Record<string, unknown>;
    fig.layout.legend = { ...legend, itemsizing: "constant", itemwidth: 40 };
  }
}
