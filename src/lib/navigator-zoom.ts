// Navigator/zoom helpers (Plane Round 2, lane B: seq 316/317/319/327):
// the pure decisions behind the sidebar preview, the table-onto-graph
// drop, and keyboard zoom — kept free of React/DOM so checks can pin
// them without mounting anything.
import type { ProjectNode } from "../store/types";

/** The zoom a keyboard press asks for, or null when the key is not a
 *  zoom key. "+" is the `+` key and its Shift-`=` partner; "-" likewise
 *  with `_`; "0" resets to the fit. Callers ignore presses in fields. */
export function zoomKeyAction(key: string): "in" | "out" | "reset" | null {
  if (key === "+" || key === "=") return "in";
  if (key === "-" || key === "_") return "out";
  if (key === "0") return "reset";
  return null;
}

/** A table dragged from the sidebar, as the drop decision sees it. */
export interface DraggedTable {
  tableId: string;
  tableName: string;
  tableType: string | undefined;
}

/** Whether dropping `dragged` on a graph adds it as a source table:
 *  the graph's extra sources share its primary table's type (the
 *  Format panel's picker offers exactly those), the primary itself and
 *  an existing source are refused by name. Pure, so checks pin it. */
export function graphSourceDropDecision(args: {
  dragged: DraggedTable;
  graphId: string;
  graphName: string;
  primaryTableId: string | null;
  primaryTableType: string | undefined;
  currentSourceIds: string[];
}): { ok: true } | { ok: false; reason: string } {
  const { dragged } = args;
  if (dragged.tableId === args.primaryTableId)
    return { ok: false, reason: `${dragged.tableName} is already this graph's source table.` };
  if (args.currentSourceIds.includes(dragged.tableId))
    return { ok: false, reason: `${dragged.tableName} is already a source table of ${args.graphName}.` };
  if (dragged.tableType !== args.primaryTableType)
    return {
      ok: false,
      reason: `${dragged.tableName} can't be added to ${args.graphName}: its table type differs from the graph's source table.`,
    };
  return { ok: true };
}

/** One sidebar preview card's fact lines, under the item's name: kind
 *  specifics a hover (or tooltip) can state without rendering anything.
 *  `graphLabel` is the graph type's display label, when known. */
export function sidebarPreviewLines(
  node: Pick<ProjectNode, "type" | "tableType" | "data" | "analysisType" | "graphType">,
  opts: { parentName: string | null; graphLabel?: string },
): string[] {
  const lines: string[] = [];
  if (opts.parentName) lines.push(`From ${opts.parentName}`);
  if (node.type === "table" && node.data) {
    const kind = node.tableType ? `${node.tableType} table` : "Table";
    lines.push(`${kind} · ${node.data.rows.length} rows × ${Math.max(0, node.data.columns.length - 1)} data columns`);
  } else if (node.type === "graph") {
    lines.push(opts.graphLabel ?? "Graph");
  } else if (node.type === "analysis") {
    lines.push(node.analysisType ?? "Analysis");
  } else if (node.type === "figure") {
    lines.push("Figure");
  } else if (node.type === "info") {
    lines.push("Info sheet");
  } else if (node.type === "sample") {
    lines.push("Flow sample");
  }
  return lines;
}

/** The graphs a table can be added to as a source table (seq 316,
 *  the sidebar table menu's "Add as Source to Graph" submenu): graphs
 *  whose primary table has the same type, excluding the table's own
 *  graphs and graphs that already list it as a source — the same
 *  rule the drop decision and the Format panel's picker apply. */
export function graphSourceCandidates(
  nodes: Record<string, ProjectNode>,
  tableId: string,
): ProjectNode[] {
  const self = nodes[tableId];
  if (!self) return [];
  return Object.values(nodes).filter((n) => {
    if (n.type !== "graph" || !n.parentId) return false;
    const parent = nodes[n.parentId];
    return (
      // The primary must be a table (sweep 129): an orphan graph
      // whose parent is missing/a non-table matched a legacy untyped
      // table on `undefined === undefined` tableType.
      parent?.type === "table" &&
      parent.tableType === self.tableType &&
      n.parentId !== tableId &&
      !(n.sourceTableIds ?? []).includes(tableId)
    );
  });
}

/** A one-render-per-version thumbnail cache (seq 327): the loader runs
 *  at most once per `key` while the `refs` objects stay identical —
 *  the store replaces a node object on every edit, so a changed ref
 *  means the picture is stale and the loader runs again, once. A
 *  failed load is not cached: the next hover retries.
 *  The loader hands back an object URL; `revoke` frees one. A
 *  superseded URL is revoked exactly once when its replacement lands,
 *  `evict` revokes a key's current URL, and `dispose` revokes every
 *  survivor (a load still in flight at dispose has its URL revoked
 *  when it lands and is never cached), so edited-away thumbnails do
 *  not leak for the sidebar's lifetime. */
export function createThumbnailCache(
  load: (key: string) => Promise<string>,
  revoke: (url: string) => void = (url) => {
    if (typeof URL !== "undefined" && "revokeObjectURL" in URL) URL.revokeObjectURL(url);
  },
) {
  const entries = new Map<string, { refs: unknown[]; url: string }>();
  const pending = new Map<string, { refs: unknown[]; promise: Promise<string> }>();
  const generations = new Map<string, number>();
  let disposed = false;
  const sameRefs = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((r, i) => r === b[i]);
  const generationOf = (key: string) => generations.get(key) ?? 0;
  const cache = {
    get(key: string, refs: unknown[]): Promise<string> {
      const hit = entries.get(key);
      if (hit && sameRefs(hit.refs, refs)) return Promise.resolve(hit.url);
      const running = pending.get(key);
      if (running) {
        if (sameRefs(running.refs, refs)) return running.promise;
        // Sweep 129 L2: refs moved under an in-flight load — chain a
        // fresh load behind it instead of handing back the stale
        // picture (which then cached under the old refs). An evict
        // or dispose meanwhile cancels the chain rather than
        // resurrecting a dead graph's render.
        const generation = generationOf(key);
        return running.promise
          .catch(() => undefined)
          .then(() => {
            if (disposed || generationOf(key) !== generation) throw new Error("thumbnail evicted");
            return cache.get(key, refs);
          });
      }
      const generation = generationOf(key);
      const self: { promise: Promise<string> | null } = { promise: null };
      const promise = load(key)
        .then((url) => {
          if (disposed || generationOf(key) !== generation) {
            // Evicted/disposed mid-load (sweep 129): the URL is
            // revoked as it lands, so never hand it out — resolving
            // with it displayed a broken image. Reject instead; the
            // sidebar's catch leaves the card's facts standing.
            // (Stale-refs pending loads are the store-ui lane's facet.)
            revoke(url);
            throw new Error(`thumbnail for "${key}" was evicted while loading`);
          }
          const prev = entries.get(key);
          entries.set(key, { refs, url });
          if (prev && prev.url !== url) revoke(prev.url);
          return url;
        })
        .finally(() => {
          if (pending.get(key)?.promise === self.promise) pending.delete(key);
        });
      self.promise = promise;
      pending.set(key, { refs, promise });
      return promise;
    },
    /** Free one key's cached URL. True when an entry was evicted. A
     *  load in flight for the key lands revoked and uncached. */
    evict(key: string): boolean {
      generations.set(key, generationOf(key) + 1);
      pending.delete(key);
      const hit = entries.get(key);
      if (!hit) return false;
      entries.delete(key);
      revoke(hit.url);
      return true;
    },
    /** The cached keys (0 or 1 entry per graph id), plus keys whose
     *  load is still in flight — the sidebar's prune evicts by this
     *  list, and a graph deleted mid-render must be evicted too or
     *  its URL lands cached for a dead graph (sweep 129 L2). */
    keys(): string[] {
      return [...new Set([...entries.keys(), ...pending.keys()])];
    },
    /** Revoke every cached URL and refuse further caching. Idempotent. */
    dispose(): void {
      if (disposed) return;
      disposed = true;
      for (const { url } of entries.values()) revoke(url);
      entries.clear();
    },
    /** How many thumbnails are cached (0 or 1 per graph id). */
    get size(): number {
      return entries.size;
    },
  };
  return cache;
}
