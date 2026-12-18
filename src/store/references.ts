// Analyses and graphs name the columns and groups they use: the data sets an analysis
// runs on, a regression's X and Y, a multiple regression's variables, a scatter's variables, a
// volcano's columns or groups, the comparisons drawn as stars, the
// series styled by hand, a reference line's band group, and the points styled one by
// one (by column and row). When a
// table edit renames a column or group, or moves rows, its analyses and graphs follow,
// so they keep working on the same data.
import type { AnalysisParams } from "../stats/types";
import type { GraphOptions, ProjectNode } from "./types";
import { pairKey, pairOf, parsePointKey, pointKeyOf, seriesKeyOf } from "../lib/columns";

/** What a table edit moved: the columns or groups it renamed (old → new), where
 *  each row went (`rows(r)`; null when it was deleted), and — for a Dataset
 *  Manager reorder — the column permutation, permuteColumns-style over the
 *  table's columns (the column at new position i is the old column
 *  `permuted[i]`). A reorder MUST pass its permutation here: without it, an
 *  analysis pinned by column index follows the slot, not the series
 *  (TITER-588 follow-up 2). The Title column never moves, so permuted[0]
 *  is 0. A column deletion passes the same permutation over the SURVIVING
 *  columns (the deleted ones are absent from it) plus `deleted`, so the
 *  store funnel can orphan a fit pinned to a deleted column instead of
 *  leaving it pointing at the slot a same-titled column moved into
 *  (TITER-588 follow-up 3). A column insertion passes the permutation
 *  over the NEW columns, with -1 for the inserted columns (they have no
 *  old column — `followTable` only looks an old index up, so the -1s
 *  never match), so a fit pinned at or after the insertion point shifts
 *  with its column (TITER-588 follow-up 4). */
export interface TableMove {
  renamed?: Record<string, string>;
  rows?: (row: number) => number | null;
  permuted?: number[];
  /** Columns the edit deleted, as old table-column indices with their
   *  titles — a fit pinned by column index (`yColumn`) to one is orphaned
   *  by the store funnel, not left pointing at the slot. The indices are
   *  into the table BEFORE the edit; `permuted` (when present) lists the
   *  survivors in order, so a deleted index is one absent from it. */
  deleted?: { index: number; name: string }[];
}

// The params and options holding names (a name, or a list of names); the pairs chosen
// (`compared`, `sigPairs`) hold two each.
const PARAM_NAMES = [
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
  // Newer column-name fields (Round 2 Issue 52): the extract/rearrange
  // variables, the remove-baseline / normalize controls and column math,
  // multifactor's factors, mixed-effects' fixed factors, the
  // transform-concentrations column, and select-transform's columns.
  "controls",
  "column",
  "columnMathA",
  "columnMathB",
  "factors",
  "fixedFactors",
  "grouping",
  "subject",
  "rowTitles",
  "rowFactor",
  "columnFactor",
  "rowVariable",
  "outcome",
  "count",
  "columns",
] as const;
// prettier-ignore
const OPTION_NAMES = ["xVariable", "yVariable", "volcanoX", "volcanoY", "volcanoLabel", "volcanoGroupA", "volcanoGroupB", "rightYDataset", "sets", "bubbleSizeVariable", "bubbleColorVariable"] as const;

/** `node` following a table edit's `move`; `columns`: the table's columns after it (a
 *  point in a column that is gone loses its style). */
export function followTable(node: ProjectNode, { renamed = {}, rows, permuted }: TableMove, columns: string[]): ProjectNode {
  // Own-property lookup: a column/group literally named "toString" or
  // "constructor" must not resolve through Object.prototype into a
  // function when it was not renamed (sweep 140).
  const to = (name: string) => (Object.hasOwn(renamed, name) ? renamed[name] : name);
  const rename = (v: unknown) => (typeof v === "string" ? to(v) : Array.isArray(v) ? v.map(to) : v);
  const withNames = <T extends object>(obj: T, keys: readonly string[]) => {
    const out = { ...obj } as Record<string, unknown>;
    for (const k of keys) if (out[k] !== undefined) out[k] = rename(out[k]);
    return out as T;
  };

  const renamePair = (key: string) => {
    const [a, b] = pairOf(key);
    // A bare group name (no NUL: a hand-set sigPairs entry like "WT") renames
    // as itself — splitting it as a pair would append an "undefined" half.
    if (b === undefined) return to(a);
    return pairKey(to(a), to(b));
  };
  if (node.analysisParams) {
    const params = withNames<AnalysisParams>(node.analysisParams, PARAM_NAMES) as AnalysisParams & {
      compared?: string[];
    };
    if (params.compared) params.compared = params.compared.map(renamePair);
    // TITER-588 follow-up 2: a fit pinned by column index (`yColumn`, over
    // readTable's columns — the table's columns minus the Title column, so a
    // runner index is the table index minus one) follows a reorder through
    // the permutation. Without this, the index keeps pointing at the old
    // slot, and a same-titled column moved into it silently rebinds the fit
    // to the wrong series. When the permutation doesn't contain the column
    // (it was deleted — a reorder never does this), the index is left alone
    // HERE: the store funnel orphans the binding instead (follow-up 3 —
    // `updateTable` in use-project-store.tsx, from `move.deleted`), so the
    // fit never re-runs on the column that moved into its slot.
    const yColumn = (params as { yColumn?: number }).yColumn;
    if (yColumn !== undefined && permuted) {
      const at = permuted.indexOf(yColumn + 1);
      if (at > 0) (params as { yColumn?: number }).yColumn = at - 1;
    }
    // Monte Carlo's per-column simulated means/SDs are keyed BY column name,
    // so a rename must rename the keys (not the values, which are numbers).
    // Enzyme inhibition's inhibitor concentrations and dose-response-special's
    // antagonist concentrations are keyed the same way (by inhibitor/antagonist),
    // as are transform-data's per-data-set constants (by data-set name).
    for (const key of ["groupMeans", "groupSds", "inhibitorConcentrations", "antagonistConcentrations", "constants"] as const) {
      const map = (params as Record<string, unknown>)[key];
      if (map && typeof map === "object" && !Array.isArray(map)) {
        (params as Record<string, unknown>)[key] = Object.fromEntries(
          Object.entries(map as Record<string, number>).map(([name, v]) => [to(name), v]),
        );
      }
    }
    // Select-transform names its variables inside nested objects — each
    // transform's source column, the row filter's variable, and both sides
    // of the column filter — so a rename must reach inside them (a rename
    // that only touches the top level leaves the analysis pointing at the
    // old column, which no longer exists).
    const transforms = (params as { transforms?: { variable?: string }[] }).transforms;
    if (transforms) {
      (params as { transforms?: { variable?: string }[] }).transforms = transforms.map((t) =>
        t.variable !== undefined ? { ...t, variable: to(t.variable) } : t,
      );
    }
    const rowFilter = (params as { rowFilter?: { variable?: string } }).rowFilter;
    if (rowFilter?.variable !== undefined) {
      (params as { rowFilter?: { variable?: string } }).rowFilter = { ...rowFilter, variable: to(rowFilter.variable) };
    }
    const columnFilter = (params as { columnFilter?: { variable?: string; otherVariable?: string } }).columnFilter;
    if (columnFilter) {
      (params as { columnFilter?: { variable?: string; otherVariable?: string } }).columnFilter = {
        ...columnFilter,
        ...(columnFilter.variable !== undefined ? { variable: to(columnFilter.variable) } : {}),
        ...(columnFilter.otherVariable !== undefined ? { otherVariable: to(columnFilter.otherVariable) } : {}),
      };
    }
    return { ...node, analysisParams: params };
  }
  if (node.graphOptions) {
    const options = withNames<GraphOptions>(node.graphOptions, OPTION_NAMES);
    options.sigPairs = options.sigPairs?.map(renamePair);
    if (options.sigShifts)
      options.sigShifts = Object.fromEntries(Object.entries(options.sigShifts).map(([k, v]) => [renamePair(k), v]));
    if (options.series) options.series = Object.fromEntries(Object.entries(options.series).map(([k, v]) => [to(k), v]));
    // A reference line's band names its group (seq 947): it follows a
    // rename like the series and sets do, or the band silently stops
    // resolving the moment its group is renamed (sweep 139).
    if (options.refLines)
      options.refLines = options.refLines.map((line) =>
        line.band?.group && to(line.band.group) !== line.band.group
          ? { ...line, band: { ...line.band, group: to(line.band.group) } }
          : line,
      );
    if (options.points) options.points = movePoints(options.points, to, rows, columns);
    return { ...node, graphOptions: options };
  }
  return node;
}

/** Point styles under their new keys: a renamed column, or a grouped table's column
 *  in a renamed group ("A:Y1" when A is renamed), whichever the table has (a column of
 *  another table may hold ":" too: "Dose: 5"), and a moved row. Those of a deleted row
 *  or column go. A key with no column names a whole row (a volcano's gene). */
function movePoints<T>(
  points: Record<string, T>,
  to: (name: string) => string,
  rows: ((row: number) => number | null) | undefined,
  columns: string[],
) {
  const moved: Record<string, T> = {};
  for (const [key, style] of Object.entries(points)) {
    const { column, row } = parsePointKey(key);
    const group = seriesKeyOf(column);
    // An XY table's column given replicates becomes their first ("Y1" → "Y1:Y1"), and back.
    const name =
      column === ""
        ? ""
        : [
            to(column),
            to(group) + column.slice(group.length),
            `${to(column)}:Y1`,
            ...(column === `${group}:Y1` ? [to(group)] : []),
          ].find((n) => columns.includes(n));
    const at = rows ? rows(row) : row;
    if (at !== null && name !== undefined) moved[pointKeyOf(name, at)] = style;
  }
  return Object.keys(moved).length ? moved : undefined;
}
