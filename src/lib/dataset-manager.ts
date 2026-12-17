// The Data sets dialog (seq 309): a table's data sets — its columns, or a
// grouped table's groups, an XY table's Y data sets, a nested table's groups —
// listed, reordered, added and removed. Pure, so the dialog, the MCP
// edit-table ops and the checks share them, and the store's removeDataSet
// orphans the analyses that ran on the removed set.
import { hasXColumn, type GraphOptions, type GraphType, type ProjectNode, type TableData, type TableType } from "../store/types";
import type { AnalysisParams } from "../stats/types";
import { groupRuns } from "./columns";
import { isGrouped, isLabelVariable, isNested, readTable } from "./dataset";
import { GRAPHS, variablePair } from "../views/graphs/index";
import {
  dropColumns,
  insertColumns,
  permuteColumns,
  regroupTable,
  renameColumn,
  renameGroup,
  renestTable,
} from "../views/tables/table-data";

/** One data set of a table, with its columns' indices (1-based, into
 *  `data.columns`) in table order. */
export interface TableDataSet {
  name: string;
  columns: number[];
}

/** The table's data sets, in table order. An XY or survival table's X (or
 *  Time) column is not a set — it stays first and is never reordered or
 *  removed here. Duplicate-named groups stay separate runs, as the grid
 *  reads them. */
export function dataSetsOf(data: TableData, type: TableType): TableDataSet[] {
  const names = data.columns;
  if (hasXColumn(type)) {
    // The sets are the Y columns after X. With replicates they run in
    // groups ("A:Y1"…); without, one column per set. The lead mirrors
    // `applySummaryFormatXY`: a grouped-shaped X (pre-1.0.9 files) puts
    // the first set right after Title.
    const lead = data.groups && data.replicates ? (names[1]?.includes(":") ? 1 : 2) : 2;
    if (data.groups && data.replicates) {
      return groupRuns(names.slice(lead)).map((r) => ({ name: r.name, columns: r.columns.map((c) => c + lead) }));
    }
    return names.slice(lead).map((name, i) => ({ name, columns: [lead + i] }));
  }
  if (isGrouped(data) || isNested(data)) {
    return groupRuns(names.slice(1)).map((r) => ({ name: r.name, columns: r.columns.map((c) => c + 1) }));
  }
  return names.slice(1).map((name, i) => ({ name, columns: [i + 1] }));
}

/** The column order a reorder would produce (permuteColumns-style: the
 *  column at new position i is the old column `order[i]`), or null when it
 *  is a no-op. Factored out of reorderDataSet so the store funnel can carry
 *  the permutation to the analyses pinned by column index (TITER-588
 *  follow-up 2): a fit's `yColumn` must follow the moved column, not the
 *  slot it vacated. */
export function reorderColumnOrder(data: TableData, type: TableType, from: number, to: number): number[] | null {
  const sets = dataSetsOf(data, type);
  if (from < 0 || from >= sets.length || to < 0 || to >= sets.length || from === to) return null;
  const order = [...sets];
  const [moved] = order.splice(from, 1);
  order.splice(to, 0, moved);
  const first = Math.min(...sets.flatMap((s) => s.columns));
  const lead = Array.from({ length: first }, (_, c) => c);
  return [...lead, ...order.flatMap((s) => s.columns)];
}

/** Moves the data set at `from` to `to` (0-based, in the dialog's list):
 *  its columns move as a block, values and exclusions with them. The X
 *  column of an XY table stays first. Out of range, or no move, the table
 *  comes back unchanged. */
export function reorderDataSet(data: TableData, type: TableType, from: number, to: number): TableData {
  const order = reorderColumnOrder(data, type, from, to);
  return order === null ? data : permuteColumns(data, order);
}

/** Appends a new empty data set at the end: a column for a plain table, a
 *  group for a grouped / nested / XY-with-replicates table. The new set
 *  takes the next free name for its place ("C" for the third group). */
export function addDataSet(data: TableData, type: TableType): TableData {
  if (isNested(data)) return renestTable(data, data.groups! + 1, data.subgroups!, data.replicates!);
  if (isGrouped(data)) return regroupTable(data, data.groups! + 1, data.replicates!, type === "xy" ? "xy" : "grouped");
  return insertColumns(data, data.columns.length, 1, type);
}

/** Removes the data set at `index`: its columns go, with their values.
 *  Refuses the last set — a table keeps at least one. */
export function removeDataSet(
  data: TableData,
  type: TableType,
  index: number,
): { data: TableData } | { error: string } {
  const sets = dataSetsOf(data, type);
  if (index < 0 || index >= sets.length) {
    return { error: `There is no data set ${index + 1} — this table has ${sets.length}.` };
  }
  if (sets.length <= 1) {
    return {
      error: `“${sets[0].name}” is the table's last data set — a table keeps at least one, so it can't be removed. Add another data set first, or delete the table itself.`,
    };
  }
  const set = sets[index];
  let next = dropColumns(data, set.columns);
  if (isNested(data) || isGrouped(data)) next = { ...next, groups: data.groups! - 1 };
  return { data: next };
}

/** How many values the set holds (its columns' non-blank cells) — the
 *  remove warning's count. */
export function setValueCount(data: TableData, set: TableDataSet): number {
  return set.columns.reduce(
    (n, c) => n + data.rows.reduce((m, row) => m + (row[c] != null ? 1 : 0), 0),
    0,
  );
}

// ── Dependent analyses ──────────────────────────────────────────────────

/** The param fields naming data sets or columns an analysis runs on
 *  (mirrors `PARAM_NAMES` in store/references.ts, plus the grouping
 *  variables): any of these naming a set means the analysis runs on it. */
const SET_FIELDS = [
  "x",
  "y",
  "y2",
  "ys",
  "globalY",
  "truth",
  "score",
  "dependent",
  "reference",
  "control",
  "compareWith",
  "predictors",
  "datasets",
  "sets",
  "time",
  "status",
  "covariates",
  "stratifyBy",
  "response",
  "groupBy",
  "grouping",
  "outcome",
  "subject",
] as const;

/** Whether `params` name `setName` — the analysis runs on that data set. */
export function analysisDependsOnSet(params: AnalysisParams | undefined, setName: string): boolean {
  if (!params) return false;
  const p = params as Record<string, unknown>;
  for (const key of SET_FIELDS) {
    const v = p[key];
    if (typeof v === "string" && v === setName) return true;
    if (Array.isArray(v) && v.includes(setName)) return true;
  }
  // Compared pairs ("A" vs "B") hold the set names too.
  const compared = p.compared;
  if (Array.isArray(compared)) {
    for (const entry of compared) {
      if (typeof entry === "string" && entry.split("\u0000").includes(setName)) return true;
    }
  }
  return false;
}

/** The table's analyses that run on `setName` — the ones removing it
 *  orphans. */
export function dependentAnalyses(
  nodes: Record<string, ProjectNode>,
  tableId: string,
  setName: string,
): ProjectNode[] {
  return Object.values(nodes).filter(
    (n) => n.type === "analysis" && n.parentId === tableId && analysisDependsOnSet(n.analysisParams, setName),
  );
}

// ── Legend direct edit + per-dataset graphs (seq 355/354) ────────────────

/** Renaming the data set a legend entry names (seq 355): the graph view
 *  offers it when the entry's words are exactly one data set's name —
 *  unambiguous, so the rename lands on that set and nowhere else. A
 *  single-column set renames its column; a grouped/nested set renames
 *  its group (every sub-column's prefix). Anything else — unknown entry,
 *  a name two sets share, a blank or duplicate new name — is null: the
 *  press keeps its old meaning and nothing changes. The `renamed` map
 *  rides the store's TableMove, so series styles and sets filters that
 *  named the set follow it, exactly as a grid rename does. */
export function renameDataSetByName(
  data: TableData,
  type: TableType,
  name: string,
  newName: string,
): { data: TableData; renamed: Record<string, string> } | null {
  const to = newName.trim();
  const matches = dataSetsOf(data, type).filter((s) => s.name === name);
  if (!to || to === name || matches.length !== 1) return null;
  const set = matches[0];
  // The branch follows the table's structure, not the set's column
  // count: a one-column grouped/nested set renamed through
  // `renameColumn` would drop its `:Y1`/`:S1:R1` suffix and could merge
  // into an existing group ("B" beside "B:Y1" reads back as one set).
  // `renameGroup` refuses a name a group already uses and keeps suffixes.
  const grouped = hasXColumn(type) ? Boolean(data.groups && data.replicates) : isGrouped(data) || isNested(data);
  const next = grouped ? renameGroup(data, name, to) : renameColumn(data, set.columns[0], to);
  // renameColumn/renameGroup refuse (return the input) on a duplicate or
  // unusable name; an unchanged columns list means the rename was refused.
  if (next.columns === data.columns || next.columns.join(" ") === data.columns.join(" ")) return null;
  return { data: next, renamed: { [name]: to } };
}

/** Graph types that pick their own columns (`choosableSets` empty), so a
 *  `sets` filter alone can never make one show exactly the selected set:
 *  a volcano maps every column, a ROC/Bland–Altman pair picks its two
 *  columns, a bubble picks its variables, a competing-risks CIF picks
 *  time/status/group. */
const SETS_BLIND_GRAPHS: ReadonlySet<GraphType> = new Set([
  "roc-curve",
  "bland-altman",
  "bubble-plot",
  "competing-risks-cif",
]);

/** The options a one-graph-per-data-set creation needs so the new graph
 *  actually plots `setName` — or null when this graph type cannot show
 *  one set alone. Ordinary graphs take the `sets` filter; a Multiple
 *  Variables scatter/histogram/density picks its variables, so the
 *  selectors are initialized instead (Y = the set, X = the first other
 *  eligible variable; a one-variable graph takes the set as X). */
export function dataSetGraphOptions(
  type: GraphType,
  tableType: TableType,
  data: TableData,
  setName: string,
  base: GraphOptions,
): GraphOptions | null {
  const family = GRAPHS[type]?.family;
  if (family === "volcano" || SETS_BLIND_GRAPHS.has(type)) return null;
  if (tableType === "multiple") {
    const eligible = readTable(data).numeric.filter((c) => !isLabelVariable(c));
    if (!eligible.some((c) => c.name === setName)) return null;
    if (family === "xy") {
      const x = eligible.find((c) => c.name !== setName);
      if (!x) return null;
      return { ...base, xVariable: x.name, yVariable: setName };
    }
    if (type === "histogram" || type === "density-plot" || type === "ridgeline-plot") {
      return { ...base, xVariable: setName };
    }
  }
  return { ...base, sets: [setName] };
}

/** The set names a graph actually plots when it picks its own columns
 *  (sweep 131, best effort mirror of the graph renderers' column
 *  choice): null means "every set" (the ordinary unfiltered graph).
 *  Types that pick a pair/variables — Multiple Variables XY/bubble/
 *  CIF/histogram-family, volcano columns/groups, ROC/Bland–Altman
 *  first-two — show only those sets, with or without a `sets` filter
 *  (the sets-blind types ignore the filter when drawing). Analysis-
 *  linked graphs (scree, biplot, cluster…) draw from a sibling
 *  analysis, not directly from sets; they keep the all-sets reading. */
function plottedSetNames(
  node: ProjectNode,
  tableType: TableType,
  data: TableData | undefined,
): string[] | null {
  const opts = node.graphOptions ?? ({} as GraphOptions);
  const type = node.graphType;
  if (!type) return opts.sets ?? null;
  const family = GRAPHS[type]?.family;
  const numeric = data ? readTable(data).numeric : [];
  const eligible = numeric.filter((c) => !isLabelVariable(c));
  if (tableType === "multiple" && data) {
    if (type === "bubble-plot") {
      const [x, y] = variablePair(numeric, opts);
      const size =
        opts.bubbleSizeVariable ?? eligible.find((c) => c.name !== x?.name && c.name !== y?.name)?.name;
      return [x?.name, y?.name, size, opts.bubbleColorVariable].filter((n): n is string => Boolean(n));
    }
    if (type === "competing-risks-cif") {
      return [
        opts.crTimeVariable ?? eligible[0]?.name,
        opts.crStatusVariable ?? eligible[1]?.name,
        opts.crGroupVariable,
      ].filter((n): n is string => Boolean(n));
    }
    if (type === "histogram" || type === "density-plot" || type === "ridgeline-plot") {
      const x = opts.xVariable ?? eligible[0]?.name;
      return x ? [x] : [];
    }
    if (family === "xy") {
      const [x, y] = variablePair(numeric, opts);
      // A sets filter on an XY graph still names shown sets (L266):
      // union it with the picked pair. Sets-blind types above
      // (bubble/CIF) keep ignoring a stale filter (sweep 132).
      return [x?.name, y?.name, ...(opts.sets ?? [])].filter((n): n is string => Boolean(n));
    }
  }
  if (type === "volcano") {
    const picked = [opts.volcanoX, opts.volcanoY, opts.volcanoLabel, opts.volcanoGroupA, opts.volcanoGroupB].filter(
      (n): n is string => Boolean(n),
    );
    // No explicit columns/groups: the renderer falls back to table
    // defaults this mirror does not reproduce — keep all-sets rather
    // than undercount a graph that does show the set.
    return picked.length ? picked : null;
  }
  if ((type === "roc-curve" || type === "bland-altman") && data) {
    return dataSetsOf(data, tableType).slice(0, 2).map((s) => s.name);
  }
  return opts.sets ?? null;
}

/** The graphs under a table that show a data set (seq 354): a graph with
 *  a `sets` filter shows only its listed sets. Without one it shows
 *  every set — except graphs that pick their own columns (sweep 131:
 *  a Multiple Variables scatter/bubble/CIF/histogram, a volcano, a
 *  ROC/Bland–Altman pair), which show only the sets they plot. In
 *  sidebar (child) order. A graph drawing extra source tables still
 *  counts under its own table, where the dialog lives. */
export function graphsShowingDataSet(
  nodes: Record<string, ProjectNode>,
  childOrder: Record<string, string[]>,
  tableId: string,
  setName: string,
): string[] {
  const tableNode = nodes[tableId];
  const tableType = tableNode?.tableType ?? "column";
  const shown: string[] = [];
  for (const id of childOrder[tableId] ?? []) {
    const node = nodes[id];
    if (!node || node.type !== "graph") continue;
    const plotted = plottedSetNames(node, tableType, tableNode?.data);
    // Sweep 132: no `sets` OR here — types returning `opts.sets` already
    // carry it in `plotted`, and sets-blind types ignore the filter when
    // drawing, so a stale filter must not report them as showing it.
    if (plotted === null || plotted.includes(setName)) shown.push(id);
  }
  return shown;
}
