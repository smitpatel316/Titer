// The non-modal "opening a project" status line: while a large `.hlx`
// parses in the worker (lib/project-parse), the status bar shows
// "Opening <file>…" (with progress) instead of the window freezing for
// the whole parse. Module-level state with listeners, like update-status,
// for `useSyncExternalStore`.

let openingStatus: string | null = null;

const listeners = new Set<() => void>();

/** Subscribe to opening-status changes; returns the unsubscribe
 *  function (for `useSyncExternalStore`). */
export function subscribeOpeningStatus(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The status to show, or null when no project is opening. */
export function getOpeningStatus(): string | null {
  return openingStatus;
}

/** Show `status` in the status bar, or clear it with null. */
export function setOpeningStatus(status: string | null): void {
  if (openingStatus === status) return;
  openingStatus = status;
  for (const listener of listeners) listener();
}
