// The in-place update's non-modal status line (seq 692): while the
// ~137 MB update downloads (curl --max-time 900 in the shell), the
// status bar shows "Downloading Titer <version>…" instead of up to
// 15 minutes of silence after Update Now — and a second manual Check
// for Updates joining the in-flight run is no longer silent either,
// because the status it joins is on screen. `src/updates.ts` sets it
// around the download; the status bar renders it. Module-level state
// with listeners, like the flow flag, for `useSyncExternalStore`.

let updateStatus: string | null = null;

const listeners = new Set<() => void>();

/** Subscribe to update-status changes; returns the unsubscribe
 *  function (for `useSyncExternalStore`). */
export function subscribeUpdateStatus(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The status to show, or null when no update is downloading. */
export function getUpdateStatus(): string | null {
  return updateStatus;
}

/** Show `status` in the status bar, or clear it with null. */
export function setUpdateStatus(status: string | null): void {
  if (updateStatus === status) return;
  updateStatus = status;
  for (const listener of listeners) listener();
}
