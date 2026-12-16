// "Cumulative incidence" (Multiple Variables table): a time column and
// a status column (0 = censored, 1, 2, … = event causes), optionally
// split by a grouping column. Each cause's Aalen–Johansen cumulative
// incidence (lib/competing-risks-cif.ts, plain arithmetic) draws as one
// step band in a stack — the bands sum to the overall event
// probability — and each group draws its own stack in its own row when
// a grouping column is picked. The columns the build receives are the
// XY shape this graph draws (time, then one status column per group),
// built by `competingRisksColumns` from the graph's picks — the same
// deriver pattern as the Cox survival graph's `coxSurvivalColumns`.
import type { GraphOptions } from "../../store/types";
import type { GraphModule, GraphFigure } from ".";
import { pairUp, readTable, type Column, type Dataset } from "../../lib/dataset";
import { cumulativeIncidence } from "../../lib/competing-risks-cif";
import { withOpacity } from "../../lib/palettes";
import { addNote, XY_AXES, xyLayout, type Paint } from "./plot-helpers";

/** Which columns of a Multiple Variables table are time, status and
 *  (optionally) the grouping — the graph options' picks; an absent pick
 *  falls back to the first numeric column (status: the next numeric). */
export interface CompetingRisksPicks {
  time?: string;
  status?: string;
  groupBy?: string;
}

/** The picks a graph's options carry. */
export function competingRisksPicks(options: GraphOptions): CompetingRisksPicks {
  return { time: options.crTimeVariable, status: options.crStatusVariable, groupBy: options.crGroupVariable };
}

/** A Multiple Variables table's time/status[/group] columns as the XY
 *  shape this graph draws: the time column, then one status column per
 *  group value (or a single column for all subjects). Rows are complete
 *  cases only. Null when the picked (or defaulted) time/status columns
 *  are missing or hold no numbers, the group column is missing, or no
 *  complete row exists — the graph then draws its axes only. */
export function competingRisksColumns(dataset: Dataset, picks: CompetingRisksPicks): Column[] | null {
  const time = picks.time ? dataset.columns.find((c) => c.name === picks.time) : dataset.numeric[0];
  const status = picks.status
    ? dataset.columns.find((c) => c.name === picks.status)
    : dataset.numeric.find((c) => c !== time);
  if (!time?.values.length || !status?.values.length) return null;
  // One column cannot be two picks: time-as-status (or grouped by the
  // time/status column itself) would draw confident nonsense.
  if (status === time) return null;
  const strat = picks.groupBy ? dataset.columns.find((c) => c.name === picks.groupBy) : undefined;
  if (picks.groupBy && !strat) return null;
  if (strat && (strat === time || strat === status)) return null;
  // Group values are raw cell text (a grouping may be words or numbers;
  // `byRow` holds numbers only, so a text group would read as all-null).
  const stratVal = (r: number): string | null => {
    const cell = strat!.cells[r];
    if (cell != null && cell !== "") return cell;
    return strat!.byRow[r] != null ? String(strat!.byRow[r]) : null;
  };
  const rows = time.rows.filter((r) => status.byRow[r] != null && (!strat || stratVal(r) != null));
  if (!rows.length) return null;
  const groups = strat ? [...new Set(rows.map((r) => stratVal(r)!))] : [null];
  const columns = [
    "Title",
    time.name,
    ...groups.map((g) => (strat ? `${strat.name} = ${g}` : "All subjects")),
  ];
  const tableRows = rows.map((r) => [
    null,
    String(time.byRow[r]),
    ...groups.map((g) => (g === null || stratVal(r) === g ? String(status.byRow[r]) : null)),
  ]);
  return readTable({ columns, rows: tableRows }).columns;
}

/** One series name per drawn band, in draw order: a single group's
 *  bands are its causes; with groups, each band is named for both. */
export function competingRisksSeriesName(groupName: string, cause: number, groups: number): string {
  return groups > 1 ? `${groupName} · Cause ${cause}` : `Cause ${cause}`;
}

/** The series a competing-risks graph colors, over its deriver columns:
 *  every group's causes, in table order (the paint is sized by this,
 *  like the cluster scatter's). */
export function competingRisksSeries(dataset: Dataset, picks: CompetingRisksPicks): string[] {
  const columns = competingRisksColumns(dataset, picks);
  if (!columns) return [];
  const [, ...groupCols] = columns;
  const causes = [...new Set(groupCols.flatMap((c) => c.values.filter((v) => v > 0 && Number.isInteger(v))))].sort(
    (a, b) => a - b,
  );
  return groupCols.flatMap((g) => causes.map((k) => competingRisksSeriesName(g.name, k, groupCols.length)));
}

function build(columns: Column[], options: GraphOptions, paint: Paint): GraphFigure {
  const [xCol, ...ySeries] = columns;
  // First pass: each group's cumulative incidence (or why it cannot
  // draw — a group is omitted by name on the figure, never silently).
  const notes: string[] = [];
  const groups = ySeries.map((y) => {
    const { x, y: status } = pairUp(xCol, y);
    if (!x.length) {
      notes.push(`“${y.name}” omitted: no complete time/status rows.`);
      return { name: y.name, cif: null };
    }
    try {
      const cif = cumulativeIncidence(x.map((t, i) => ({ t, status: status[i] })));
      if (!cif.causes.length) {
        notes.push(`“${y.name}” omitted: no events recorded (every subject censored).`);
        return { name: y.name, cif: null };
      }
      return { name: y.name, cif };
    } catch (e) {
      notes.push(`“${y.name}” omitted: ${e instanceof Error ? e.message : String(e)}`);
      return { name: y.name, cif: null };
    }
  });
  const seriesNames = groups.flatMap((g) =>
    g.cif ? g.cif.causes.map((k) => competingRisksSeriesName(g.name, k, ySeries.length)) : [],
  );
  const layout = xyLayout(options, xCol?.name ?? "Time", seriesNames.length, {
    zeroBase: true,
    yName: "Cumulative incidence",
    seriesNames,
  });
  const data: unknown[] = [];
  // Paint by the union-of-causes position `competingRisksSeries` lists
  // for the panel: a group lacking a cause must not shift the colours
  // of every band after it (sweep 129 L4).
  const unionCauses = [...new Set(groups.flatMap((g) => g.cif?.causes ?? []))].sort((a, b) => a - b);
  groups.forEach((g, gi) => {
    if (!g.cif) return;
    const stackgroup = ySeries.length > 1 ? `competing-risks-${gi}` : "competing-risks";
    const yaxis = `y${gi + 1 === 1 ? "" : gi + 1}`;
    g.cif.causes.forEach((cause, k) => {
      const name = competingRisksSeriesName(g.name, cause, ySeries.length);
      const seriesIndex = gi * unionCauses.length + unionCauses.indexOf(cause);
      const color = paint.color(name, seriesIndex);
      data.push({
        type: "scatter",
        mode: "lines",
        name,
        legendgroup: name,
        xaxis: "x",
        yaxis,
        // The bands start at the origin: incidence is 0 until the
        // first event, not undefined before it (sweep 129 L4).
        x: [0, ...g.cif!.t],
        y: [0, ...g.cif!.cif[k]],
        stackgroup,
        fillcolor: withOpacity(color, 0.35),
        line: { ...paint.line(name, seriesIndex), shape: "hv" },
        hoverinfo: "x+y",
        showlegend: true,
      });
    });
  });
  // One row per group: equal domains down the plot area, first group on
  // top, each row's axis titled with the group and ranged 0–1 (a
  // cumulative incidence is a proportion) — unless the user set Y
  // limits or a log Y scale, which `xyLayout` already honoured and
  // this pass must not override: forcing [0, 1] over a log axis reads
  // as data 1–10 and the bands vanish (sweep 129 L4). An explicit
  // limit replaces its own end of the 0–1 range; the other end keeps
  // the proportion bound.
  const yRange =
    options.yScale === "linear" ? [options.yMin ?? 0, options.yMax ?? 1] : undefined;
  if (ySeries.length > 1) {
    const share = 1 / ySeries.length;
    const base = layout.yaxis as Record<string, unknown>;
    ySeries.forEach((y, gi) => {
      const key = gi === 0 ? "yaxis" : `yaxis${gi + 1}`;
      layout[key] = {
        ...base,
        domain: [1 - (gi + 1) * share, 1 - gi * share],
        ...(yRange ? { range: [...yRange], autorange: false } : {}),
        title: { text: y.name },
        anchor: "x",
      };
    });
    // The shared time axis belongs to the bottom row (sweep 129 M5):
    // unanchored, Plotly defaults it to "y" — the top row — and draws
    // its line, tick labels and title across the second panel.
    (layout.xaxis as Record<string, unknown>).anchor = `y${ySeries.length}`;
  } else if (data.length && yRange) {
    layout.yaxis = { ...(layout.yaxis as Record<string, unknown>), range: yRange, autorange: false };
  }
  const fig: GraphFigure = { data, layout };
  if (notes.length) addNote(fig, notes.join(" "), options);
  return fig;
}

export const competingRisksCif: GraphModule = {
  label: "Cumulative incidence",
  family: "xy",
  axes: XY_AXES,
  lines: () => true,
  build,
};
