// Async project diff & selective node merge (Roadmap C8-2 Phase 1).
//
// Zero-infrastructure collaboration foundation complementing `project-merge.ts`:
// compare two `.hlx` snapshots at node and cell granularity, let the user
// accept or reject individual nodes, and produce an undo snapshot. Never
// mutates `base` or `incoming`.
// GraphOptions fields naming an analysis by id — mirrors
// GRAPH_ANALYSIS_ID_KEYS in lib/template.ts (not imported: template
// pulls the views layer into this pure module).
const GRAPH_ANALYSIS_ID_KEYS = [
  "sigAnalysisId", "regAnalysisId", "regAnalysisId2", "demingAnalysisId",
  "coxAnalysisId", "ttestAnalysisId", "poissonAnalysisId",
  "multiLogisticAnalysisId", "mlrAnalysisId", "smoothAnalysisId",
  "pcaAnalysisId", "kmeansAnalysisId", "hclustAnalysisId", "monteCarloAnalysisId",
] as const;
import type { ProjectNode, TableFolder } from "../store/types";

export const MAX_CELL_DIFFS_PER_TABLE = 5000;

export interface ProjectDiffInput {
  nodes: Record<string, ProjectNode>;
  rootOrder: string[];
  childOrder: Record<string, string[]>;
  /** Table folders (sweep 175 C15): carried so merged tables never
   *  keep a folderId pointing at a folder the merge didn't bring. */
  tableFolders?: TableFolder[];
}

/** The reserved decision key that accepts/rejects an order-only
 *  change (sweep 175 C15): without it, a diff whose only change is
 *  node order was reportable but unapplyable. */
export const ORDER_DECISION_ID = "__order__";

/** The reserved decision key that accepts/rejects folder-only changes
 *  (added/removed/renamed table folders, E9). Without it, folder
 *  additions ride only on an accepted node referencing the folder. */
export const FOLDER_DECISION_ID = "__folders__";

export interface CellDiff {
  row: number;
  col: number;
  columnName: string;
  before: string | null;
  after: string | null;
}

export type NodeDiffKind = "added" | "removed" | "modified" | "unchanged";

export interface NodeDiff {
  id: string;
  kind: NodeDiffKind;
  nodeType: string;
  name: string;
  renamedFrom?: string;
  cellDiffs?: CellDiff[];
  truncatedCells?: number;
  addedColumns?: string[];
  removedColumns?: string[];
  changedKeys?: string[];
  noteChanges?: number;
}

export interface ProjectDiffReport {
  nodes: NodeDiff[];
  /** rootOrder/childOrder sequence changed for nodes present on both sides. */
  orderChanged: boolean;
  /** Table-folder changes by folder id (E9); absent when none. */
  folderChanges?: { added: string[]; removed: string[]; modified: string[] };
  summary: {
    added: number;
    removed: number;
    modified: number;
    unchanged: number;
  };
}

export type SelectiveMergeDecision = Record<string, "accept" | "reject">;

export interface SelectiveMergeResult {
  merged: ProjectDiffInput;
  appliedIds: string[];
  rejectedIds: string[];
  /** Nodes whose parent was absent after the merge, reparented to the root
   *  (visibly, never left dangling/invisible). */
  reparentedIds: string[];
  /** References dropped because their target was not in the merged
   *  project (sourceTableIds, figure panels, analysis links…), as
   *  "nodeId:refId" strings (sweep 175 D12). */
  droppedRefs: string[];
  previousSnapshot: ProjectDiffInput;
}

// structuredClone, not JSON: undefined/Set/Map survive, BigInt and circular
// structures clone instead of throwing or silently dropping (sweep 173 B19).
const clone = <T>(v: T): T => structuredClone(v);

/** Deep equality insensitive to object key order; NaN equals NaN, Infinity
 *  does not equal null, and an undefined-valued key differs from an absent
 *  one — all cases JSON.stringify comparison got wrong (sweep 173 B18).
 *  Date/RegExp compare by value, Set/Map members match deeply, and
 *  circular structures terminate instead of overflowing (sweep 175 D11:
 *  two different Dates/RegExps compared equal as empty objects, deep
 *  Set/Map members compared unequal by identity). */
export function stableEq(a: unknown, b: unknown): boolean {
  return eq(a, b, new WeakMap());
}

function eq(a: unknown, b: unknown, seen: WeakMap<object, WeakSet<object>>): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (typeof a !== "object") return false;
  const ao = a as object;
  const bo = b as object;
  // Coinductive circular handling: a pair already being compared is
  // assumed equal unless a difference is found on the way around.
  let partners = seen.get(ao);
  if (partners?.has(bo)) return true;
  if (!partners) {
    partners = new WeakSet();
    seen.set(ao, partners);
  }
  partners.add(bo);
  if (a instanceof Date || b instanceof Date)
    return a instanceof Date && b instanceof Date && Object.is(a.getTime(), b.getTime());
  if (a instanceof RegExp || b instanceof RegExp)
    return a instanceof RegExp && b instanceof RegExp && a.source === b.source && a.flags === b.flags;
  if (a instanceof Set || b instanceof Set) {
    if (!(a instanceof Set) || !(b instanceof Set) || a.size !== b.size) return false;
    const unmatched = [...b];
    outer: for (const v of a) {
      for (let i = 0; i < unmatched.length; i++) {
        if (eq(v, unmatched[i], seen)) {
          unmatched.splice(i, 1);
          continue outer;
        }
      }
      return false;
    }
    return true;
  }
  if (a instanceof Map || b instanceof Map) {
    if (!(a instanceof Map) || !(b instanceof Map) || a.size !== b.size) return false;
    const unmatched = [...b.entries()];
    outer: for (const [k, v] of a) {
      for (let i = 0; i < unmatched.length; i++) {
        if (eq(k, unmatched[i]![0], seen) && eq(v, unmatched[i]![1], seen)) {
          unmatched.splice(i, 1);
          continue outer;
        }
      }
      return false;
    }
    return true;
  }
  if (ArrayBuffer.isView(a) || ArrayBuffer.isView(b)) {
    if (!ArrayBuffer.isView(a) || !ArrayBuffer.isView(b)) return false;
    const av = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    const bv = new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
    return av.length === bv.length && av.every((v, i) => v === bv[i]);
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((v, i) => eq(v, (b as unknown[])[i], seen))
    );
  }
  const aRec = a as Record<string, unknown>;
  const bRec = b as Record<string, unknown>;
  const aKeys = Object.keys(aRec);
  const bKeys = Object.keys(bRec);
  return (
    aKeys.length === bKeys.length &&
    aKeys.every((k) => Object.prototype.hasOwnProperty.call(bRec, k) && eq(aRec[k], bRec[k], seen))
  );
}

const IGNORED_META_KEYS = new Set(["id", "name", "data", "floatingNotes"]);

function diffFloatingNotes(beforeNode: ProjectNode, afterNode: ProjectNode): number {
  const bNotes = ((beforeNode as { floatingNotes?: unknown[] }).floatingNotes ?? []) as { id?: string }[];
  const aNotes = ((afterNode as { floatingNotes?: unknown[] }).floatingNotes ?? []) as { id?: string }[];
  const bMap = new Map(bNotes.map((n, i) => [n.id ?? String(i), n]));
  const aMap = new Map(aNotes.map((n, i) => [n.id ?? String(i), n]));
  let changes = 0;
  for (const [k, v] of aMap) {
    if (!bMap.has(k) || !stableEq(bMap.get(k), v)) changes++;
  }
  for (const k of bMap.keys()) {
    if (!aMap.has(k)) changes++;
  }
  return changes;
}

function diffTableData(
  beforeNode: ProjectNode,
  afterNode: ProjectNode,
): Pick<NodeDiff, "cellDiffs" | "truncatedCells" | "addedColumns" | "removedColumns"> & {
  dataChangedKeys: string[];
} {
  const bCols = beforeNode.data?.columns ?? [];
  const aCols = afterNode.data?.columns ?? [];
  // Multiset difference: adding a second column with an existing name (or
  // removing one of two) is a change a Set comparison missed (B18).
  const multisetDiff = (from: string[], against: string[]): string[] => {
    const counts = new Map<string, number>();
    for (const c of against) counts.set(c, (counts.get(c) ?? 0) + 1);
    const out: string[] = [];
    for (const c of from) {
      const left = counts.get(c) ?? 0;
      if (left > 0) counts.set(c, left - 1);
      else out.push(c);
    }
    return out;
  };
  const addedColumns = multisetDiff(aCols, bCols);
  const removedColumns = multisetDiff(bCols, aCols);

  // Every other TableData field — groups/replicates/subgroups, exclusions,
  // cell formulas, summary format… — diffed by name (B18).
  const dataChangedKeys: string[] = [];
  const bData = (beforeNode.data ?? {}) as unknown as Record<string, unknown>;
  const aData = (afterNode.data ?? {}) as unknown as Record<string, unknown>;
  for (const k of [...new Set([...Object.keys(bData), ...Object.keys(aData)])].sort()) {
    if (k === "rows") continue;
    if (k === "columns") {
      if (!stableEq(bCols, aCols) && addedColumns.length === 0 && removedColumns.length === 0)
        dataChangedKeys.push("data.columns (reordered)");
      continue;
    }
    if (!stableEq(bData[k], aData[k])) dataChangedKeys.push(`data.${k}`);
  }

  const bRows = beforeNode.data?.rows ?? [];
  const aRows = afterNode.data?.rows ?? [];
  const maxRows = Math.max(bRows.length, aRows.length);
  // A trailing empty/null row added or removed, and ragged row-length
  // changes, are changes even though every cell compares null (D11).
  if (bRows.length !== aRows.length) dataChangedKeys.push("data.rows (row count)");
  else if (bRows.some((r, i) => r.length !== aRows[i]!.length))
    dataChangedKeys.push("data.rows (row lengths)");
  // Ragged rows: cells past the column list still diff (B18). Loop, not
  // Math.max(...rows): spreading 200k rows throws RangeError (D11).
  let maxCols = Math.max(bCols.length, aCols.length);
  for (const r of bRows) if (r.length > maxCols) maxCols = r.length;
  for (const r of aRows) if (r.length > maxCols) maxCols = r.length;

  const cellDiffs: CellDiff[] = [];
  let truncatedCells = 0;
  for (let r = 0; r < maxRows; r++) {
    const br = bRows[r] ?? [];
    const ar = aRows[r] ?? [];
    for (let c = 0; c < maxCols; c++) {
      const bv = br[c] ?? null;
      const av = ar[c] ?? null;
      if (bv !== av) {
        if (cellDiffs.length < MAX_CELL_DIFFS_PER_TABLE) {
          cellDiffs.push({
            row: r,
            col: c,
            columnName: aCols[c] ?? bCols[c] ?? `Col ${c + 1}`,
            before: bv,
            after: av,
          });
        } else {
          truncatedCells++;
        }
      }
    }
  }

  return {
    ...(cellDiffs.length > 0 ? { cellDiffs } : {}),
    ...(truncatedCells > 0 ? { truncatedCells } : {}),
    ...(addedColumns.length > 0 ? { addedColumns } : {}),
    ...(removedColumns.length > 0 ? { removedColumns } : {}),
    dataChangedKeys,
  };
}

/** Diff two project snapshots deterministically at node and cell granularity. */
export function diffProjects(base: ProjectDiffInput, incoming: ProjectDiffInput): ProjectDiffReport {
  const allIds = Array.from(new Set([...Object.keys(base.nodes), ...Object.keys(incoming.nodes)])).sort();
  const nodes: NodeDiff[] = [];
  let added = 0;
  let removed = 0;
  let modified = 0;
  let unchanged = 0;

  for (const id of allIds) {
    const b = base.nodes[id];
    const a = incoming.nodes[id];
    if (!b && a) {
      added++;
      nodes.push({ id, kind: "added", nodeType: a.type, name: a.name });
      continue;
    }
    if (b && !a) {
      removed++;
      nodes.push({ id, kind: "removed", nodeType: b.type, name: b.name });
      continue;
    }
    if (!b || !a) continue;

    // Rename detection by inequality, not truthiness: renaming to or from
    // "" is still a rename (sweep 173 B18).
    const renamed = b.name !== a.name;
    const { dataChangedKeys, ...tableDiff } =
      b.data !== undefined || a.data !== undefined
        ? diffTableData(b, a)
        : { dataChangedKeys: [] as string[] };
    const noteChanges = diffFloatingNotes(b, a);

    const bRec = b as unknown as Record<string, unknown>;
    const aRec = a as unknown as Record<string, unknown>;
    const keySet = new Set([...Object.keys(bRec), ...Object.keys(aRec)]);
    const changedKeys: string[] = [...dataChangedKeys];
    for (const k of [...keySet].sort()) {
      if (IGNORED_META_KEYS.has(k)) continue;
      // "type" is diffed like any other key: a node that changed kind is
      // modified, never invisible.
      if (!stableEq(bRec[k], aRec[k])) changedKeys.push(k);
    }

    const isMod =
      renamed ||
      Boolean(tableDiff.cellDiffs?.length) ||
      Boolean(tableDiff.truncatedCells) ||
      Boolean(tableDiff.addedColumns?.length) ||
      Boolean(tableDiff.removedColumns?.length) ||
      changedKeys.length > 0 ||
      noteChanges > 0;

    if (isMod) {
      modified++;
      nodes.push({
        id,
        kind: "modified",
        nodeType: a.type,
        name: a.name,
        ...(renamed ? { renamedFrom: b.name } : {}),
        ...tableDiff,
        ...(changedKeys.length > 0 ? { changedKeys } : {}),
        ...(noteChanges > 0 ? { noteChanges } : {}),
      });
    } else {
      unchanged++;
      nodes.push({ id, kind: "unchanged", nodeType: a.type, name: a.name });
    }
  }

  const common = new Set(
    Object.keys(base.nodes).filter((id) => id in incoming.nodes),
  );
  const seq = (order: string[]) => order.filter((id) => common.has(id));
  const orderChanged =
    !stableEq(seq(base.rootOrder), seq(incoming.rootOrder)) ||
    [...common].some(
      (id) => !stableEq(seq(base.childOrder[id] ?? []), seq(incoming.childOrder[id] ?? [])),
    );

  // Folder-only changes were invisible in the report (E9).
  const baseFolders = new Map((base.tableFolders ?? []).map((fld) => [fld.id, fld]));
  const incomingFolders = new Map((incoming.tableFolders ?? []).map((fld) => [fld.id, fld]));
  const folderChanges = {
    added: [...incomingFolders.keys()].filter((id) => !baseFolders.has(id)).sort(),
    removed: [...baseFolders.keys()].filter((id) => !incomingFolders.has(id)).sort(),
    modified: [...incomingFolders.keys()]
      .filter((id) => baseFolders.has(id) && !stableEq(baseFolders.get(id), incomingFolders.get(id)))
      .sort(),
  };
  const hasFolderChanges =
    folderChanges.added.length > 0 || folderChanges.removed.length > 0 || folderChanges.modified.length > 0;

  return {
    nodes,
    orderChanged,
    ...(hasFolderChanges ? { folderChanges } : {}),
    summary: { added, removed, modified, unchanged },
  };
}

function removeFromOrders(state: ProjectDiffInput, id: string): void {
  state.rootOrder = state.rootOrder.filter((x) => x !== id);
  delete state.childOrder[id];
  for (const parentId of Object.keys(state.childOrder)) {
    state.childOrder[parentId] = (state.childOrder[parentId] ?? []).filter((x) => x !== id);
  }
}

function insertIntoOrders(
  state: ProjectDiffInput,
  node: ProjectNode,
  incoming?: ProjectDiffInput,
): void {
  const parentId = node.parentId ?? null;
  const underParent = Boolean(parentId && state.nodes[parentId]);
  const list = underParent ? (state.childOrder[parentId!] ?? []) : state.rootOrder;
  if (list.includes(node.id)) return;
  // Preserve the incoming position relative to siblings already present,
  // instead of always appending at the end (sweep 173 B19).
  const incomingList = incoming
    ? underParent
      ? (incoming.childOrder[parentId!] ?? [])
      : incoming.rootOrder
    : [];
  const at = incomingList.indexOf(node.id);
  let insertAt = list.length;
  if (at >= 0) {
    for (let i = at - 1; i >= 0; i--) {
      const prev = list.indexOf(incomingList[i]!);
      if (prev >= 0) {
        insertAt = prev + 1;
        break;
      }
    }
    if (insertAt === list.length) {
      for (let i = at + 1; i < incomingList.length; i++) {
        const next = list.indexOf(incomingList[i]!);
        if (next >= 0) {
          insertAt = next;
          break;
        }
      }
    }
  }
  const nextList = [...list.slice(0, insertAt), node.id, ...list.slice(insertAt)];
  if (underParent) state.childOrder[parentId!] = nextList;
  else state.rootOrder = nextList;
}

/** Selectively apply accepted diff decisions onto a deep copy of `base`. */
export function applySelectiveMerge(
  base: ProjectDiffInput,
  incoming: ProjectDiffInput,
  decisions: SelectiveMergeDecision,
): SelectiveMergeResult {
  const previousSnapshot = clone(base);
  const merged = clone(base);
  const report = diffProjects(base, incoming);
  const appliedIds: string[] = [];
  const rejectedIds: string[] = [];

  for (const diff of report.nodes) {
    if (diff.kind === "unchanged") continue;
    const choice = decisions[diff.id] ?? "reject";
    if (choice !== "accept") {
      rejectedIds.push(diff.id);
      continue;
    }

    appliedIds.push(diff.id);
    if (diff.kind === "added") {
      const node = clone(incoming.nodes[diff.id]!);
      merged.nodes[diff.id] = node;
      insertIntoOrders(merged, node, incoming);
    } else if (diff.kind === "removed") {
      delete merged.nodes[diff.id];
      removeFromOrders(merged, diff.id);
    } else if (diff.kind === "modified") {
      const node = clone(incoming.nodes[diff.id]!);
      const oldParent = merged.nodes[diff.id]?.parentId ?? null;
      const newParent = node.parentId ?? null;
      merged.nodes[diff.id] = node;
      if (oldParent !== newParent) {
        removeFromOrders(merged, diff.id);
        insertIntoOrders(merged, node, incoming);
      }
    }
  }

  // Orphan repair (sweep 173 B19): a kept child of a removed/rejected
  // parent used to dangle — invisible in the outline, or stranded in
  // rootOrder with a parentId pointing nowhere. Reparent to the root
  // visibly and report it. Orders are also scrubbed of missing ids, and
  // every surviving node is guaranteed a place in some order list.
  const reparentedIds: string[] = [];
  for (const node of Object.values(merged.nodes)) {
    if (node.parentId && !merged.nodes[node.parentId]) {
      node.parentId = null;
      reparentedIds.push(node.id);
    }
  }
  // Duplicate order entries (a node twice in one list, or in root AND
  // a child list) survived the merge (sweep 175 D12): dedupe, and a
  // node with a surviving parent lives only in that parent's list.
  const dedupe = (ids: string[]): string[] => [...new Set(ids)];
  merged.rootOrder = dedupe(merged.rootOrder).filter(
    (id) => merged.nodes[id] && !merged.nodes[id]!.parentId,
  );
  for (const parentId of Object.keys(merged.childOrder)) {
    if (!merged.nodes[parentId]) {
      delete merged.childOrder[parentId];
    } else {
      merged.childOrder[parentId] = dedupe(merged.childOrder[parentId] ?? []).filter(
        (id) => merged.nodes[id] && merged.nodes[id]!.parentId === parentId,
      );
    }
  }
  // Sweep 175 C15: an accepted order change reorders the surviving
  // nodes to the incoming sequence (nodes only on one side keep
  // their relative place via insertIntoOrders below).
  if (report.orderChanged && decisions[ORDER_DECISION_ID] === "accept") {
    const reorder = (current: string[], incomingOrder: string[]) => {
      const rank = new Map(incomingOrder.map((id, i) => [id, i]));
      return [...current].sort(
        (a, b) => (rank.get(a) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b) ?? Number.MAX_SAFE_INTEGER),
      );
    };
    merged.rootOrder = reorder(merged.rootOrder, incoming.rootOrder);
    for (const parentId of Object.keys(merged.childOrder)) {
      merged.childOrder[parentId] = reorder(
        merged.childOrder[parentId] ?? [],
        incoming.childOrder[parentId] ?? [],
      );
    }
    appliedIds.push(ORDER_DECISION_ID);
  } else if (report.orderChanged) {
    rejectedIds.push(ORDER_DECISION_ID);
  }
  for (const node of Object.values(merged.nodes)) {
    insertIntoOrders(merged, node, incoming);
  }
  // Folders (E9): an incoming folder joins only when an accepted node
  // references it (an all-reject merge is identity — empty incoming
  // folders used to appear), or when the folder decision itself is
  // accepted, in which case incoming folders win wholesale including
  // deletions/renames. Then scrub any folderId that still dangles.
  const acceptedFolderIds = new Set(
    appliedIds
      .map((id) => merged.nodes[id]?.folderId)
      .filter((id): id is string => Boolean(id)),
  );
  const foldersAccepted = decisions[FOLDER_DECISION_ID] === "accept";
  if (report.folderChanges) {
    if (foldersAccepted) appliedIds.push(FOLDER_DECISION_ID);
    else rejectedIds.push(FOLDER_DECISION_ID);
  }
  const folderById = new Map<string, TableFolder>();
  if (foldersAccepted) {
    for (const folder of incoming.tableFolders ?? []) folderById.set(folder.id, clone(folder));
  } else {
    for (const folder of base.tableFolders ?? []) folderById.set(folder.id, clone(folder));
    for (const folder of incoming.tableFolders ?? []) {
      if (acceptedFolderIds.has(folder.id)) folderById.set(folder.id, clone(folder));
    }
  }
  if (base.tableFolders === undefined && folderById.size === 0) delete merged.tableFolders;
  else merged.tableFolders = [...folderById.values()];
  for (const node of Object.values(merged.nodes)) {
    if (node.folderId && !folderById.has(node.folderId)) delete node.folderId;
  }

  // Dangling references (D12): a kept graph/figure/analysis pointing
  // at a table/graph/analysis that was not taken. Drop the reference,
  // never leave it pointing nowhere, and report each drop.
  const droppedRefs: string[] = [];
  const drop = (nodeId: string, refId: string) => droppedRefs.push(`${nodeId}:${refId}`);
  // Refs are kind-checked, not just existence-checked (E10): a
  // sourceTableId naming a graph is as dangling as a missing id.
  const isKind = (id: string, ...types: string[]): boolean =>
    merged.nodes[id] !== undefined && types.includes(merged.nodes[id]!.type);
  for (const node of Object.values(merged.nodes)) {
    if (node.sourceTableIds) {
      const kept = node.sourceTableIds.filter((id) => {
        if (isKind(id, "table")) return true;
        drop(node.id, id);
        return false;
      });
      if (kept.length) node.sourceTableIds = [...new Set(kept)];
      else delete node.sourceTableIds;
    }
    if (node.panels) {
      node.panels = node.panels.filter((panel) => {
        // Free-placement graph reference (E10): scrub it when its
        // target is gone or not a graph, keep the panel itself.
        if (panel.graph && !isKind(panel.graph, "graph")) {
          drop(node.id, panel.graph);
          delete panel.graph;
        }
        if (panel.kind === "blank" || panel.kind === "image") return true;
        const refId = panel.kind === "results" ? panel.analysisId : panel.graphId;
        const wantKind = panel.kind === "results" ? "analysis" : "graph";
        if (refId && isKind(refId, wantKind)) return true;
        if (refId) drop(node.id, refId);
        return false;
      });
    }
    if (node.transform && !isKind(node.transform.from, "table")) {
      drop(node.id, node.transform.from);
      delete node.transform;
    }
    if (node.info?.linkedTableId && !isKind(node.info.linkedTableId, "table")) {
      drop(node.id, node.info.linkedTableId);
      node.info = { ...node.info, linkedTableId: null };
    }
    if (node.flowSourceSampleIds) {
      const kept = node.flowSourceSampleIds.filter((id) => {
        if (isKind(id, "sample")) return true;
        drop(node.id, id);
        return false;
      });
      if (kept.length) node.flowSourceSampleIds = kept;
      else delete node.flowSourceSampleIds;
    }
    if (node.graphOptions) {
      const opts = node.graphOptions as unknown as Record<string, unknown>;
      for (const key of GRAPH_ANALYSIS_ID_KEYS) {
        const id = opts[key];
        if (typeof id === "string" && id && !isKind(id, "analysis")) {
          drop(node.id, id);
          delete opts[key];
        }
      }
      const sig = node.graphOptions.sigAnalysisIds;
      if (sig) {
        const kept = sig.filter((id) => {
          if (isKind(id, "analysis")) return true;
          drop(node.id, id);
          return false;
        });
        if (kept.length) node.graphOptions.sigAnalysisIds = kept;
        else delete node.graphOptions.sigAnalysisIds;
      }
      const flowSampleId = node.graphOptions.flowSampleId;
      if (flowSampleId && !isKind(flowSampleId, "sample")) {
        drop(node.id, flowSampleId);
        delete node.graphOptions.flowSampleId;
      }
    }
    // Frozen snapshots keyed by target id (E10): stale frozen data
    // survived when its table/graph/analysis was not taken.
    const frozenMaps: [Record<string, unknown> | undefined, string][] = [
      [node.frozenDataByTable, "table"],
      [node.frozenDataByGraph, "graph"],
      [node.frozenResultsByAnalysis, "analysis"],
    ];
    for (const [map, kind] of frozenMaps) {
      if (!map) continue;
      for (const id of Object.keys(map)) {
        if (!isKind(id, kind)) {
          drop(node.id, id);
          delete map[id];
        }
      }
    }
  }

  return { merged, appliedIds, rejectedIds, reparentedIds, droppedRefs, previousSnapshot };
}

/** Escape user text for Markdown: names/ids must not inject markup. */
export const escapeMarkdown = (s: string): string =>
  s.replace(/\\/g, "\\\\").replace(/([`*_[\]<>|])/g, "\\$1").replace(/[\r\n]+/g, " ");

/** Format a human-readable Markdown summary of a project diff. */
export function formatProjectDiffMarkdown(report: ProjectDiffReport): string {
  const { added, removed, modified, unchanged } = report.summary;
  const lines = [
    "# Project Diff Summary",
    "",
    `- **Added:** ${added}`,
    `- **Removed:** ${removed}`,
    `- **Modified:** ${modified}`,
    `- **Unchanged:** ${unchanged}`,
  ];
  if (report.orderChanged) lines.push("- **Order:** node order changed");
  if (report.folderChanges) {
    const fc = report.folderChanges;
    const bits = [
      ...(fc.added.length ? [`+${fc.added.length} added`] : []),
      ...(fc.removed.length ? [`-${fc.removed.length} removed`] : []),
      ...(fc.modified.length ? [`${fc.modified.length} modified`] : []),
    ];
    lines.push(`- **Folders:** ${bits.join(", ")}`);
  }
  const changed = report.nodes.filter((n) => n.kind !== "unchanged");
  if (changed.length === 0) {
    // Sweep 179 A1: a folder-only (or order-only) diff is a difference.
    if (!report.folderChanges && !report.orderChanged)
      lines.push("", "_No differences found._");
    return lines.join("\n");
  }
  lines.push("", "## Changes", "");
  for (const n of changed) {
    const bits: string[] = [];
    if (n.renamedFrom !== undefined) bits.push(`renamed from "${escapeMarkdown(n.renamedFrom)}"`);
    if (n.addedColumns?.length) bits.push(`+${n.addedColumns.length} col(s)`);
    if (n.removedColumns?.length) bits.push(`-${n.removedColumns.length} col(s)`);
    const cellTotal = (n.cellDiffs?.length ?? 0) + (n.truncatedCells ?? 0);
    if (cellTotal > 0) bits.push(`${cellTotal} cell change(s)`);
    if (n.changedKeys?.length) bits.push(`keys: ${n.changedKeys.map(escapeMarkdown).join(", ")}`);
    if (n.noteChanges) bits.push(`${n.noteChanges} note change(s)`);
    const suffix = bits.length ? ` — ${bits.join("; ")}` : "";
    lines.push(
      `- **${n.kind.toUpperCase()}** \`${escapeMarkdown(n.nodeType)}\` **${escapeMarkdown(n.name)}** (\`${escapeMarkdown(n.id)}\`)${suffix}`,
    );
  }
  return lines.join("\n");
}
