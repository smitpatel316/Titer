// Drag a table onto a graph (seq 316): the drag session shared by the
// sidebar (where the table row is picked up, on the sidebar's existing
// pointer-based reorder drag) and the graph view (the drop target,
// marked `data-graph-source-drop`). Mirrors lib/figure-drag: the state
// lives outside React, the graph view registers the drop handler that
// applies the drop, and the sidebar calls it on pointer-up — returning
// the message it announces (added, or why refused).
import * as React from "react";
import type { DraggedTable } from "./navigator-zoom";

export interface GraphSourceDragState {
  source: DraggedTable | null;
  targetGraphId: string | null;
}

let state: GraphSourceDragState = { source: null, targetGraphId: null };
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export function subscribeGraphSourceDrag(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getGraphSourceDrag(): GraphSourceDragState {
  return state;
}

/** The graph view reads the drag through this hook, to ring its canvas. */
export function useGraphSourceDrag(): GraphSourceDragState {
  return React.useSyncExternalStore(subscribeGraphSourceDrag, getGraphSourceDrag);
}

export function beginGraphSourceDrag(source: DraggedTable): void {
  state = { source, targetGraphId: null };
  emit();
}

export function setGraphSourceTarget(graphId: string | null): void {
  if (state.targetGraphId === graphId) return;
  state = { ...state, targetGraphId: graphId };
  emit();
}

export function endGraphSourceDrag(): void {
  if (!state.source && !state.targetGraphId) return;
  state = { source: null, targetGraphId: null };
  emit();
}

/** The graph under a pointer position, from its drop-target marking. */
export function graphSourceDropTargetFromPoint(x: number, y: number): string | null {
  const el = document.elementFromPoint(x, y) as HTMLElement | null;
  const zone = el?.closest?.("[data-graph-source-drop]") as HTMLElement | null;
  return zone?.dataset.graphId ?? null;
}

/** The mounted graph view's drop handler: applies the drop and returns
 *  the announcement (added, or the refusal's reason). One graph view
 *  is mounted at a time, so one handler is enough. */
export type GraphSourceDropHandler = (source: DraggedTable, graphId: string) => string;

let dropHandler: GraphSourceDropHandler | null = null;

export function registerGraphSourceDropHandler(handler: GraphSourceDropHandler | null): void {
  dropHandler = handler;
}

export function getGraphSourceDropHandler(): GraphSourceDropHandler | null {
  return dropHandler;
}
