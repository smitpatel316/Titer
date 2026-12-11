// Save-failure episodes (seq 694): a persistent save failure — full disk,
// read-only folder, moved file — used to re-alert modally on every autosave,
// ~10 s after each edit burst, while the user was trying to fix the problem.
// A failure episode is the stretch from a tab's first failed save until its
// next successful one: a silent (autosave / quit-save) failure alerts only
// at the start of an episode, a manual failure always alerts immediately,
// and the status bar carries the latest failure for as long as the episode
// lasts, so the state is never invisible between alerts.
//
// Pure module state, one window's worth: the document hook records failures
// and clears them on success; the status bar subscribes and renders the
// active tab's failure. Kept out of the project store — this is save
// plumbing, not document state, and it must never serialize into a file.

let failures: Readonly<Record<string, string>> = {};
const listeners = new Set<() => void>();

const emit = () => {
  for (const listener of listeners) listener();
};

/** Subscribe to failure changes (the status bar, via useSyncExternalStore).
 *  Returns the unsubscribe. */
export function subscribeSaveFailures(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** One tab's current save failure, or null when its last save succeeded
 *  (or it never failed). */
export function saveFailureFor(tabId: string): string | null {
  return failures[tabId] ?? null;
}

/** Record a failed save for a tab and say whether it should alert. A manual
 *  save (`silent` false) always alerts — the user just asked and is waiting
 *  on the answer. A silent save alerts only when it opens a new episode;
 *  repeats inside the episode just refresh the status-bar message. */
export function noteSaveFailure(tabId: string, silent: boolean, message: string): boolean {
  const episodeActive = tabId in failures;
  if (failures[tabId] !== message) {
    failures = { ...failures, [tabId]: message };
    emit();
  }
  return !silent || !episodeActive;
}

/** A successful save ends the tab's failure episode: the status-bar
 *  indicator clears, and the next failure alerts as a new episode. */
export function clearSaveFailure(tabId: string): void {
  if (!(tabId in failures)) return;
  const next = { ...failures };
  delete next[tabId];
  failures = next;
  emit();
}
