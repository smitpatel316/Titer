// Persistent load warnings (seq 728): what in an opened project couldn't
// be read as it was — an unreadable panel, a linked image Titer can't
// display yet, a repaired value — used to surface once as a modal alert
// on open and then be gone, so the one moment to read it was the moment
// the user least wanted a dialog. Now the issues persist per tab in the
// status bar (a warning count that opens the full list) until the user
// dismisses them or the tab loads something else, and opening a project
// no longer alerts modally for them.
//
// Pure module state, one window's worth, like save-status.ts: the
// document hook records a load's issues; the status bar subscribes and
// renders the active tab's warnings. Kept out of the project store —
// this is open-time plumbing, not document state, and it must never
// serialize into a file.

let warnings: Readonly<Record<string, readonly string[]>> = {};
const listeners = new Set<() => void>();

const emit = () => {
  for (const listener of listeners) listener();
};

/** Subscribe to warning changes (the status bar, via
 *  useSyncExternalStore). Returns the unsubscribe. */
export function subscribeLoadWarnings(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const NONE: readonly string[] = [];

/** One tab's current load warnings, or an empty list when its project
 *  loaded cleanly (or the warnings were dismissed). The empty list is a
 *  stable reference, so useSyncExternalStore doesn't loop on it. */
export function loadWarningsFor(tabId: string): readonly string[] {
  return warnings[tabId] ?? NONE;
}

/** Record a load's issues for a tab, replacing whatever the tab carried:
 *  the tab holds a different project now, and the old project's warnings
 *  don't describe it. An empty list (a clean load) clears the tab. */
export function setLoadWarnings(tabId: string, messages: readonly string[]): void {
  if (messages.length === 0) {
    clearLoadWarnings(tabId);
    return;
  }
  warnings = { ...warnings, [tabId]: [...messages] };
  emit();
}

/** The user has read the tab's warnings (or a clean load superseded
 *  them): the status-bar indicator clears. */
export function dismissLoadWarnings(tabId: string): void {
  clearLoadWarnings(tabId);
}

/** Drop a tab's warnings without ceremony — a clean load, an import
 *  replacing the tab's project, a closed tab. */
export function clearLoadWarnings(tabId: string): void {
  if (!(tabId in warnings)) return;
  const next = { ...warnings };
  delete next[tabId];
  warnings = next;
  emit();
}
