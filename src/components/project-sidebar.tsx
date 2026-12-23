import * as React from "react";
import { PlusCircleIcon, SidebarSimpleIcon } from "@phosphor-icons/react";
import { Button, IconButton } from "../ui/controls";
import { NodeIcon, ProjectSearch } from "./project-search";
import { SidePanel, SidebarItem } from "../ui/layout";
import { alert, popupMenu } from "../native";
import { useOutline, useProjectActions, useProjectStore, type OutlineNode } from "../store/use-project-store";
import { familyEntries, familySheetIds } from "../lib/sheet-navigation";
import { groupTablesByFolder } from "../lib/table-folders";
import type { TableFolder } from "../store/types";
import { FLOW_GRAPH_OPTIONS } from "../views/graphs";
import { isFlowEnabled } from "../flow/feature-flag";
import { removeWithConfirm } from "../store/use-document";
import { canEditAnalysisParams } from "../views/analyses/wizards";
import { changeParamsTargets } from "../views/analyses/change-params";
import { NODE_NAMES, SHEET_HIGHLIGHTS, SHEET_HIGHLIGHT_STYLE, TAG_COLORS, type TagColor } from "../store/types";
import { colorDot } from "../views/graphs/style-menus";
import { titleCase } from "../lib/format";
import { highlightStyle } from "../lib/project-search";
import { clampWidth, SIDEBAR_WIDTH, useLayout } from "../store/use-layout";
import {
  beginFigureDrag,
  endFigureDrag,
  figureDropTargetFromPoint,
  getFigureDrag,
  getFigureDropHandler,
  setFigureDragTarget,
} from "../lib/figure-drag";
import {
  beginGraphSourceDrag,
  endGraphSourceDrag,
  getGraphSourceDrag,
  getGraphSourceDropHandler,
  graphSourceDropTargetFromPoint,
  setGraphSourceTarget,
} from "../lib/graph-source-drag";
import { createThumbnailCache, graphSourceCandidates, sidebarPreviewLines } from "../lib/navigator-zoom";
import { galleryThumbnail } from "../lib/gallery";
import { graphDrawSize, renderGraphImage } from "../store/mcp-export";
import { GRAPHS } from "../views/graphs";

/** What's currently being dragged. Tables reorder among tables; children reorder
 *  only among siblings of the same table (never across tables, never into a table).
 *  A graph child can also leave the sidebar: dropped on a figure panel, it
 *  joins the figure (seq 307) — `dragGraph` carries it while the drag runs. */
type DragInfo = { kind: "table" | "child" | "folder" | "ungrouped"; id: string; parentId: string | null };
type DropTarget = { id: string; position: "before" | "after"; kind?: DragInfo["kind"] };
type RowDnd = { id: string; onPointerDown: (e: React.PointerEvent) => void };

/** Move `sourceId` to just before/after `targetId` within an ordered id list. */
function move(order: string[], sourceId: string, targetId: string, position: "before" | "after"): string[] {
  const without = order.filter((id) => id !== sourceId);
  const targetIdx = without.indexOf(targetId);
  if (targetIdx === -1) return order;
  const insertAt = position === "before" ? targetIdx : targetIdx + 1;
  return [...without.slice(0, insertAt), sourceId, ...without.slice(insertAt)];
}

const dropClass = (target: DropTarget | null, id: string): string => {
  if (target?.id !== id) return "";
  // Inset shadow draws a Finder-style insertion line without shifting layout.
  return target.position === "before"
    ? "shadow-[inset_0_2px_0_0_var(--color-accent)]"
    : "shadow-[inset_0_-2px_0_0_var(--color-accent)]";
};

// Reordering uses plain pointer events + elementFromPoint hit-testing on the rows'
// DOM `id`s (no HTML5 drag and drop: the native shell handles file drops itself).
const rowDomId = (kind: DragInfo["kind"], id: string, parentId: string | null) =>
  `sidebar-row:${kind}:${parentId ?? ""}:${id}`;

function parseRowDomId(domId: string): DragInfo | null {
  const m = domId.match(/^sidebar-row:(table|child|folder|ungrouped):([^:]*):(.*)$/);
  return m ? { kind: m[1] as DragInfo["kind"], parentId: m[2] || null, id: m[3] } : null;
}

/** Shows or hides the sidebar (View ▸ Hide Sidebar, ⌘B). It sits at the sidebar's right
 *  edge, facing the inspector button; with the sidebar hidden, the shell shows it
 *  beside the traffic lights. */
export function SidebarToggle({ className }: { className?: string }) {
  const { sidebar, setLayout } = useLayout();
  return (
    <IconButton
      aria-label={sidebar ? "Hide Sidebar" : "Show Sidebar"}
      className={className}
      onClick={() => setLayout({ sidebar: !sidebar })}
    >
      <SidebarSimpleIcon />
    </IconButton>
  );
}

export function ProjectSidebar({ workspaceItems }: {
  workspaceItems?: (nodeId: string) => { text: string; action: () => void }[];
} = {}) {
  // The outline, not the whole project: editing a table or a graph doesn't redraw the sidebar.
  const { folders, tables, samples, infos, figures, orphaned, activeNodeId } = useOutline();
  // The Family panel (seq 240 remainder G5) reads the whole project: the
  // family of the active sheet, with its analysis chains indented.
  const { nodes, childOrder, activeNode, savedLayouts } = useProjectStore();
  const family = activeNode ? familyEntries(activeNode, nodes, childOrder) : [];
  // Bold family members (seq 240 remainder, G5): the active sheet's
  // family stands out in the tree — the id list behind the panel rows,
  // which also covers a figure and the graphs it shows.
  const emphasized = new Set(activeNode ? familySheetIds(activeNode, nodes, childOrder) : []);
  const familyClass = (id: string) => (emphasized.has(id) ? "font-semibold" : "");
  // Seq 954: tables grouped into their folders for display; the
  // keyboard walk follows the same visible order.
  const grouped = groupTablesByFolder(tables, folders);
  const { get, setActiveNode, renameNode, removeNode, duplicateNode, duplicateFamily, openSelector, reorderTables, reorderChildren, createFigure, setSheetHighlight, createInfoSheet, setTags, createGraph, applyLayout, setGraphSources, createFolder, renameFolder, setFolderColor, setFolderCollapsed, deleteFolder, setTableFolder } =
    useProjectActions();
  const { sidebar, sidebarWidth, setLayout } = useLayout();

  const dragInfo = React.useRef<DragInfo | null>(null);
  const dropTargetRef = React.useRef<DropTarget | null>(null);
  const [dropTarget, setDropTarget] = React.useState<DropTarget | null>(null);
  const [draggingId, setDraggingId] = React.useState<string | null>(null);
  // The graph being dragged out of the sidebar, if the drag started on one
  // (seq 307): it can land on a figure panel instead of reordering.
  const dragGraphRef = React.useRef<{ graphId: string; graphName: string } | null>(null);
  // Removes the drag's window listeners; set only while dragging.
  const cleanupRef = React.useRef<(() => void) | null>(null);

  // The drop outcome's announcement (seq 316): a screen reader hears
  // "added" or why the drop was refused, from the live region below.
  const [announce, setAnnounce] = React.useState("");

  // The hover/focus preview (seq 327): the row under the pointer (or
  // holding focus), debounced so a sweep across rows shows nothing, and
  // dismissed on leave, scroll, or Escape. A graph's thumbnail renders
  // once per version (the cache keys on the node objects themselves),
  // never per hover.
  const [preview, setPreview] = React.useState<{ id: string; x: number; y: number } | null>(null);
  // Whether the list holds the keyboard: while it does, the preview
  // follows the active row (the keyboard equivalent of hover, seq 327).
  const [listHot, setListHot] = React.useState(false);
  // Keyed by preview id (sweep 129 L1): a thumbnail only ever shows
  // under its own graph's name — keyboard navigation to another row
  // must not keep the previous graph's picture on the card.
  const [previewThumb, setPreviewThumb] = React.useState<{ id: string; url: string } | null>(null);
  const previewTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const thumbCache = React.useRef<ReturnType<typeof createThumbnailCache> | null>(null);
  if (thumbCache.current === null) thumbCache.current = createThumbnailCache(async (key: string) => {
      const { nodes: ns, rootOrder: ro } = get();
      const graph = ns[key];
      if (!graph || graph.type !== "graph") throw new Error("no graph");
      const { width, height } = graphDrawSize(graph);
      const size = galleryThumbnail(width, height);
      const { bytes } = await renderGraphImage(
        graph,
        ns,
        "png",
        "100",
        { width: size.widthPx, height: size.heightPx },
        undefined,
        "color",
        ro,
      );
      return URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "image/png" }));
    }, (url) => URL.revokeObjectURL(url));
  // The thumbnail object URLs are freed as versions supersede them,
  // when their graph leaves the project, and at unmount (seq 327
  // remainder) — otherwise every edit's render leaks for the
  // sidebar's lifetime. Unmount also drops the ref so a remount
  // (StrictMode's simulated one included) builds a fresh cache.
  React.useEffect(() => () => {
    thumbCache.current?.dispose();
    thumbCache.current = null;
  }, []);
  React.useEffect(() => {
    const cache = thumbCache.current;
    if (!cache) return;
    for (const key of cache.keys()) {
      if (!nodes[key]) cache.evict(key);
    }
  }, [nodes]);
  const hidePreview = React.useCallback(() => {
    if (previewTimer.current) clearTimeout(previewTimer.current);
    previewTimer.current = null;
    setPreview(null);
    setPreviewThumb(null);
  }, []);
  const schedulePreview = React.useCallback(
    (id: string, el: HTMLElement) => {
      if (previewTimer.current) clearTimeout(previewTimer.current);
      const rect = el.getBoundingClientRect();
      previewTimer.current = setTimeout(() => {
        setPreviewThumb(null);
        setPreview({
          id,
          x: rect.right + 8,
          y: Math.min(rect.top, Math.max(8, window.innerHeight - 220)),
        });
      }, 250);
    },
    [],
  );
  const hoverPreview = (id: string) => ({
    onMouseEnter: (e: React.MouseEvent<HTMLDivElement>) => schedulePreview(id, e.currentTarget),
    onMouseLeave: hidePreview,
  });

  // A graph preview's thumbnail: the cached render (once per node
  // version), filled in when ready; a failed render leaves the card's
  // facts standing alone. Escape dismisses the card.
  React.useEffect(() => {
    if (!preview) return;
    const { nodes: ns } = get();
    const graph = ns[preview.id];
    if (!graph || graph.type !== "graph") return;
    const refs = [
      graph,
      graph.parentId ? ns[graph.parentId] : undefined,
      ...(graph.sourceTableIds ?? []).map((sid) => ns[sid]),
      // A constant hook / {{Name}} label resolves from every info sheet
      // in project order (first name wins), so any info edit can change
      // the drawn value — track them all or the thumbnail goes stale.
      ...Object.values(ns).filter((n) => n.type === "info"),
    ].filter(Boolean);
    let cancelled = false;
    void thumbCache.current
      ?.get(graph.id, refs)
      .then((url) => {
        if (!cancelled) setPreviewThumb({ id: graph.id, url });
      })
      .catch(() => {
        if (!cancelled) setPreviewThumb(null);
      });
    return () => {
      cancelled = true;
    };
  }, [preview, get]);
  React.useEffect(() => {
    if (!preview) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") hidePreview();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [preview, hidePreview]);

  // Keyboard hover: while the list holds focus, the preview tracks the
  // active row; leaving the list dismisses it (onBlur below).
  React.useEffect(() => {
    if (!listHot || !activeNodeId || !nodes[activeNodeId]) return;
    const el = document.getElementById(rowDomIdFor(nodes[activeNodeId]));
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setPreview({
      id: activeNodeId,
      x: rect.right + 8,
      y: Math.min(rect.top, Math.max(8, window.innerHeight - 220)),
    });
  }, [listHot, activeNodeId, nodes]);

  // A drag cut short by unmounting (its row deleted) is torn down too.
  React.useEffect(() => () => cleanupRef.current?.(), []);

  const allowed = (src: DragInfo, kind: DragInfo["kind"], parentId: string | null) =>
    // Seq 954: a table drags onto a folder header (into the folder) or
    // the Tables heading (out of any folder), as well as reordering.
    kind === "folder" || kind === "ungrouped"
      ? src.kind === "table"
      : kind === "table"
        ? src.kind === "table"
        : src.kind === "child" && src.parentId === parentId;

  const setTarget = (next: DropTarget | null) => {
    dropTargetRef.current = next;
    setDropTarget((prev) => (prev?.id === next?.id && prev?.position === next?.position ? prev : next));
  };

  function endDrag() {
    cleanupRef.current?.();
    dragInfo.current = null;
    dragGraphRef.current = null;
    endFigureDrag();
    endGraphSourceDrag();
    setTarget(null);
    setDraggingId(null);
    document.body.style.cursor = "";
  }

  const onPointerMove = (e: PointerEvent) => {
    const src = dragInfo.current;
    if (!src) return;
    const row = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest(
      "[id^='sidebar-row:']",
    );
    const target = row ? parseRowDomId(row.id) : null;
    if (!row || !target || target.id === src.id || !allowed(src, target.kind, target.parentId)) {
      setTarget(null);
      // No reorder target: a graph dragged out of the sidebar can land on
      // a figure panel instead (seq 307) — the figure view highlights it.
      setFigureDragTarget(
        dragGraphRef.current ? figureDropTargetFromPoint(e.clientX, e.clientY) : null,
      );
      // A table dragged out can land on the open graph instead (seq
      // 316): it becomes a source table — the graph view rings its
      // canvas while the pointer is over it.
      setGraphSourceTarget(
        getGraphSourceDrag().source ? graphSourceDropTargetFromPoint(e.clientX, e.clientY) : null,
      );
      return;
    }
    setFigureDragTarget(null);
    setGraphSourceTarget(null);
    const rect = row.getBoundingClientRect();
    const position: DropTarget["position"] = e.clientY < rect.top + rect.height / 2 ? "before" : "after";
    setTarget({ id: target.id, position, kind: target.kind });
  };

  const onPointerUp = () => {
    const src = dragInfo.current;
    const target = dropTargetRef.current;
    if (src && target && (target as DropTarget & { kind?: string }).kind === "folder") {
      setTableFolder(src.id, target.id);
      const folder = folders.find((f) => f.id === target.id);
      const table = get().nodes[src.id];
      if (folder && table) setAnnounce(`${table.name} moved to folder ${folder.name}`);
    } else if (src && target && (target as DropTarget & { kind?: string }).kind === "ungrouped") {
      setTableFolder(src.id, null);
      const table = get().nodes[src.id];
      if (table) setAnnounce(`${table.name} moved out of its folder`);
    } else if (src && target) {
      // The drag's window listeners outlive renders: they read the project as it is now.
      const { rootOrder, childOrder } = get();
      if (src.kind === "table") reorderTables(move(rootOrder, src.id, target.id, target.position));
      else if (src.parentId)
        reorderChildren(src.parentId, move(childOrder[src.parentId] ?? [], src.id, target.id, target.position));
    } else {
      // Dropped on the open graph: the graph view's handler applies the
      // drop and names the outcome, announced from the live region.
      const gs = getGraphSourceDrag();
      if (gs.source && gs.targetGraphId) {
        const message = getGraphSourceDropHandler()?.(gs.source, gs.targetGraphId);
        if (message) {
          // Sweep 129 L7: an identical repeat outcome must announce
          // again — clear first, then set on the next frame, or the
          // live region's text never changes and SRs stay silent.
          setAnnounce("");
          requestAnimationFrame(() => setAnnounce(message));
        }
      } else {
        // Dropped on a figure panel: the figure view's handler applies
        // the drop (asking first when it would replace something).
        const fig = getFigureDrag();
        if (fig.source && fig.target) void getFigureDropHandler()?.(fig.source, fig.target);
      }
    }
    endDrag();
  };

  const rowDnd = (
    kind: DragInfo["kind"],
    id: string,
    parentId: string | null,
    dragGraph?: { graphId: string; graphName: string },
  ): RowDnd => ({
    id: rowDomId(kind, id, parentId),
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      dragInfo.current = { kind, id, parentId };
      dragGraphRef.current = dragGraph ?? null;
      if (dragGraph) beginFigureDrag({ kind: "graph", graphId: dragGraph.graphId, graphName: dragGraph.graphName });
      // A table (not a sample) picked up for reordering can instead be
      // dropped on the open graph as a source table (seq 316).
      if (kind === "table") {
        const picked = get().nodes[id];
        if (picked?.type === "table")
          beginGraphSourceDrag({ tableId: id, tableName: picked.name, tableType: picked.tableType });
      }
      setDraggingId(id);
      document.body.style.cursor = "grabbing";
      window.addEventListener("pointermove", onPointerMove);
      window.addEventListener("pointerup", onPointerUp);
      window.addEventListener("pointercancel", endDrag);
      cleanupRef.current = () => {
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
        window.removeEventListener("pointercancel", endDrag);
        cleanupRef.current = null;
      };
    },
  });

  // A frozen sheet (seq 237) shows in italics, as in Prism's Navigator.
  const frozenClass = (node: OutlineNode) => (node.frozen ? "italic" : "");
  const rowClass = (id: string): string =>
    [dropClass(dropTarget, id), draggingId === id ? "opacity-40" : ""].filter(Boolean).join(" ");

  // The table, analysis or graph whose name is edited in place; the sidebar keeps the
  // keyboard after.
  const [renaming, setRenaming] = React.useState<string | null>(null);
  // Sweep 158 (a11y): the folder row holding the keyboard cursor, if
  // any. Folders are not sheets, so the walk tracks them separately
  // from activeNodeId; selecting a sheet clears it.
  const [focusedFolderId, setFocusedFolderId] = React.useState<string | null>(null);
  // A double-click renames, once its clicks have given the keyboard back to the list (`select`).
  const renameAfterClick = (id: string) => setTimeout(() => setRenaming(id));
  // Every sheet's title, for the rename field's autocomplete (seq 225
  // remainder L5): the field completes the typed name from these.
  const sheetTitles = React.useMemo(
    () =>
      [...tables.flatMap((t) => [t, ...t.children]), ...infos, ...figures, ...orphaned].map((n) => n.name),
    [tables, infos, figures, orphaned],
  );
  const rename = (node: OutlineNode, name: string) => {
    const trimmed = name.trim();
    // Refuse a duplicate sibling name here too (the rename reducer
    // refuses it as well): keep editing so the clash is visible.
    const siblingTaken =
      !!trimmed &&
      trimmed !== node.name &&
      Object.values(nodes).some(
        (n) => n.id !== node.id && (n.parentId ?? null) === (node.parentId ?? null) && n.name === trimmed,
      );
    // Seq 762 remainder: the refusal is loud, not silent — the editor
    // stays open (the clash is visible) and the reason is named. The
    // store contract is unchanged (rename still refuses a duplicate
    // sibling name); only the surface speaks.
    if (siblingTaken) {
      // Sweep 129 L7: the editor stays mounted, but it committed on
      // blur — after the alert nothing held focus, so Escape/editing
      // needed a click back in. Refocus (and select) once the alert
      // dismisses.
      void alert(
        "That name is already taken",
        `Another sheet here is already called “${trimmed}”. Choose a different name — the rename was not applied.`,
        "error",
      ).then(() => {
        const input = listRef.current?.querySelector<HTMLInputElement>('input[aria-label="Name"]');
        input?.focus();
        input?.select();
      });
      return;
    }
    if (trimmed && trimmed !== node.name) renameNode(node.id, trimmed);
    setRenaming(null);
    listRef.current?.focus();
  };

  // Tables whose analyses and graphs are hidden; with ⌥, a triangle folds or unfolds them all.
  const { foldedTables: collapsed, setFoldedTables: setCollapsed } = useLayout();
  const setOpen = (id: string, open: boolean, all = false) => {
    const next = new Set(collapsed);
    for (const t of all ? [...tables, ...samples].map((t) => t.id) : [id]) {
      if (open) next.delete(t);
      else next.add(t);
    }
    setCollapsed(next);
    // Collapsing the active row's parent unmounts the active child, so
    // aria-activedescendant would point at a row that no longer exists.
    // Resolve the selection to the parent row being folded instead.
    if (!open) {
      const parent = [...tables, ...samples].find((t) => t.children.some((c) => c.id === activeNodeId));
      if (parent && (all || parent.id === id)) setActiveNode(parent.id);
    }
  };
  // An analysis or graph that comes to show (a new one, one brought back by Undo) is
  // never hidden in its folded table.
  const unfoldContextRef = React.useRef({ tables, samples, collapsed, setOpen });
  unfoldContextRef.current = { tables, samples, collapsed, setOpen };
  React.useEffect(() => {
    const { tables: curTables, samples: curSamples, collapsed: curCollapsed, setOpen: curSetOpen } =
      unfoldContextRef.current;
    const parent = [...curTables, ...curSamples].find((t) => t.children.some((c) => c.id === activeNodeId));
    if (parent && curCollapsed.has(parent.id)) curSetOpen(parent.id, true);
  }, [activeNodeId]);
  // Seq 954: the active sheet is never hidden in a folded folder.
  // Sweep 158: the unfold is transient — revealing the active sheet
  // on open must not dirty the project or add an undo step (it
  // repeated on every reopen). A manual fold stays persisted.
  // Sweep 160: keying only on activeNodeId missed the folder folding
  // under the active sheet (undo of a folder delete/unfold, MCP
  // collapsed:true) — the active row vanished and
  // aria-activedescendant dangled. Re-apply on the folder's
  // collapsed state too, except a fold the user just made by hand
  // while this sheet is active: that intent stands until the active
  // sheet changes or the folder is opened again.
  // Sweep 162: one record PER folder (folderId -> the active sheet
  // at fold time). A single slot meant folding a second folder
  // overwrote the first folder's record, so a later undo/refold of
  // the first auto-unfolded it despite the manual-fold intent.
  const manuallyFoldedRef = React.useRef<Map<string, string | null>>(new Map());
  const prevActiveFolderRef = React.useRef<{
    activeNodeId: string | null;
    folderId: string | undefined;
  } | null>(null);
  const activeTable = tables.find(
    (t) => t.id === activeNodeId || t.children.some((c) => c.id === activeNodeId),
  );
  const activeFolder = activeTable?.folderId
    ? folders.find((f) => f.id === activeTable.folderId)
    : undefined;
  const activeFolderId = activeFolder?.id;
  const activeFolderCollapsed = activeFolder?.collapsed;
  React.useEffect(() => {
    const manual = manuallyFoldedRef.current;
    // Active sheet changed: a manual fold stands only for the sheet
    // that was active when it was made (sweep 160/161).
    for (const [folderId, foldedActiveNodeId] of manual) {
      if (foldedActiveNodeId !== activeNodeId) manual.delete(folderId);
    }
    // Sweep 161: the manual fold only stands for its own folder —
    // if the active sheet's folder is now a different one (the table
    // was moved/ungrouped, its folder deleted, undo, MCP) without
    // the sheet changing, the stale records for both the folder it
    // left and the one it entered must not suppress an auto-unfold.
    const prevActiveFolder = prevActiveFolderRef.current;
    if (
      prevActiveFolder &&
      prevActiveFolder.activeNodeId === activeNodeId &&
      prevActiveFolder.folderId !== activeFolderId
    ) {
      if (prevActiveFolder.folderId) manual.delete(prevActiveFolder.folderId);
      if (activeFolderId) manual.delete(activeFolderId);
    }
    prevActiveFolderRef.current = { activeNodeId, folderId: activeFolderId };
    // A folder that has been opened again, or deleted, no longer
    // carries a manual-fold record.
    for (const folderId of manual.keys()) {
      const folder = folders.find((candidate) => candidate.id === folderId);
      if (!folder || !folder.collapsed) manual.delete(folderId);
    }
    if (!activeFolderId || !activeFolderCollapsed) return;
    if (manual.has(activeFolderId)) return;
    setFolderCollapsed(activeFolderId, false, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeNodeId, activeFolderId, activeFolderCollapsed]);
  // A folder fold/unfold by hand (row click, triangle, ←/→): record
  // a fold so the effect above does not fight it, clear on unfold.
  const toggleFolderCollapsed = (folder: TableFolder) => {
    if (!folder.collapsed) manuallyFoldedRef.current.set(folder.id, activeNodeId);
    else manuallyFoldedRef.current.delete(folder.id);
    setFolderCollapsed(folder.id, !folder.collapsed);
  };

  // The DOM id of a row, for the tree's aria-activedescendant: tables, samples
  // and their children carry it from rowDnd; info sheets, figures and orphans
  // carry `sidebar-row:<type>::<id>` (a kind the drag parser never matches).
  const rowDomIdFor = (node: { id: string; parentId?: string | null; type: string }) =>
    node.parentId
      ? `sidebar-row:child:${node.parentId}:${node.id}`
      : node.type === "table" || node.type === "sample"
        ? `sidebar-row:table::${node.id}`
        : `sidebar-row:${node.type}::${node.id}`;
  // Sweep 159: the folder cursor is only live while its folder
  // exists — undo/MCP can delete it under the cursor, and a dangling
  // id would point aria-activedescendant at a row that is gone.
  // Derive the live id for every render use, and clear the stale
  // state so it cannot resurrect if the id is ever reused.
  const liveFocusedFolderId =
    focusedFolderId && folders.some((f) => f.id === focusedFolderId) ? focusedFolderId : null;
  React.useEffect(() => {
    if (focusedFolderId && !liveFocusedFolderId) setFocusedFolderId(null);
  }, [focusedFolderId, liveFocusedFolderId]);
  // Sweep 159: one aria-selected in the tree — while the folder
  // cursor is live, the active sheet's row is not also selected.
  const sheetSelected = (id: string) => !liveFocusedFolderId && activeNodeId === id;
  const activeRowDomId = liveFocusedFolderId
    ? `sidebar-row:folder::${liveFocusedFolderId}`
    : activeNodeId && nodes[activeNodeId]
      ? rowDomIdFor(nodes[activeNodeId])
      : undefined;

  // The keyboard, as in the Finder: ↑↓ move, ←→ fold and unfold (← from an analysis
  // or graph goes to its table), Return renames. ⌘⌫ deletes, from the Table menu.
  // The sidebar keeps the keyboard once used, as in the Finder: a table's grid, which
  // takes it when it shows, gets it back from a click in the table.
  const listRef = React.useRef<HTMLDivElement>(null);
  const select = (id: string) => {
    setFocusedFolderId(null);
    setActiveNode(id);
    setTimeout(() => listRef.current?.focus()); // after the view shows
  };
  const selectFolder = (id: string) => {
    setFocusedFolderId(id);
    setTimeout(() => listRef.current?.focus());
  };
  // A walk row is a sheet id or `folder:<id>` (sweep 158).
  const selectRow = (row: string) =>
    row.startsWith("folder:") ? selectFolder(row.slice("folder:".length)) : select(row);
  // Sweep 159/160: the native Delete Folder item (Cmd/Ctrl+
  // Backspace while this cursor is live) fires in app-menu, which
  // tracks the cursor via data-focused-folder-id above and routes
  // the deletion back here; the folder — not the active sheet — is
  // deleted. Delete Sheet items always delete the sheet.
  React.useEffect(() => {
    const onDeleteFocusedFolder = (e: Event) => {
      const folderId = (e as CustomEvent<{ folderId?: string }>).detail?.folderId;
      const folder = folderId ? folders.find((f) => f.id === folderId) : undefined;
      if (!folder) return;
      deleteFolder(folder.id);
      setFocusedFolderId(null);
      setAnnounce(`Folder ${folder.name} deleted; its tables are ungrouped`);
    };
    window.addEventListener("titer:delete-focused-folder", onDeleteFocusedFolder);
    return () => window.removeEventListener("titer:delete-focused-folder", onDeleteFocusedFolder);
  }, [folders, deleteFolder]);
  const onKeyDown = (e: React.KeyboardEvent) => {
    // The visible walk, folder rows included (sweep 158): each folder
    // header, then its tables (unless folded), then the ungrouped
    // tables, samples, infos, figures and orphans — render order.
    const rows = [
      ...grouped.flatMap(({ folder, tables: ft }) => [
        `folder:${folder.id}`,
        ...(folder.collapsed
          ? []
          : ft.flatMap((t) => [t.id, ...(collapsed.has(t.id) ? [] : t.children.map((c) => c.id))])),
      ]),
      ...grouped.ungrouped.flatMap((t) => [
        t.id,
        ...(collapsed.has(t.id) ? [] : t.children.map((c) => c.id)),
      ]),
      ...samples.flatMap((sm) => [sm.id, ...(collapsed.has(sm.id) ? [] : sm.children.map((c) => c.id))]),
      ...infos.map((f) => f.id),
      ...figures.map((f) => f.id),
      ...orphaned.map((o) => o.id),
    ];
    const focusedFolder = liveFocusedFolderId
      ? folders.find((f) => f.id === liveFocusedFolderId)
      : undefined;
    if (focusedFolder) {
      // Sweep 159/160: Cmd/Ctrl+Backspace on the folder cursor
      // deletes the folder, never the active sheet. The native
      // Delete Folder accelerator usually intercepts the key before
      // this handler (app-menu routes it back via
      // titer:delete-focused-folder); this covers the no-menu path.
      if ((e.metaKey || e.ctrlKey) && e.key === "Backspace") {
        e.preventDefault();
        deleteFolder(focusedFolder.id);
        setFocusedFolderId(null);
        setAnnounce(`Folder ${focusedFolder.name} deleted; its tables are ungrouped`);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const i = rows.indexOf(`folder:${focusedFolder.id}`);
      if (e.key === "ArrowDown") selectRow(rows[Math.min(rows.length - 1, i + 1)]!);
      else if (e.key === "ArrowUp") selectRow(rows[Math.max(0, i - 1)]!);
      else if (e.key === "ArrowLeft") {
        if (!focusedFolder.collapsed) toggleFolderCollapsed(focusedFolder);
      } else if (e.key === "ArrowRight") {
        if (focusedFolder.collapsed) toggleFolderCollapsed(focusedFolder);
      } else if (e.key === "Home") {
        if (rows.length) selectRow(rows[0]!);
      } else if (e.key === "End") {
        if (rows.length) selectRow(rows[rows.length - 1]!);
      } else if (e.key === "Enter") setRenaming(`folder:${focusedFolder.id}`);
      // The Menu key / Shift+F10 arrives as the tree's contextmenu
      // event below, which opens this folder's menu.
      else return;
      e.preventDefault();
      return;
    }
    const node = [
      ...tables.flatMap((t) => [t, ...t.children]),
      ...samples.flatMap((s) => [s, ...s.children]),
      ...infos,
      ...figures,
      ...orphaned,
    ].find((n) => n.id === activeNodeId);
    if (!node || e.metaKey || e.ctrlKey) return;
    // Alt+ArrowUp/Down: the keyboard equivalent of dragging the row —
    // move it one place among its siblings (tables among tables,
    // children among their siblings) and announce the move, so the
    // pointer-only reorder is reachable without a pointer.
    if (e.altKey && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      const dir = e.key === "ArrowDown" ? 1 : -1;
      if (node.parentId) {
        const order = get().childOrder[node.parentId] ?? [];
        const at = order.indexOf(node.id);
        const to = at + dir;
        if (at < 0 || to < 0 || to >= order.length) return;
        const next = [...order];
        [next[at], next[to]] = [next[to]!, next[at]!];
        reorderChildren(node.parentId, next);
        setAnnounce(`${node.name} moved ${dir > 0 ? "down" : "up"}, ${to + 1} of ${order.length} in its group`);
      } else {
        // Root rows reorder only among their own section, or do
        // nothing at the edge. Sweep 158: a table's section is its
        // own group — its folder's tables, or the ungrouped tables —
        // never all tables, so Alt+Down on a folder's last table
        // cannot swap invisibly with the next folder's first table.
        const tableNode = tables.find((t) => t.id === node.id);
        const section = tableNode
          ? tableNode.folderId
            ? (grouped.find((g) => g.folder.id === tableNode.folderId)?.tables ?? [tableNode])
            : grouped.ungrouped
          : samples.some((s) => s.id === node.id)
            ? samples
            : infos.some((f) => f.id === node.id)
              ? infos
              : figures.some((f) => f.id === node.id)
                ? figures
                : orphaned;
        const ids = section.map((n) => n.id);
        const at = ids.indexOf(node.id);
        const to = at + dir;
        if (at < 0 || to < 0 || to >= ids.length) return;
        const next = [...get().rootOrder];
        const a = next.indexOf(ids[at]!);
        const b = next.indexOf(ids[to]!);
        if (a < 0 || b < 0) return;
        [next[a], next[b]] = [next[b]!, next[a]!];
        reorderTables(next);
        setAnnounce(`${node.name} moved ${dir > 0 ? "down" : "up"}, ${to + 1} of ${ids.length}`);
      }
      return;
    }
    if (e.altKey) return;
    const i = rows.indexOf(node.id);
    if (e.key === "ArrowDown") selectRow(rows[Math.min(rows.length - 1, i + 1)]!);
    else if (e.key === "ArrowUp") selectRow(rows[Math.max(0, i - 1)]!);
    else if (e.key === "ArrowLeft") {
      if (node.parentId) select(node.parentId);
      else setOpen(node.id, false);
    }
    else if (e.key === "ArrowRight") setOpen(node.id, true);
    else if (e.key === "Home") {
      if (rows.length) selectRow(rows[0]!);
    } else if (e.key === "End") {
      if (rows.length) selectRow(rows[rows.length - 1]!);
    }
    else if (e.key === "Enter") setRenaming(node.id);
    else return;
    e.preventDefault();
  };

  // The Finder's tags: each color ringed while the item has it; a pick adds or takes it away.
  const tagsMenu = (node: OutlineNode) => ({
    text: "Tags",
    items: (Object.keys(TAG_COLORS) as TagColor[]).map((color) => {
      const on = node.tags?.includes(color) ?? false;
      return {
        text: titleCase(color),
        icon: colorDot(TAG_COLORS[color], on),
        action: () =>
          setTags(
            node.id,
            (Object.keys(TAG_COLORS) as TagColor[]).filter((c) => (c === color ? !on : node.tags?.includes(c))),
          ),
      };
    }),
  });

  // Seq 954: a folder's menu — rename, recolor, delete (its tables stay).
  const folderMenu = (folder: TableFolder) =>
    void popupMenu([
      { text: "Rename", action: () => setRenaming(`folder:${folder.id}`) },
      {
        text: "Folder Color",
        items: SHEET_HIGHLIGHTS.map((color) => ({
          text: `${folder.color === color ? "✓ " : ""}${SHEET_HIGHLIGHT_STYLE[color].label}`,
          action: () => setFolderColor(folder.id, color),
        })),
      },
      { item: "Separator" },
      {
        text: "Delete Folder",
        action: () => {
          deleteFolder(folder.id);
          if (focusedFolderId === folder.id) setFocusedFolderId(null);
          setAnnounce(`Folder ${folder.name} deleted; its tables are ungrouped`);
        },
      },
    ]);

  // Seq 954: move a table into a folder (or out), from its menu — the
  // keyboard equivalent of dragging it onto the folder header.
  const moveToFolderMenu = (table: OutlineNode) => ({
    text: "Move to Folder",
    items: [
      ...folders.map((folder) => ({
        text: `${table.folderId === folder.id ? "✓ " : ""}${folder.name}`,
        action: () => setTableFolder(table.id, folder.id),
      })),
      ...(folders.length ? [{ item: "Separator" as const }] : []),
      {
        text: "New Folder…",
        action: () => {
          const id = createFolder("Folder", "blue", table.id);
          setFocusedFolderId(id);
          setTimeout(() => setRenaming(`folder:${id}`));
        },
      },
      ...(table.folderId
        ? [{ text: "Ungrouped", action: () => setTableFolder(table.id, null) }]
        : []),
    ],
  });

  const tableMenu = (table: OutlineNode & { children: OutlineNode[] }) =>
    void popupMenu([
      { text: "New Analysis…", action: () => openSelector({ kind: "new-analysis", tableId: table.id }) },
      { text: "Simulate data…", action: () => openSelector({ kind: "simulate-data", tableId: table.id }) },
      { text: "Use Wand…", action: () => openSelector({ kind: "wand", tableId: table.id }) },
      { text: "Batch Analyze…", action: () => openSelector({ kind: "batch-analyze", tableId: table.id }) },
      ...(workspaceItems?.(table.id) ?? []),
      { text: "New Graph…", action: () => openSelector({ kind: "new-graph", tableId: table.id }) },
      // Add as a source table without dragging (seq 316): the keyboard
      // equivalent of dropping this table on a graph — same-type graphs
      // only, like the drop and the Format panel's picker.
      ...(() => {
        const { nodes: ns } = get();
        const candidates = graphSourceCandidates(ns, table.id);
        return candidates.length
          ? [
              {
                text: "Add as Source to Graph",
                items: candidates.map((g) => ({
                  text: g.name,
                  action: () => setGraphSources(g.id, [...(g.sourceTableIds ?? []), table.id]),
                })),
              },
            ]
          : [];
      })(),
      { text: "New Figure…", action: () => createFigure() },
      { item: "Separator" },
      { text: "Duplicate Family", action: () => duplicateFamily(table.id) },
      moveToFolderMenu(table),
      { text: "Rename", action: () => setRenaming(table.id) },
      tagsMenu(table),
      highlightMenu(table),
      {
        text: "Duplicate",
        items: [
          { text: "Table Only", action: () => duplicateNode(table.id) },
          { text: "Table, Analyses and Graphs", action: () => duplicateNode(table.id, true) },
        ],
      },
      // The last table stays: a project is never empty.
      {
        text: `Delete ${NODE_NAMES.table}…`,
        enabled: tables.length > 1,
        action: () =>
          removeWithConfirm(
            table,
            removeNode,
            table.children.some((c) => c.type === "analysis")
              ? "Its analyses will be kept as orphaned results and its graphs will be deleted. You can undo this."
              : undefined,
          ),
      },
    ]);

  // A sheet's highlight color (v2 item 18): Prism marks a sheet for review or
  // a colleague's attention with a color of the user's choice, from the
  // Navigator's right-click menu. The current color gets a check mark.
  const highlightMenu = (node: OutlineNode) => ({
    text: "Highlight Sheet",
    items: [
      ...SHEET_HIGHLIGHTS.map((color) => ({
        text: `${node.highlight === color ? "✓ " : ""}${SHEET_HIGHLIGHT_STYLE[color].label}`,
        action: () => setSheetHighlight(node.id, color),
      })),
      { item: "Separator" },
      { text: "None", action: () => setSheetHighlight(node.id, null) },
    ],
  });

  // FlowJo (seq 450): a sample's menu — its flow graphs, straight from the
  // sample. The toggle gates them: while FlowJo is off, the sample has no
  // graph to make, and the items stay out of the way.
  const sampleMenu = (sample: OutlineNode & { children: OutlineNode[] }) =>
    void popupMenu([
      ...(workspaceItems?.(sample.id) ?? []),
      { text: "New Graph…", enabled: isFlowEnabled(), action: () => openSelector({ kind: "new-graph", tableId: sample.id }) },
      ...(isFlowEnabled()
        ? FLOW_GRAPH_OPTIONS.map((o) => ({
            text: o.label,
            action: () => void createGraph(sample.id, o.value),
          }))
        : []),
      { item: "Separator" },
      { text: "Rename", action: () => setRenaming(sample.id) },
      tagsMenu(sample),
      highlightMenu(sample),
      {
        text: `Delete ${NODE_NAMES.sample}…`,
        action: () =>
          removeWithConfirm(
            sample,
            removeNode,
            sample.children.length ? "Its flow graphs will be deleted. You can undo this." : undefined,
          ),
      },
    ]);

  const childMenu = (child: OutlineNode) => {
    const state = get();
    const childNode = state.nodes[child.id];
    const parent = childNode?.parentId ? state.nodes[childNode.parentId] : undefined;
    // F12: the analyses plotted on this graph whose parameters can change.
    const graphTargets = child.type === "graph" ? changeParamsTargets(state.nodes, childNode) : [];
    return void popupMenu([
      // Change Parameters (seq 373): re-opens the analysis in its wizard,
      // pre-filled from the stored params. The outline row carries no
      // analysis params, so the full node is read for the live check — and
      // its parent table, so a wizard asking nothing on it (Issue 14)
      // stays disabled.
      ...(child.type === "analysis"
        ? [
            {
              text: "Change Parameters…",
              enabled: childNode
                ? canEditAnalysisParams(childNode, parent?.data, parent?.tableType).editable
                : false,
              action: () => openSelector({ kind: "edit-analysis-params", nodeId: child.id }),
            },
          ]
        : []),
      ...(child.type === "graph"
        ? [
            // F12: Change Parameters for the analyses plotted on this graph
            // (one entry, or one per analysis when several are plotted).
            ...(graphTargets.length === 1
              ? [
                  {
                    text: "Change Parameters…",
                    action: () => openSelector({ kind: "edit-analysis-params", nodeId: graphTargets[0].nodeId }),
                  },
                ]
              : graphTargets.length > 1
                ? [
                    {
                      text: "Change Parameters…",
                      items: graphTargets.map((t) => ({
                        text: t.label,
                        action: () => openSelector({ kind: "edit-analysis-params", nodeId: t.nodeId }),
                      })),
                    },
                  ]
                : []),
            { text: "New Figure from this Graph…", action: () => createFigure([child.id]) },
            { text: "Clone Graph…", action: () => openSelector({ kind: "clone-graph", graphId: child.id }) },
            // Saved layouts (seq 634): the project's named style presets
            // (seq 459) — apply one straight from the menu, or open the
            // manager to save this graph's style, rename, re-capture or
            // delete. Rename / delete need the dialog's text fields, so
            // they live there, not in this menu.
            {
              text: "Saved Layouts",
              items: [
                {
                  text: "Save Current Graph as Layout…",
                  action: () => openSelector({ kind: "saved-layouts", graphId: child.id }),
                },
                ...((savedLayouts?.length ?? 0) > 0
                  ? [
                      { item: "Separator" },
                      ...(savedLayouts ?? []).map((layout) => ({
                        text: `Apply “${layout.name}”`,
                        action: () => applyLayout(layout.id, child.id),
                      })),
                      { item: "Separator" },
                    ]
                  : []),
                {
                  text: "Manage Saved Layouts…",
                  action: () => openSelector({ kind: "saved-layouts", graphId: child.id }),
                },
              ],
            },
          ]
        : []),
      { text: "Rename", action: () => setRenaming(child.id) },
      tagsMenu(child),
      highlightMenu(child),
      { text: "Duplicate", action: () => duplicateNode(child.id) },
      { item: "Separator" },
      { text: `Delete ${NODE_NAMES[child.type]}…`, action: () => removeWithConfirm(child, removeNode) },
    ]);
  };

  // One table row with its children (seq 954: rendered inside its
  // folder, or ungrouped — the row itself is the same either way).
  const tableRow = (table: (typeof tables)[number]) => (
  <SidebarItem
    key={table.id}
    icon={<NodeIcon type="table" />}
    tags={table.tags?.map((c) => TAG_COLORS[c])}
    title={table.name}
    selected={sheetSelected(table.id)}
    highlight={highlightStyle(table.highlight) ?? undefined}
    renaming={renaming === table.id}
    suggestions={sheetTitles}
    onRename={(name) => rename(table, name)}
    open={!collapsed.has(table.id)}
    onToggle={(all) => setOpen(table.id, collapsed.has(table.id), all)}
    onClick={() => select(table.id)}
    onDoubleClick={() => renameAfterClick(table.id)}
    onContextMenu={(e) => {
      e.preventDefault();
      tableMenu(table);
    }}
    className={[rowClass(table.id), familyClass(table.id)].filter(Boolean).join(" ")}
    {...rowDnd("table", table.id, null)}
    {...hoverPreview(table.id)}
  >
    {table.children.map((child) => (
      <SidebarItem
        key={child.id}
        icon={<NodeIcon type={child.type} glyph={child.glyph} />}
        tags={child.tags?.map((c) => TAG_COLORS[c])}
        title={child.name}
        titleText={`${child.name} — from ${table.name}`}
        selected={sheetSelected(child.id)}
        highlight={highlightStyle(child.highlight) ?? undefined}
        renaming={renaming === child.id}
        suggestions={sheetTitles}
        onRename={(name) => rename(child, name)}
        onClick={() => select(child.id)}
        onDoubleClick={() => renameAfterClick(child.id)}
        onContextMenu={(e) => {
          e.preventDefault();
          childMenu(child);
        }}
        className={[rowClass(child.id), frozenClass(child), familyClass(child.id)]
          .filter(Boolean)
          .join(" ")}
        {...rowDnd(
          "child",
          child.id,
          table.id,
          child.type === "graph" ? { graphId: child.id, graphName: child.name } : undefined,
        )}
        {...hoverPreview(child.id)}
      />
    ))}
  </SidebarItem>
  );

  return (
    <SidePanel
      side="left"
      pane="navigator"
      open={sidebar}
      width={sidebarWidth}
      minWidth={SIDEBAR_WIDTH.min}
      maxWidth={SIDEBAR_WIDTH.max}
      onResize={(width, open) => setLayout({ sidebar: open, sidebarWidth: clampWidth(width, SIDEBAR_WIDTH) })}
      header={<SidebarToggle />}
      scrolls={false}
      footer={
        <div className="flex flex-col">
          {/* The Family panel (seq 240 remainder G5): the sheets linked to
              the current sheet, with the analysis chains indented under
              their table — Prism's family folder, at the bottom of the
              Navigator. A click jumps to the sheet. */}
          <div className="border-t border-separator pt-2">
            <p className="px-2 text-small font-semibold text-secondary">Family</p>
            {family.length === 0 ? (
              <p className="px-2 py-1 text-small text-secondary">No linked sheets</p>
            ) : (
              <div className="max-h-40 overflow-y-auto">
                {family.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => select(entry.id)}
                    title={`${entry.section} — ${entry.label}`}
                    className={`flex w-full flex-col items-start rounded-md px-2 py-1 text-left hover:bg-control ${
                      entry.id === activeNodeId ? "bg-control font-medium" : ""
                    }`}
                    style={entry.depth === 0 ? undefined : { paddingLeft: 24 }}
                  >
                    <span className="w-full truncate text-regular">{entry.label}</span>
                    <span className="text-small text-secondary">{entry.section}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <Button
            variant="ghost"
            className="text-secondary"
            onClick={() => {
              const id = createFolder("Folder", "blue");
              setFocusedFolderId(id);
              setTimeout(() => setRenaming(`folder:${id}`));
            }}
          >
            <PlusCircleIcon className="size-4" />
            New Folder…
          </Button>
          <Button variant="ghost" className="text-secondary" onClick={() => openSelector({ kind: "new-table" })}>
            <PlusCircleIcon className="size-4" />
            New Table…
          </Button>
          <Button variant="ghost" className="text-secondary" onClick={() => createFigure()}>
            <PlusCircleIcon className="size-4" />
            New Figure…
          </Button>
          <Button variant="ghost" className="text-secondary" onClick={() => createInfoSheet()}>
            <PlusCircleIcon className="size-4" />
            New Info Sheet…
          </Button>
        </div>
      }
    >
      <ProjectSearch done={() => listRef.current?.focus()}>
      <div
        ref={listRef}
        role="tree"
        aria-label="Project"
        aria-activedescendant={activeRowDomId}
        data-focused-folder-id={liveFocusedFolderId ?? undefined}
        tabIndex={0}
        className="group px-2 pb-2 outline-none"
        onKeyDown={onKeyDown}
        onFocus={() => setListHot(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setListHot(false);
            hidePreview();
          }
        }}
        onContextMenu={(e) => {
          // The Menu key / Shift+F10 from the tree itself (focus stays on the
          // list, never on a row): open the active row's menu, as a right-click
          // on its row does. A press inside a row is that row's own menu.
          if ((e.target as HTMLElement).closest('[role="treeitem"]')) return;
          e.preventDefault();
          // Sweep 158: the Menu key on a folder row opens the folder
          // menu (rename/recolor/delete), as a right-click does.
          const folder = liveFocusedFolderId
            ? folders.find((f) => f.id === liveFocusedFolderId)
            : undefined;
          if (folder) return folderMenu(folder);
          const table = tables.find((t) => t.id === activeNodeId);
          if (table) return tableMenu(table);
          const sample = samples.find((s) => s.id === activeNodeId);
          if (sample) return sampleMenu(sample);
          const child = [...tables, ...samples].flatMap((t) => t.children).find((c) => c.id === activeNodeId);
          if (child) return childMenu(child);
          const node = [...infos, ...figures, ...orphaned].find((n) => n.id === activeNodeId);
          if (node) childMenu(node);
        }}
      >
        <div id="sidebar-row:ungrouped::" title="Drop a table here to take it out of its folder">
          <SectionTitle>Tables</SectionTitle>
        </div>
        {grouped.map(({ folder, tables: folderTables }) => (
          <SidebarItem
            key={folder.id}
            id={`sidebar-row:folder::${folder.id}`}
            icon={
              <span
                aria-hidden="true"
                className="block size-3 rounded-sm"
                style={{ backgroundColor: SHEET_HIGHLIGHT_STYLE[folder.color].swatch }}
              />
            }
            title={folder.name}
            suffix={`(${folderTables.length})`}
            selected={liveFocusedFolderId === folder.id}
            open={!folder.collapsed}
            onToggle={() => {
              // Sweep 161: focus the tree like selectFolder does, so
              // keyboard nav continues from the folder cursor.
              selectFolder(folder.id);
              toggleFolderCollapsed(folder);
            }}
            renaming={renaming === `folder:${folder.id}`}
            onRename={(name) => {
              const trimmed = name.trim();
              if (trimmed && trimmed !== folder.name) {
                if (folders.some((f) => f.id !== folder.id && f.name === trimmed)) {
                  // Sweep 158: mirror the sheet rename — the editor
                  // stays open and regains focus (selected) once the
                  // alert dismisses, instead of stranding the keyboard.
                  void alert(
                    "That name is already taken",
                    `Another folder is already called “${trimmed}”. Choose a different name — the rename was not applied.`,
                    "error",
                  ).then(() => {
                    const input =
                      listRef.current?.querySelector<HTMLInputElement>('input[aria-label="Name"]');
                    input?.focus();
                    input?.select();
                  });
                  return;
                }
                renameFolder(folder.id, trimmed);
              }
              setRenaming(null);
              listRef.current?.focus();
            }}
            onClick={() => {
              selectFolder(folder.id);
              toggleFolderCollapsed(folder);
            }}
            onDoubleClick={() => setTimeout(() => setRenaming(`folder:${folder.id}`))}
            onContextMenu={(e) => {
              e.preventDefault();
              folderMenu(folder);
            }}
            className={
              dropTarget?.kind === "folder" && dropTarget.id === folder.id ? "bg-accent/20" : ""
            }
          >
            {folderTables.map((table) => tableRow(table))}
          </SidebarItem>
        ))}
        {grouped.ungrouped.map((table) => tableRow(table))}
        {samples.map((sample) => (
          <SidebarItem
            key={sample.id}
            icon={<NodeIcon type="sample" />}
            tags={sample.tags?.map((c) => TAG_COLORS[c])}
            title={sample.name}
            selected={sheetSelected(sample.id)}
            highlight={highlightStyle(sample.highlight) ?? undefined}
            renaming={renaming === sample.id}
            onRename={(name) => rename(sample, name)}
            open={!collapsed.has(sample.id)}
            onToggle={(all) => setOpen(sample.id, collapsed.has(sample.id), all)}
            onClick={() => select(sample.id)}
            onDoubleClick={() => renameAfterClick(sample.id)}
            onContextMenu={(e) => {
              e.preventDefault();
              sampleMenu(sample);
            }}
            className={[rowClass(sample.id), familyClass(sample.id)].filter(Boolean).join(" ")}
            {...rowDnd("table", sample.id, null)}
            {...hoverPreview(sample.id)}
          >
            {sample.children.map((child) => (
              <SidebarItem
                key={child.id}
                icon={<NodeIcon type={child.type} glyph={child.glyph} />}
                tags={child.tags?.map((c) => TAG_COLORS[c])}
                title={child.name}
                titleText={`${child.name} — from ${sample.name}`}
                selected={sheetSelected(child.id)}
                highlight={highlightStyle(child.highlight) ?? undefined}
                renaming={renaming === child.id}
                onRename={(name) => rename(child, name)}
                onClick={() => select(child.id)}
                onDoubleClick={() => renameAfterClick(child.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  childMenu(child);
                }}
                className={[rowClass(child.id), frozenClass(child), familyClass(child.id)]
                  .filter(Boolean)
                  .join(" ")}
                {...rowDnd(
                  "child",
                  child.id,
                  sample.id,
                  child.type === "graph" ? { graphId: child.id, graphName: child.name } : undefined,
                )}
                {...hoverPreview(child.id)}
              />
            ))}
          </SidebarItem>
        ))}
        {infos.map((info) => (
          <SidebarItem
            key={info.id}
            id={`sidebar-row:info::${info.id}`}
            icon={<NodeIcon type="info" />}
            tags={info.tags?.map((c) => TAG_COLORS[c])}
            title={info.name}
            selected={sheetSelected(info.id)}
            className={familyClass(info.id)}
            renaming={renaming === info.id}
            suggestions={sheetTitles}
            onRename={(name) => rename(info, name)}
            onClick={() => select(info.id)}
            onDoubleClick={() => renameAfterClick(info.id)}
            onContextMenu={(e) => {
              e.preventDefault();
              childMenu(info);
            }}
            {...hoverPreview(info.id)}
          />
        ))}
        {figures.length > 0 && <SectionTitle>Figures</SectionTitle>}
        {figures.map((figure) => (
          <SidebarItem
            key={figure.id}
            id={`sidebar-row:figure::${figure.id}`}
            icon={<NodeIcon type="figure" />}
            tags={figure.tags?.map((c) => TAG_COLORS[c])}
            title={figure.name}
            selected={sheetSelected(figure.id)}
            highlight={highlightStyle(figure.highlight) ?? undefined}
            renaming={renaming === figure.id}
            suggestions={sheetTitles}
            onRename={(name) => rename(figure, name)}
            onClick={() => select(figure.id)}
            onDoubleClick={() => renameAfterClick(figure.id)}
            onContextMenu={(e) => {
              e.preventDefault();
              childMenu(figure);
            }}
            className={[frozenClass(figure), familyClass(figure.id)].filter(Boolean).join(" ")}
            {...hoverPreview(figure.id)}
          />
        ))}
        {orphaned.map((orphan) => (
          <SidebarItem
            key={orphan.id}
            id={`sidebar-row:${orphan.type}::${orphan.id}`}
            icon={<NodeIcon type={orphan.type} />}
            tags={orphan.tags?.map((c) => TAG_COLORS[c])}
            title={orphan.name}
            suffix="(orphaned)"
            selected={sheetSelected(orphan.id)}
            className={familyClass(orphan.id)}
            renaming={renaming === orphan.id}
            suggestions={sheetTitles}
            onRename={(name) => rename(orphan, name)}
            onClick={() => select(orphan.id)}
            onDoubleClick={() => renameAfterClick(orphan.id)}
            onContextMenu={(e) => {
              e.preventDefault();
              childMenu(orphan);
            }}
            {...hoverPreview(orphan.id)}
          />
        ))}
      </div>
      </ProjectSearch>
      {/* The drop outcome (seq 316), announced; and the hover/focus
          preview card (seq 327): facts always, a graph's cached
          thumbnail when it has rendered. Pointer-through, so it never
          steals the hover that dismisses it. */}
      <div role="status" aria-live="polite" data-testid="sidebar-announcer" className="sr-only">
        {announce}
      </div>
      {preview && nodes[preview.id] && (
        <div
          role="tooltip"
          aria-label={`Preview of ${nodes[preview.id].name}`}
          className="pointer-events-none fixed z-50 w-56 rounded-md border border-separator bg-control p-2 shadow-lg"
          style={{ left: preview.x, top: preview.y }}
        >
          <div className="flex items-center gap-1.5">
            <NodeIcon type={nodes[preview.id].type} />
            <span className="min-w-0 flex-1 truncate text-regular">{nodes[preview.id].name}</span>
          </div>
          {previewThumb && previewThumb.id === preview.id && (
            <img src={previewThumb.url} alt="" className="mt-1.5 max-h-28 w-full object-contain" />
          )}
          {sidebarPreviewLines(nodes[preview.id], {
            parentName: nodes[preview.id].parentId ? (nodes[nodes[preview.id].parentId!]?.name ?? null) : null,
            graphLabel: nodes[preview.id].graphType ? GRAPHS[nodes[preview.id].graphType!]?.label : undefined,
          }).map((line) => (
            <p key={line} className="mt-1 truncate text-small text-secondary">
              {line}
            </p>
          ))}
        </div>
      )}
    </SidePanel>
  );
}

/** A heading of the sidebar's list, as the Finder's (Favorites, Locations). */
function SectionTitle({ children }: { children: string }) {
  return <div className="px-2 pt-3 pb-1 text-small-strong text-secondary select-none">{children}</div>;
}
