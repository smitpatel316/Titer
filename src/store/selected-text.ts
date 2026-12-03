// The text element selected on a sheet (2.0.19 F13, Prism's Change >
// Selected Text), shared by the canvas views and the Graph/Figure menus:
// the menu acts on the selection, the views show it. One selection per
// window (a sheet is shown one at a time); switching sheets clears it.
// View-only: never saved, never undone — like the drawing selection
// (store/drawing-selection.ts), which this mirrors.
import * as React from "react";
import type { FigureTextElement, GraphTextElement } from "./types";

export type SelectedText =
  | { nodeId: string; kind: "graph"; element: GraphTextElement }
  | { nodeId: string; kind: "figure"; element: FigureTextElement; panelKey?: string };

export interface SelectedTextState {
  selection: SelectedText | null;
  /** The Selected Text dialog is open for the selection. */
  dialogOpen: boolean;
}

let state: SelectedTextState = { selection: null, dialogOpen: false };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function getSelectedText(): SelectedTextState {
  return state;
}

export function setSelectedText(selection: SelectedText | null) {
  if (
    state.selection?.nodeId === selection?.nodeId &&
    state.selection?.kind === selection?.kind &&
    (state.selection as { element?: string } | null)?.element === (selection as { element?: string } | null)?.element &&
    (state.selection as { panelKey?: string } | null)?.panelKey === (selection as { panelKey?: string } | null)?.panelKey
  )
    return;
  state = { ...state, selection };
  emit();
}

export function clearSelectedText() {
  if (!state.selection && !state.dialogOpen) return;
  state = { selection: null, dialogOpen: false };
  emit();
}

/** Open the Selected Text dialog for the current selection; a no-op with
 *  nothing selected (the menu stays dim then). */
export function openSelectedTextDialog() {
  if (!state.selection || state.dialogOpen) return;
  state = { ...state, dialogOpen: true };
  emit();
}

export function closeSelectedTextDialog() {
  if (!state.dialogOpen) return;
  state = { ...state, dialogOpen: false };
  emit();
}

/** The selection, for the Graph/Figure menus (which read it to enable
 *  their Selected Text… items) and the views (which show it). */
export function useSelectedText() {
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
