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

/** A one-render-per-version thumbnail cache (seq 327): the loader runs
 *  at most once per `key` while the `refs` objects stay identical —
 *  the store replaces a node object on every edit, so a changed ref
 *  means the picture is stale and the loader runs again, once. A
 *  failed load is not cached: the next hover retries. */
export function createThumbnailCache(load: (key: string) => Promise<string>) {
  const entries = new Map<string, { refs: unknown[]; url: string }>();
  const pending = new Map<string, Promise<string>>();
  const sameRefs = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((r, i) => r === b[i]);
  return {
    get(key: string, refs: unknown[]): Promise<string> {
      const hit = entries.get(key);
      if (hit && sameRefs(hit.refs, refs)) return Promise.resolve(hit.url);
      const running = pending.get(key);
      if (running) return running;
      const promise = load(key)
        .then((url) => {
          entries.set(key, { refs, url });
          return url;
        })
        .finally(() => {
          pending.delete(key);
        });
      pending.set(key, promise);
      return promise;
    },
    /** How many thumbnails are cached (0 or 1 per graph id). */
    get size(): number {
      return entries.size;
    },
  };
}
