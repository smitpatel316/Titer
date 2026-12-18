// Discard-confirm for opening a project over unsaved work (sweep 135).
//
// The converter's re-check keyed on whole-state identity: ANY state
// replacement while the native confirm was queued — an active-node
// switch, a selector/undo-notice/recent-list change, a save
// completing — reopened the identical confirm even when no unsaved
// content had changed, with no attempt bound, and a tab switch
// mid-confirm silently retargeted the discard/load to the other tab
// under the same generic wording.
//
// The comparator that means "unsaved content changed" is the store's
// `revision`, bumped only on mutating actions — with one exception
// (sweep 136): `relocate` rebases linked-image refs and moves
// `filePath` without bumping revision, so the snapshot also carries
// `filePath` and a change there re-confirms too. So: snapshot
// {revision, isDirty, tabId, filePath}, confirm, and re-confirm only
// when the revision or filePath moved while the same tab is still
// dirty. A tab switch
// aborts (the confirm never named that tab's work), a project that
// went clean proceeds (nothing left to discard), and the attempts
// are bounded like the dataset-manager re-confirm (3): a revision
// that keeps moving under the confirm aborts instead of chasing it,
// and the caller keeps the current project.

/** The slice of project state the discard decision reads. */
export interface DirtySnapshot {
  /** Content revision, bumped only on mutating actions. */
  revision: number;
  isDirty: boolean;
  /** The tab the confirm is about; a switch aborts. */
  tabId: string;
  /** The project's file path (sweep 136): `relocate` rebases
   *  linked-image refs and moves this without bumping `revision`,
   *  so a change mid-confirm re-confirms like a revision bump.
   *  Optional for callers that cannot name it. */
  filePath?: string | null;
}

/** True when the caller may discard/load: the project was clean, or
 *  the user confirmed discarding exactly the dirty revision that is
 *  still current. False keeps the current project (declined, tab
 *  switched, or the revision kept moving past the attempt bound).
 *  The caller must load synchronously on a true return, so no edit
 *  can land between the final snapshot and the load. */
export async function confirmDiscardDirty(opts: {
  snapshot: () => DirtySnapshot;
  confirm: () => Promise<boolean>;
  maxAttempts?: number;
}): Promise<boolean> {
  const first = opts.snapshot();
  if (!first.isDirty) return true;
  const maxAttempts = opts.maxAttempts ?? 3;
  let confirmedRevision = first.revision;
  let confirmedFilePath = first.filePath;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (!(await opts.confirm())) return false;
    const now = opts.snapshot();
    if (now.tabId !== first.tabId) return false;
    if (!now.isDirty) return true;
    if (now.revision === confirmedRevision && now.filePath === confirmedFilePath) return true;
    // An edit (or a relocate rebasing linked-image refs, sweep 136)
    // landed while the confirm was queued: the confirm the user just
    // answered never named that work. Confirm again against the new
    // revision/filePath, within the bound.
    confirmedRevision = now.revision;
    confirmedFilePath = now.filePath;
  }
  return false;
}
