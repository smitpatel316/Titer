// Tabs (TITER-468, 2.0.16): the pure half of the open-into-tabs rules.
// The load paths themselves live in src/store/use-document.ts
// (`applyProjectText`, `loadRemote`); this module holds what checks.ts
// can pin without a window.
//
// (c) Run-on-open: a load aimed at a background tab defers its
// run-on-open scripts until that tab becomes active — then they run
// once. A load into the active tab (or with no tab aim, which is the
// active tab) runs them at once, as before.
//
// (d) Remote/cloud opens land in the active tab — a local open takes a
// blank window or a new tab instead — so a remote open must ask first
// when the active tab has unsaved changes: the same save / discard /
// cancel question a close would ask. Callers that already asked (Revert
// to Saved, the conflict dialog's reload) pass alreadyConfirmed.

/** Whether a load's run-on-open scripts wait for the tab to become
 *  active. `targetTabId` is the tab the load is aimed at, or undefined
 *  for a load into the active tab. */
export function shouldDeferRunOnOpen(targetTabId: string | undefined, activeTabId: string): boolean {
  return targetTabId !== undefined && targetTabId !== activeTabId;
}

/** Whether a remote open into the active tab must ask before replacing
 *  its project. A clean active tab needs no question, and a caller that
 *  already asked (Revert, the conflict dialog's reload) must not ask
 *  twice. */
export function remoteOpenNeedsConfirm(options: { alreadyConfirmed: boolean; isDirty: boolean }): boolean {
  return !options.alreadyConfirmed && options.isDirty;
}
