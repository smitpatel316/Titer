// "Estimation plot" of a t test (Prism's "Graph confidence interval of
// differences between means"): a scatterplot (or violin) of the raw data,
// plus a third dataset plotting the difference between means — or the mean
// of the paired differences — with its 95% CI. Family `column`: the raw
// groups sit at x = 0, 1, …, the difference one slot past the last group.
// The third dataset comes from a sibling "Compare two groups" analysis's
// cached runAnalysis result (see graph-view.tsx) — the graph draws only the
// raw data until one is chosen, exactly like the forest plot.
//
// Seq 940 upgrade (Gardner-Altman panel): with the Format panel's
// confidence-interval method set to a seeded bootstrap (percentile or
// BCa), the difference slot instead draws the bootstrap distribution of
// the two-group difference as a half-violin, the mean/median difference
// as its diamond, and the bootstrap CI as its whiskers — Hedges' g and
// Cliff's delta ride along in a note. The t-test interval stays the
// default and is unchanged. Round 28 fallthrough: the bootstrap also
// covers the log-difference (on the ln scale, raw points logged like
// the t path) and paired-ratio (on the right log axis) modes, and a
// table with more than two groups draws a Cumming panel — one seeded
// difference slot per non-first group, each against the first group
// (shared control) or its predecessor (adjacent), in the linked t
// test's direction (first minus second). The t method still draws
// only the linked test's own single difference.
//
// The three modes of the linked result's `difference` (see DifferenceResult
// in stats/types):
// - `difference` (unpaired / paired t test): the difference is in the data's
//   units, on the same axis as the raw data, with a dashed zero line — no
//   difference sits at 0.
// - `log-difference` (unpaired lognormal t test): the test ran on the
//   logarithms, so the raw values are drawn as their natural logs and the
//   difference of the log means sits on that same ln scale (its exponential
//   is the ratio of geometric means). A log Y scale would log them twice,
//   so the axis is forced linear here. Values at or under 0 have no log and
//   are left out, named on the figure.
// - `ratio` (paired ratio t test): a ratio (~1) has no honest place on a
//   raw-value axis, so the ratio point and its CI are drawn on a second,
//   log-scaled Y axis on the right, with a dashed reference line at 1 —
//   the raw groups stay visible on their own scale.
import type { GraphOptions } from "../../store/types";
import type { AnalysisResult } from "../../stats/types";
import type { Column } from "../../lib/dataset";
import { addNote, baseLayout, CATEGORY_AXES, GUIDE, INK, type Paint, scatterOffsets, seriesPoints } from "./plot-helpers";
import { num } from "../../lib/format";
import { pointKeyOf } from "../../lib/columns";
import type { GraphFigure, GraphModule } from ".";
import {
  cummingBootstrapPanels,
  type CummingPanelResult,
  type EstimationBootstrapResult,
  type EstimationPanelGroup,
} from "../../stats/estimation-bootstrap";

/** One difference's label: "Difference between means 2.40 (95% CI 1.10–3.70)". */
export function estimationDiffLabel(estimate: number, low: number, high: number, label: string): string {
  return `${label} ${num(estimate)} (95% CI ${num(low)}–${num(high)})`;
}

/** A bootstrap difference's label: "Mean difference −1.00 (95% BCa bootstrap CI −2.31–0.18, 2000 resamples, seed 940)". */
export function estimationBootstrapLabel(result: EstimationBootstrapResult, label: string): string {
  const method = result.method === "bca" ? "BCa" : "percentile";
  return `${label} ${num(result.estimate)} (95% ${method} bootstrap CI ${num(result.low)}–${num(result.high)}, ${result.reps} resamples, seed ${result.seed})`;
}

/** The columns in bootstrap order: the linked result's own group order
 *  when every named group is a column (a Multiple Variables test's
 *  groups are levels, not columns — those columns must not be
 *  bootstrapped under the t test's difference, so the fallback below
 *  applies), with any further data columns appended in table order for
 *  a Cumming panel; otherwise every column holding data, in table
 *  order — the first two are exactly the pair the column-family t test
 *  compares. A summaries table's columns hold means, not values, and
 *  are refused by the caller: resampling typed means would draw a
 *  distribution the t interval never claimed. */
function bootstrapColumns(columns: Column[], groupNames: string[]): Column[] {
  const withData = columns.filter((c) => c.values.length > 0);
  const named = groupNames.map((n) => withData.find((c) => c.name === n));
  // Sweep 139: named groups that are not columns (a Multiple Variables
  // test's levels, or renamed columns) must refuse, not fall back to
  // bootstrapping whatever variables happen to hold data under the
  // linked test's difference. The fallback below is only for results
  // carrying no group names (older saved results).
  if (named.length >= 2 && named.some((c) => c === undefined))
    throw new Error("the linked test's groups are not columns of this table, so its difference cannot be bootstrapped from them");
  if (named.length >= 2 && named.every((c) => c !== undefined)) {
    const ordered = named as Column[];
    for (const c of withData) if (!ordered.includes(c)) ordered.push(c);
    return ordered;
  }
  return withData;
}

/** The panel groups for `cummingBootstrapPanels`. Paired: every group
 *  restricted to the rows holding a value in all of them (for two
 *  groups, exactly the pair alignment the t test uses), so each panel
 *  resamples the same subjects. Unpaired: the values themselves. */
function panelGroups(cols: Column[], paired: boolean): EstimationPanelGroup[] {
  if (cols.some((c) => c.spread)) throw new Error("a summaries table holds means, not values to resample");
  if (!paired) return cols.map((c) => ({ name: c.name, values: c.values }));
  const rows = cols[0].rows.filter((r) => cols.every((c) => c.byRow[r] != null));
  return cols.map((c) => ({ name: c.name, values: rows.map((r) => c.byRow[r]!) }));
}

/** The estimand's label for a bootstrap panel in this difference mode. */
function estimandLabel(
  diff: { mode: string; label: string },
  effect: "mean" | "median",
  paired: boolean,
): string {
  if (diff.mode === "ratio") return effect === "median" ? "Median ratio" : "Geometric mean ratio";
  if (diff.mode === "log-difference")
    return effect === "median" ? "Median difference of log means" : "Difference of log means";
  if (effect === "median") return paired ? "Median of differences" : "Median difference";
  // Sweep 139: the bootstrap estimand is a mean difference, never the
  // Hodges-Lehmann shift the rank test reported — label it as drawn.
  if (diff.label === "Hodges-Lehmann difference") return paired ? "Mean of differences" : "Mean difference";
  return diff.label;
}

function build(columns: Column[], options: GraphOptions, paint: Paint): GraphFigure {
  const data: unknown[] = [];
  columns.forEach((c, i) => {
    // Violins behind the points, as on Box and violin — the points are a
    // trace of their own, so each keeps its own style.
    if (options.estimationViolin) {
      data.push({
        type: "violin",
        x: c.values.map(() => i),
        y: c.values,
        fillcolor: paint.fill(c.name, i),
        line: paint.edge(c.name, i),
        points: false,
        meanline: { visible: true },
        spanmode: "hard",
        hoverinfo: "y",
      });
    }
    const offs = scatterOffsets(c.values, options.scatterStyle, i);
    data.push({
      type: "scatter",
      mode: "markers",
      x: c.values.map((_, vi) => i + offs[vi]),
      y: c.values,
      ...seriesPoints(
        paint,
        c.name,
        i,
        c.rows.map((r) => pointKeyOf(c.name, r)),
      ),
      hoverinfo: "y",
    });
  });

  return {
    data,
    layout: baseLayout(
      options,
      columns.map((c) => c.name),
    ),
  };
}

/** The difference dataset's slot, one past the raw groups, added to the X
 *  axis the build laid out (its ticks and range end at the last group). */
function addDifferenceSlot(fig: GraphFigure, slot: number, label: string): void {
  const layout = fig.layout as Record<string, unknown>;
  const xaxis = layout.xaxis as { tickvals?: number[]; ticktext?: string[]; range?: [number, number] };
  xaxis.tickvals = [...(xaxis.tickvals ?? []), slot];
  xaxis.ticktext = [...(xaxis.ticktext ?? []), label];
  xaxis.range = [-0.5, slot + 0.5];
}

function addShape(fig: GraphFigure, shape: Record<string, unknown>): void {
  const layout = fig.layout as Record<string, unknown>;
  layout.shapes = [...((layout.shapes as unknown[]) ?? []), shape];
}

/** Put a figure on the ln scale for a log-difference: the raw traces'
 *  values become their natural logs (values at or under 0 leave out,
 *  named on the figure) and a log Y axis goes linear with its props
 *  cleared — a log axis would log the ln values twice. Shared by the
 *  t-interval path and the bootstrap log panels; call it before any
 *  log-scale difference traces are pushed. */
function applyLogScale(fig: GraphFigure, columns: Column[], options: GraphOptions): void {
  const layout = fig.layout as Record<string, unknown>;
  const dropped = columns
    .filter((c) => c.values.some((v) => v <= 0))
    .map((c) => `“${c.name}” (${c.values.filter((v) => v <= 0).length})`);
  for (const trace of fig.data as { y?: (number | null)[] }[]) {
    if (trace.y) trace.y = trace.y.map((v) => (v != null && v > 0 ? Math.log(v) : null));
  }
  if (dropped.length) {
    addNote(
      fig,
      `${dropped.join(", ")} left out: values at or under 0 have no logarithm, so they cannot be drawn on the log scale.`,
      options,
    );
  }
  const yaxis = layout.yaxis as Record<string, unknown>;
  if (yaxis.type === "log") {
    yaxis.type = "linear";
    delete yaxis.tickmode;
    delete yaxis.tickvals;
    delete yaxis.ticktext;
    delete yaxis.minor;
    delete yaxis.range;
    delete yaxis.autorange;
    // The log axis's single typed bound rides `autorangeoptions` in log10
    // units; left behind on the linear ln axis it would clamp the range at
    // that log10 value instead of ln(bound) — cleared with the range above.
    delete yaxis.autorangeoptions;
  }
  if (!options.yLabel) yaxis.title = { text: "Log value", standoff: options.yTitleGap };
}

/** Draw the linked test's difference with its 95% CI onto an
 *  estimation-plot figure (its build's raw data). A result with no
 *  difference — a one-tailed test's CI is one-sided — leaves the raw
 *  data alone and says why. */
export function addEstimationPlot(
  fig: GraphFigure,
  columns: Column[],
  outcome: AnalysisResult,
  paint: Paint,
  options: GraphOptions,
): void {
  const diff = outcome.difference;
  if (!diff) {
    addNote(
      fig,
      `The ${outcome.subtitle ?? "t test"} reports no difference with a 95% CI, so there is no third dataset to draw — run a two-tailed parametric t test.`,
      options,
    );
    return;
  }
  const slot = columns.length;
  const layout = fig.layout as Record<string, unknown>;

  // Seq 940 + Round 28 fallthrough: a seeded bootstrap panel
  // (Gardner-Altman for two groups, Cumming slots for more) in place
  // of the t interval, for every difference mode — raw difference,
  // log-difference on the ln scale, paired ratio on its log axis. Any
  // failure (too little data, a degenerate BCa, a summaries table)
  // falls back to the t interval with the reason on the figure,
  // never a silent substitution; the t method (the default) is
  // untouched.
  const method = options.estimationMethod ?? "t";
  if (method !== "t") {
    const paired =
      diff.mode === "ratio" ? true : diff.mode === "log-difference" ? false : (diff.paired ?? diff.label === "Mean of differences");
    const effect = options.estimationEffect ?? "mean";
    const estimand = estimandLabel(diff, effect, paired);
    const scale = diff.mode === "difference" ? "raw" : "log";
    const statistic = diff.mode === "ratio" ? "ratio" : "difference";
    try {
      const cols = bootstrapColumns(columns, (outcome.groups ?? []).map((g) => g.name));
      if (cols.length < 2) throw new Error("the bootstrap needs two groups holding values");
      const panels = cummingBootstrapPanels(panelGroups(cols, paired), {
        paired,
        effect,
        method,
        reps: options.estimationReps ?? 2000,
        seed: options.estimationSeed ?? 940,
        scale,
        statistic,
        layout: options.estimationLayout ?? "shared-control",
      });
      // The ln scale rewrites the raw traces, so it runs before any
      // log-scale difference traces are pushed (their values are
      // already on the ln scale).
      if (diff.mode === "log-difference") applyLogScale(fig, columns, options);
      if (diff.mode === "ratio") {
        const lo = Math.min(1, ...panels.map((p) => p.result.low)) * 0.7;
        const hi = Math.max(1, ...panels.map((p) => p.result.high)) * 1.4;
        layout.yaxis2 = {
          type: "log",
          range: [Math.log10(lo), Math.log10(hi)],
          autorange: false,
          overlaying: "y",
          side: "right",
          showgrid: false,
          zeroline: false,
          linecolor: INK,
          linewidth: options.axisWidth,
          ticks: "outside",
          tickwidth: options.axisWidth,
          fixedrange: true,
          automargin: true,
          title: { text: estimand, standoff: options.yTitleGap },
        };
      }
      const multi = panels.length > 1;
      panels.forEach((panel, i) => {
        const s = slot + i;
        const result = panel.result;
        const lbl = multi ? `${panel.control} − ${panel.group}` : estimand;
        const hover = multi ? `${estimand} (“${panel.control}” minus “${panel.group}”)` : estimand;
        addDifferenceSlot(fig, s, lbl);
        fig.data.push({
          type: "violin",
          name: hover,
          x: result.distribution.map(() => s),
          y: result.distribution,
          ...(diff.mode === "ratio" ? { yaxis: "y2" } : {}),
          side: "positive",
          fillcolor: paint.fill(hover, s),
          line: { color: INK, width: 1 },
          points: false,
          meanline: { visible: true },
          spanmode: "hard",
          hoverinfo: "y",
          showlegend: false,
        });
        fig.data.push({
          type: "scatter",
          mode: "markers",
          name: hover,
          x: [s],
          y: [result.estimate],
          ...(diff.mode === "ratio" ? { yaxis: "y2" } : {}),
          marker: { color: INK, size: 9, symbol: "diamond" },
          error_y: {
            type: "data",
            symmetric: false,
            array: [result.high - result.estimate],
            arrayminus: [result.estimate - result.low],
            color: INK,
            thickness: 1.5,
            width: 6,
          },
          text: [estimationBootstrapLabel(result, hover)],
          hoverinfo: "text+y",
          showlegend: false,
        });
      });
      addShape(
        fig,
        diff.mode === "ratio"
          ? { type: "line", x0: 0, x1: 1, xref: "paper", y0: 1, y1: 1, yref: "y2", line: { color: GUIDE, width: 1.5, dash: "dash" } }
          : { type: "line", x0: 0, x1: 1, xref: "paper", y0: 0, y1: 0, line: { color: GUIDE, width: 1.5, dash: "dash" } },
      );
      const modeSuffix =
        diff.mode === "log-difference"
          ? " The bootstrap ran on the natural logarithms, like the t test."
          : diff.mode === "ratio"
            ? " The bootstrap resamples pairs; Hedges' g is for the log ratios."
            : "";
      // Paired panels resample the same subjects: rows complete across
      // every plotted group, which can be fewer than the linked pair's
      // own rows when a further group has blanks (CodeRabbit on #403).
      // Say so on the figure whenever that restriction actually bites.
      const sharedRowsNote = (() => {
        if (!paired || cols.length < 3) return "";
        const pairRows = cols[0].rows.filter((r) => cols[1].byRow[r] != null).length;
        const sharedRows = cols[0].rows.filter((r) => cols.every((c) => c.byRow[r] != null)).length;
        return sharedRows < pairRows
          ? ` Paired panels use the ${sharedRows} rows complete across all ${cols.length} plotted groups (the linked pair alone has ${pairRows}).`
          : "";
      })();
      const panelNote = (panel: CummingPanelResult) =>
        `Hedges' g ${num(panel.result.hedgesG)}` +
        `${panel.result.cliffsDelta !== undefined ? ` · Cliff's δ ${num(panel.result.cliffsDelta)}` : ""}` +
        ` · bootstrap SE ${num(panel.result.bootstrapSe)} — “${panel.control}” minus “${panel.group}”, ` +
        `${panel.result.reps} resamples, seed ${panel.result.seed}.`;
      addNote(
        fig,
        multi
          ? `Cumming panels (${(options.estimationLayout ?? "shared-control") === "adjacent" ? "adjacent groups" : `each group against the first (“${panels[0].control}”)`}): ` +
              panels.map(panelNote).join(" ") +
              modeSuffix +
              sharedRowsNote
          : panelNote(panels[0]) + modeSuffix + sharedRowsNote,
        options,
        "estimation-bootstrap",
      );
      return;
    } catch (err) {
      addNote(
        fig,
        `The bootstrap difference could not be drawn (${err instanceof Error ? err.message : String(err)}), so the difference keeps its 95% CI from the linked test.`,
        options,
        "estimation-bootstrap",
      );
    }
  }

  addDifferenceSlot(fig, slot, diff.label);

  if (diff.mode === "log-difference") applyLogScale(fig, columns, options);

  if (diff.mode === "ratio") {
    // A ratio lives on its own log axis, on the right: the raw groups keep
    // their scale, and 1 — no difference — is the reference line.
    const lo = Math.min(1, diff.low) * 0.7;
    const hi = Math.max(1, diff.high) * 1.4;
    layout.yaxis2 = {
      type: "log",
      range: [Math.log10(lo), Math.log10(hi)],
      autorange: false,
      overlaying: "y",
      side: "right",
      showgrid: false,
      zeroline: false,
      linecolor: INK,
      linewidth: options.axisWidth,
      ticks: "outside",
      tickwidth: options.axisWidth,
      fixedrange: true,
      automargin: true,
      title: { text: diff.label, standoff: options.yTitleGap },
    };
    fig.data.push({
      type: "scatter",
      mode: "markers",
      name: diff.label,
      x: [slot],
      y: [diff.estimate],
      yaxis: "y2",
      marker: { color: INK, size: 9, symbol: "diamond" },
      error_y: {
        type: "data",
        symmetric: false,
        array: [diff.high - diff.estimate],
        arrayminus: [diff.estimate - diff.low],
        color: INK,
        thickness: 1.5,
        width: 6,
      },
      text: [estimationDiffLabel(diff.estimate, diff.low, diff.high, diff.label)],
      hoverinfo: "text+y",
      showlegend: false,
    });
    addShape(fig, {
      type: "line",
      x0: 0,
      x1: 1,
      xref: "paper",
      y0: 1,
      y1: 1,
      yref: "y2",
      line: { color: GUIDE, width: 1.5, dash: "dash" },
    });
    return;
  }

  // `difference` / `log-difference`: the difference is on the raw (or ln)
  // axis, with a dashed zero line — no difference sits at 0.
  fig.data.push({
    type: "scatter",
    mode: "markers",
    name: diff.label,
    x: [slot],
    y: [diff.estimate],
    marker: { color: INK, size: 9, symbol: "diamond" },
    error_y: {
      type: "data",
      symmetric: false,
      array: [diff.high - diff.estimate],
      arrayminus: [diff.estimate - diff.low],
      color: INK,
      thickness: 1.5,
      width: 6,
    },
    text: [estimationDiffLabel(diff.estimate, diff.low, diff.high, diff.label)],
    hoverinfo: "text+y",
    showlegend: false,
  });
  addShape(fig, {
    type: "line",
    x0: 0,
    x1: 1,
    xref: "paper",
    y0: 0,
    y1: 0,
    line: { color: GUIDE, width: 1.5, dash: "dash" },
  });
}

export const estimationPlot: GraphModule = {
  label: "Estimation plot",
  family: "column",
  axes: CATEGORY_AXES,
  points: () => true,
  build,
};
