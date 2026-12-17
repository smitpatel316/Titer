// Clean-launch confirmation + crash-loop rollback (Lane B).
//
// The swap helper keeps the previous bundle as `<app>.titer-update-backup`
// and writes a pending marker beside it (both outside the bundle, so
// they survive the swap). Every launch while the marker is present
// bumps a crash counter in the shell's setup hook; a launch that
// reaches interactive use (the frontend mounted) confirms clean —
// only then are the backup and markers deleted. Three launches dying
// before confirmation is a crash loop: this module offers the rollback
// the backup was kept for. Every failure here is loud (alert + log)
// and deletes nothing it cannot replace: the backup is removed only by
// a confirmed clean launch or by the rollback swap itself.
import {
  alert,
  askToRollbackUpdate,
  discardPendingUpdate,
  firstLaunchCheckForRollback,
  isNative,
  markCleanLaunch,
  quitApp,
  rollbackUpdate,
  updatePendingState,
  type UpdatePendingState,
} from "../native";

/** Consecutive unconfirmed launches that count as a crash loop. The
 *  counter increments once per launch that found the pending marker
 *  (shell setup), so reaching the threshold means this many launches
 *  in a row died before the frontend ever confirmed one clean. */
export const CRASH_LOOP_THRESHOLD = 3;

export type LaunchUpdateDecision = "none" | "confirm-clean" | "offer-rollback" | "backup-missing";

/** Pure decision over one pending-state read. `backup-missing` is its
 *  own verdict (not a rollback offer): with no backup there is nothing
 *  to roll back to, so the caller says that plainly and discards only
 *  the markers. */
export function decideLaunchUpdate(state: UpdatePendingState): LaunchUpdateDecision {
  if (!state.pending) return "none";
  if (!state.backupPresent) return "backup-missing";
  if (state.crashes >= CRASH_LOOP_THRESHOLD) return "offer-rollback";
  return "confirm-clean";
}

/** The seams the launch watch runs through, so tests drive the whole
 *  flow with fakes. Production passes the real shell wrappers. */
export interface UpdateRollbackDeps {
  isNative: boolean;
  /** Whether this window is the launch's first (the shell's
   *  rollback first-launch check — its own per-launch claim,
   *  independent of the daily update check's, so the daily check
   *  asking first can never starve the watch): the watch runs there
   *  alone, so a restored multi-window session cannot stack rollback
   *  dialogs or race the clean-launch confirmation. Optional so older
   *  fakes keep compiling; absent means "run" (single-window tests). */
  isFirstWindow?: () => Promise<boolean>;
  pendingState: () => Promise<UpdatePendingState>;
  markCleanLaunch: () => Promise<void>;
  discardPending: () => Promise<void>;
  askToRollback: (version: string, crashes: number) => Promise<boolean>;
  rollback: () => Promise<string>;
  quitApp: () => Promise<unknown>;
  alert: (title: string, message: string, kind?: "info" | "warning" | "error") => Promise<void>;
  logError: (message: string) => void;
}

const defaultDeps: UpdateRollbackDeps = {
  isNative,
  isFirstWindow: firstLaunchCheckForRollback,
  pendingState: updatePendingState,
  markCleanLaunch,
  discardPending: discardPendingUpdate,
  askToRollback: askToRollbackUpdate,
  rollback: rollbackUpdate,
  quitApp,
  alert,
  logError: (m) => console.error(m),
};

/** Runs once per launch, after the app shell mounted (interactive):
 *  confirms the clean launch, or — at the crash-loop threshold —
 *  offers the rollback. A state read that fails is logged, never
 *  thrown: a broken marker must not break startup, and an unconfirmed
 *  swap simply retries next launch (the backup stays put meanwhile).
 *  Returns the decision taken, for tests and the activity log. */
export async function watchUpdateRollbackOnLaunch(
  deps: UpdateRollbackDeps = defaultDeps,
): Promise<LaunchUpdateDecision | "unavailable"> {
  if (!deps.isNative) return "none";
  try {
    if (deps.isFirstWindow && !(await deps.isFirstWindow())) return "none";
  } catch (err) {
    deps.logError(`[update] first-window check failed: ${String(err)}`);
    return "unavailable";
  }
  let state: UpdatePendingState;
  try {
    state = await deps.pendingState();
  } catch (err) {
    deps.logError(`[update] clean-launch state could not be read: ${String(err)}`);
    return "unavailable";
  }
  const decision = decideLaunchUpdate(state);
  try {
    if (decision === "offer-rollback") {
      const version = state.version ?? "the update";
      if (await deps.askToRollback(version, state.crashes)) {
        try {
          await deps.rollback();
        } catch (err) {
          await deps.alert(
            "Couldn't Roll Back the Update",
            `Titer ${version} could not be put back automatically (${String(err)}). Your current Titer is untouched — the previous version's backup is still beside the app, and the release page has downloads if you need one.`,
            "warning",
          );
          return decision;
        }
        await deps.quitApp();
        return decision;
      }
      // Keeping this version: fall through to the clean confirmation,
      // which removes the backup — the dialog said it would.
    }
    if (decision === "backup-missing") {
      const version = state.version ?? "the update";
      await deps.alert(
        "Couldn't Roll Back the Update",
        `Titer ${version} was installed, but the previous version's backup is missing, so Titer can't put it back automatically. This version keeps running. If it misbehaves, download the release from GitHub instead.`,
        "warning",
      );
      await deps.discardPending();
      return decision;
    }
    if (decision === "confirm-clean" || decision === "offer-rollback") {
      await deps.markCleanLaunch();
    }
  } catch (err) {
    deps.logError(`[update] clean-launch handling failed: ${String(err)}`);
  }
  return decision;
}
