// Incremental table reads (2.0.40 perf lane D): the shared diff between a
// table version and the recent version it was edited from, so the dataset
// reader, the decimal-comma scan and the variable-type refresh can each
// redo only the columns/cells that actually changed instead of re-parsing
// or re-scanning every cell on every edit (see
// titer-perf-profile-2026-12-13 §2).
//
// How it works: edits build a new TableData that shares the unchanged row
// arrays with the version before it (writeBlock/fillRange/recomputeCalculated
// all keep untouched rows by reference). A small registry remembers the
// most recently processed table versions; a consumer asks for the diff
// against the best-matching recent version (same columns, same row count,
// most shared row arrays) and gets the exact set of changed cells, proven
// cell by cell. Reuse is only ever of values proven identical, so an
// incremental read returns exactly what a full read would — anything the
// diff cannot prove (a reshaped table, a wholesale paste) falls back to
// the full path in the consumer.
//
// Retention is explicit and capped: the registry holds strong references
// to at most RECENT_TABLE_VERSIONS_MAX versions and at most
// RECENT_TABLE_CELLS_MAX cells in total (the newest version is always
// kept, so the next edit of a huge table still diffs against it). The
// store additionally forgets versions that fall out of the undo window
// (see evictStaleTableCaches in use-project-store.tsx), so undo history
// cannot pin stale derived datasets through this registry either.
import type { TableData } from "../store/types";

/** Most table versions the diff registry remembers at once. */
export const RECENT_TABLE_VERSIONS_MAX = 12;
/** Most cells (rows × columns, summed over remembered versions) the
 *  registry retains. The newest version is kept even past the cap. */
export const RECENT_TABLE_CELLS_MAX = 4_000_000;

/** The exact cell-level difference between `prev` and a newer version of
 *  (presumably) the same table: same columns, same row count. */
export interface TableDiff {
  prev: TableData;
  /** Rows whose array identity differs (a superset of the rows holding a
   *  changed cell — a rewritten row can hold identical values). */
  changedRows: number[];
  /** Full-grid column index → rows (ascending) whose cell value differs.
   *  Column 0 is the row titles; indices past the column count appear
   *  only for hand-edited rows longer than the table is wide. */
  changedByColumn: Map<number, number[]>;
  /** Total changed cells across all columns. */
  changedCells: number;
}

// Most recently remembered first.
const recent: TableData[] = [];
const cellsOf = (data: TableData) => data.rows.length * data.columns.length;

/** Remember `data` as a diff candidate for the next edit of its table.
 *  Called by every consumer that processes a version (dataset read,
 *  comma scan, type refresh); idempotent, moves the version to the front. */
export function rememberTableVersion(data: TableData): void {
  const at = recent.indexOf(data);
  if (at === 0) return;
  if (at > 0) recent.splice(at, 1);
  recent.unshift(data);
  let cells = 0;
  for (let i = 0; i < recent.length; i++) {
    cells += cellsOf(recent[i]);
    if (i > 0 && (i >= RECENT_TABLE_VERSIONS_MAX || cells > RECENT_TABLE_CELLS_MAX)) {
      recent.length = i;
      break;
    }
  }
}

/** Drop `data` from the registry (undo-window eviction): the next edit
 *  simply diffs against another version, or reads in full. */
export function forgetTableVersion(data: TableData): void {
  const at = recent.indexOf(data);
  if (at >= 0) recent.splice(at, 1);
}

/** How many versions the registry currently holds (tests/diagnostics). */
export const recentTableVersionCount = () => recent.length;

/** Forget every remembered version: the next reads are full reads.
 *  Tests use it to pin incremental results against the full path. */
export function forgetAllTableVersions(): void {
  recent.length = 0;
}

const sameColumns = (a: TableData, b: TableData) =>
  a.columns === b.columns ||
  (a.columns.length === b.columns.length && a.columns.every((name, i) => name === b.columns[i]));

// Diff results are shared between consumers asking about the same pair
// (dataset + comma scan + type refresh on one edit), keyed weakly on both
// versions so the cache itself retains nothing.
const diffCache = new WeakMap<TableData, WeakMap<TableData, { diff: TableDiff | null }>>();

function computeDiff(prev: TableData, data: TableData): TableDiff | null {
  const changedRows: number[] = [];
  const changedByColumn = new Map<number, number[]>();
  let changedCells = 0;
  // A wholesale rewrite (paste over everything, an unrelated table of the
  // same shape) is cheaper read in full than diffed then patched: bail
  // once most cells have changed. A calculated column that moves every
  // row is one column of several, well under the bail line.
  const bail = Math.max(1024, Math.floor(data.rows.length * data.columns.length * 0.6));
  for (let r = 0; r < data.rows.length; r++) {
    const before = prev.rows[r];
    const after = data.rows[r];
    if (before === after) continue;
    changedRows.push(r);
    const width = Math.max(before.length, after.length);
    for (let c = 0; c < width; c++) {
      if ((before[c] ?? null) !== (after[c] ?? null)) {
        const rows = changedByColumn.get(c);
        if (rows) rows.push(r);
        else changedByColumn.set(c, [r]);
        if (++changedCells > bail) return null;
      }
    }
  }
  return { prev, changedRows, changedByColumn, changedCells };
}

/**
 * The diff from the best recent version of `data`'s table, or null when
 * no remembered version is a proven predecessor (same columns and row
 * count, `eligible` — the consumer's own cache/metadata conditions — and
 * not a wholesale rewrite). The candidate with the most shared row
 * arrays wins, so interleaved edits of two tables each diff against
 * their own predecessor.
 */
export function tableDiffFromRecent(data: TableData, eligible: (prev: TableData) => boolean): TableDiff | null {
  let best: TableData | null = null;
  let bestShared = -1;
  for (const prev of recent) {
    if (prev === data || prev.rows.length !== data.rows.length || !sameColumns(prev, data)) continue;
    if (!eligible(prev)) continue;
    let shared = 0;
    if (prev.rows === data.rows) shared = data.rows.length;
    else for (let r = 0; r < data.rows.length; r++) if (prev.rows[r] === data.rows[r]) shared++;
    if (shared > bestShared) {
      best = prev;
      bestShared = shared;
      // The most recent eligible version sharing nearly every row is
      // the predecessor; scanning the rest of the registry for a
      // marginally better match would cost more than the diff saves.
      // Only a poor match (an interleaved edit of another table)
      // keeps looking.
      if (shared * 10 >= data.rows.length * 9) break;
    }
  }
  if (!best) return null;
  let byPrev = diffCache.get(data);
  if (!byPrev) diffCache.set(data, (byPrev = new WeakMap()));
  const hit = byPrev.get(best);
  if (hit) return hit.diff;
  const diff = computeDiff(best, data);
  byPrev.set(best, { diff });
  return diff;
}
