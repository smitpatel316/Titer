// Quit-save (Plane seq 281, BUG-REPORT #19 remainder): the pure half.
// The close path itself lives in src/store/use-document.ts
// (`confirmDiscardWithAutosave`); this module holds what checks.ts can pin
// without a window — when a quit-save (and a post-settle re-save) is allowed.
//
// A run-on-close script change counts as dirty for the FIRST check even
// when its commit is still in flight after the bounded wait (Issue 19):
// the project IS dirty, even if `latest.current` has not caught up yet.
// It must NOT count again for the post-settle re-check: the first save
// already covered the script change, and a commit landing in between
// re-dirties the store (`applyScript` sets `isDirty`), so OR-ing the
// script change again unconditionally triggers a redundant second disk
// write / Box upload on close after any runOnClose script edit.

/** What the quit-save decision reads: the autosave toggle, whether a
 *  run-on-close script changed the project, the store's dirty flag, whether
 *  there is a local path or remote handle to write to, whether a sync
 *  conflict is open, and whether saving would prompt (autosave never
 *  prompts). */
export interface QuitSaveState {
  autosaveEnabled: boolean;
  scriptChanged: boolean;
  isDirty: boolean;
  hasTarget: boolean;
  hasConflict: boolean;
  wouldPrompt: boolean;
}

/** Whether a quit-save may run for this state. `includeScriptChange` is
 *  true for the first check — a script change whose commit is still in
 *  flight counts as dirty — and false for the post-settle re-check, where
 *  only a store that is actually dirty again (a result or commit landing
 *  during the settle) earns a second save. */
export function isQuitSaveAllowed(state: QuitSaveState, includeScriptChange = true): boolean {
  if (!state.autosaveEnabled) return false;
  if (includeScriptChange ? !(state.scriptChanged || state.isDirty) : !state.isDirty) return false;
  if (!state.hasTarget) return false;
  if (state.hasConflict) return false;
  if (state.wouldPrompt) return false;
  return true;
}
