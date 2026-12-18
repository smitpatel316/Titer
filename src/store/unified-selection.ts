// The one data selection shared by the table grid and the graph views
// (seq 953): rows picked in a table are the rows whose points ring on
// its graphs, and points picked on a graph light the same rows in its
// table. Before this, each surface owned a private selection — the
// grid's cell range, the graph's point keys — and picking in one was
// invisible in the other.
//
// The shared currency is table rows. A graph selection also keeps its
// precise point keys (`column#row`, see lib/columns pointKeyOf) for the
// styling actions; a table selection carries rows only, and a graph
// reflecting it rings every drawn point in those rows.
//
// Scope: a selection belongs to one document (project tab) and one
// table. Readers must check `selectionAppliesTo` — a selection scoped
// to another tab or table is stale and applies nowhere, so switching
// documents can never act on the previous document's rows. Escape in
// either surface clears it (`clearUnifiedSelection`).
//
// View-only: never saved, never undone — like the point selection it
// replaces (store/selected-text.ts is the text-element counterpart).
// Analyses have no per-point selection surface (they read their whole
// parent table), so they are not readers yet.
import * as React from "react";
import { parsePointKey } from "../lib/columns";

export interface UnifiedScope {
  tabId: string | null;
  tableId: string | null;
  graphId: string | null;
}

export type UnifiedOrigin = "table" | "graph";

export interface UnifiedSelection {
  scope: UnifiedScope | null;
  origin: UnifiedOrigin | null;
  /** Table row indices (0-based, data rows). */
  rows: ReadonlySet<number>;
  /** Precise graph point keys; empty for a table-origin selection. */
  pointKeys: ReadonlySet<string>;
}

const EMPTY: ReadonlySet<number> = new Set();
const EMPTY_KEYS: ReadonlySet<string> = new Set();

let state: UnifiedSelection = { scope: null, origin: null, rows: EMPTY, pointKeys: EMPTY_KEYS };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

const sameSet = (a: ReadonlySet<unknown>, b: ReadonlySet<unknown>) =>
  a.size === b.size && [...a].every((v) => b.has(v));

const sameScope = (a: UnifiedScope | null, b: UnifiedScope | null) =>
  a?.tabId === b?.tabId && a?.tableId === b?.tableId && a?.graphId === b?.graphId;

/** The table rows a set of point keys falls on. Keys without a numeric
 *  row suffix (not a point key) contribute nothing. */
export function rowsOfKeys(keys: Iterable<string>): Set<number> {
  const rows = new Set<number>();
  for (const key of keys) {
    const { row } = parsePointKey(key);
    if (Number.isInteger(row) && row >= 0) rows.add(row);
  }
  return rows;
}

/** The point keys falling on `rows`. */
export function keysInRows(keys: Iterable<string>, rows: ReadonlySet<number>): Set<string> {
  const out = new Set<string>();
  for (const key of keys) if (rows.has(parsePointKey(key).row)) out.add(key);
  return out;
}

/** Whether `sel` belongs to this document + table. A selection from
 *  another tab (document switch) or another table is stale: it applies
 *  nowhere, so no surface can act on it. */
export function selectionAppliesTo(
  sel: UnifiedSelection,
  tabId: string | null,
  tableId: string | null,
): boolean {
  return (
    sel.origin !== null &&
    sel.scope !== null &&
    sel.scope.tabId === tabId &&
    sel.scope.tableId === tableId &&
    sel.rows.size > 0
  );
}

export function getUnifiedSelection(): UnifiedSelection {
  return state;
}

/** Publish a table range's rows (the grid's selected row span). */
export function setUnifiedFromTable(scope: UnifiedScope, rows: Iterable<number>) {
  const next = new Set(rows);
  if (state.origin === "table" && sameScope(state.scope, scope) && sameSet(state.rows, next)) return;
  state = { scope, origin: "table", rows: next, pointKeys: EMPTY_KEYS };
  emit();
}

/** Publish a graph's picked points. An empty pick clears a graph-origin
 *  selection from the same graph (its rows are gone with the points). */
export function setUnifiedFromGraph(scope: UnifiedScope, keys: Iterable<string>) {
  const next = new Set(keys);
  if (next.size === 0) {
    // Same graph id in another tab/table (a duplicated project keeps
    // node ids) is a different selection — only the exact scope that
    // published may clear it (sweep 140).
    if (state.origin === "graph" && sameScope(state.scope, scope)) clearUnifiedSelection();
    return;
  }
  const rows = rowsOfKeys(next);
  if (
    state.origin === "graph" &&
    sameScope(state.scope, scope) &&
    sameSet(state.pointKeys, next) &&
    sameSet(state.rows, rows)
  )
    return;
  state = { scope, origin: "graph", rows, pointKeys: next };
  emit();
}

/** Escape semantics, shared: no surface keeps a selection. */
export function clearUnifiedSelection() {
  if (state.origin === null) return;
  state = { scope: null, origin: null, rows: EMPTY, pointKeys: EMPTY_KEYS };
  emit();
}

/** The shared selection, for the grid and the graph views. */
export function useUnifiedSelection(): UnifiedSelection {
  return React.useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => {
        listeners.delete(onChange);
      };
    },
    () => state,
  );
}
