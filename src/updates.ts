// Whether a newer Titer is out, and installing it in place: the channel
// manifest (src/lib/channel.ts) against this version. Checked quietly at
// launch (at most once a day per version — a newer release than the one
// already offered still prompts inside the day) and from
// Titer ▸ Check for Updates….
// "Update Now" downloads the release, checks it, swaps the app bundle in,
// and relaunches; the second launch is quiet. On Linux, or when no
// installable asset is published, the offer opens the releases page
// instead — the manual download Titer used to do for every platform.
//
// Nov 27 2026 (2.0.3): Check for Updates failed on every run and took
// the user to GitHub instead. The channel was healthy and named a 2.0.3
// zip — but the zip was stamped 2.0.1 (package.json was never bumped for
// 2.0.2/2.0.3), so the shell's version-stamp guard refused the swap and
// the install-failure branch opened the releases page without asking.
// Two fixes: the version pins are bumped with every release (so the
// stamp matches the manifest), and a failed install now explains itself
// and offers the manual download as an explicit choice — GitHub opens
// only when the user says so, or when the channel itself is unreachable
// (the last-resort fallback below).
import {
  alert,
  appVersion,
  applyUpdate,
  askToDownloadManually,
  askToRetryUpdate,
  askToUpdate,
  downloadUpdate,
  firstLaunchCheck,
  isNative,
  openLink,
  quitApp,
} from "./native";
import { assetForArch, currentArch, currentPlatform, decideUpdate, fetchChannelManifest, isMacOs, lastChannelFetchError, lastChannelManifestWasCached, latestManifestVersion, signatureVerdictAllowsInstall, verifyAssetSignature, type ArchLabel, type ChannelManifest, type SelectedAsset, type SignatureVerdict } from "./lib/channel";
import { isNewer, isValidVersion, latestVersion } from "./lib/version";
import { readStored, writeStored } from "./lib/stored";
import { loadAutoUpdateCheck } from "./lib/preferences";
import { setUpdateStatus } from "./lib/update-status";
import { launchDialogQueue } from "./lib/launch-dialog-queue";
import { recordUpdateStage, type UpdateOutcome, type UpdateStage } from "./lib/telemetry-reliability";

const CHECKED_KEY = "titer.updatesCheckedAt";
/** The version the last completed check already surfaced: the version it
 *  offered (accepted or dismissed), or the manifest's latest when it found
 *  this install up to date. The daily throttle is version-aware against
 *  it: the same version is not offered twice in a day, but a newer release
 *  than this one still prompts (Dec 3 2026: a dismissed 2.0.18 offer
 *  suppressed the 2.0.19/2.0.20 prompts for the whole 24 h window). */
const OFFERED_KEY = "titer.updatesOfferedVersion";
const DAY = 24 * 60 * 60 * 1000;

/** The seams checkForUpdates runs through, so the tests can drive the
 *  whole flow — offer, install, failure — without a shell. Production
 *  passes the real native/channel functions; the tests pass fakes. */
export interface UpdateDeps {
  isNative: boolean;
  isMacOs: () => boolean;
  /** The exact platform for the manifest block decision (lane L5):
   *  "windows" must read the windows block, not linux. Optional so
   *  older fakes keep compiling; absent means the legacy boolean
   *  behaviour (mac/linux). */
  currentPlatform?: () => "macos" | "windows" | "linux";
  appVersion: () => Promise<string>;
  fetchChannelManifest: () => Promise<ChannelManifest | null>;
  lastChannelFetchError: () => string | null;
  /** Whether the manifest the last fetch returned came from the local
   *  cache after the live fetch failed (BUG-133): a stale manifest is
   *  not a verdict. Optional so older fakes keep compiling; absent
   *  means "not cached". */
  lastChannelManifestWasCached?: () => boolean;
  /** Records the version a completed check surfaced, for the
   *  version-aware daily throttle (OFFERED_KEY): the offered version
   *  when an offer is made, the manifest's latest when the install is
   *  up to date. Optional so older fakes keep compiling; absent means
   *  "do not record". */
  noteOfferedVersion?: (version: string) => void;
  /** Reliability telemetry (Round 10 Lane C): one updater stage
   *  outcome (check/download/install/relaunch × ok/fail) for the
   *  opt-in rollup. Optional so older fakes keep compiling; absent
   *  means "do not record". The production recorder is consent-
   *  checked and fail-silent (never throws to this flow). */
  noteUpdateStage?: (stage: UpdateStage, outcome: UpdateOutcome) => void;
  /** The launch dialog queue turn (seq 693): the quiet launch check's
   *  prompt presents last, after recovery/consent/Welcome/guide/What's
   *  New; a manual check (quiet=false) presents immediately. Resolves
   *  with the release to call when the prompt flow settles. Optional so
   *  older fakes keep compiling; absent means present immediately. */
  launchTurn?: (quiet: boolean) => Promise<() => void>;
  latestVersion: () => Promise<unknown>;
  askToUpdate: (version: string, forced: boolean, installable: boolean, manualReason?: string) => Promise<boolean>;
  askToDownloadManually: (version: string, detail: string) => Promise<boolean>;
  askToRetryUpdate: (version: string, detail: string) => Promise<boolean>;
  downloadUpdate: () => Promise<string>;
  applyUpdate: (path: string, version: string) => Promise<string>;
  /** Shows (or clears, with null) the non-modal status-bar line while
   *  the update downloads (seq 692). Optional so older fakes keep
   *  compiling; absent means no status is shown. */
  setUpdateStatus?: (status: string | null) => void;
  /** This Mac's arch label for per-arch asset selection (Lane B).
   *  Optional so older fakes keep compiling; absent means `unknown`,
   *  which against a per-arch manifest selects no asset (safe) and
   *  against a legacy manifest selects the legacy asset as before. */
  hostArch?: () => Promise<ArchLabel>;
  /** The publisher-signature verdict for the selected asset (Lane B).
   *  Optional so older fakes keep compiling; absent means the real
   *  pinned-key policy from lib/channel. */
  verifyAssetSignature?: (manifest: ChannelManifest, selection: SelectedAsset) => Promise<SignatureVerdict>;
  openLink: (link: "releases") => void;
  alert: (title: string, message: string, kind?: "info" | "warning" | "error") => Promise<void>;
  quitApp: () => Promise<unknown>;
  /** How long after a forced quit is requested (or a forced dialog
   *  fails to present) before the forced dialog is presented again
   *  (sweep 132). Optional so older fakes keep compiling; absent
   *  means the production delay. The tests pass ~0 so the re-prompt
   *  is observable without waiting it out. */
  forcedRepromptDelayMs?: number;
}

const defaultDeps: UpdateDeps = {
  isNative,
  isMacOs,
  currentPlatform,
  appVersion,
  fetchChannelManifest,
  lastChannelFetchError,
  lastChannelManifestWasCached,
  noteOfferedVersion: (version) => writeStored(OFFERED_KEY, version),
  noteUpdateStage: (stage, outcome) => recordUpdateStage(stage, outcome),
  launchTurn: (quiet) => (quiet ? launchDialogQueue.whenGranted("update") : Promise.resolve(() => {})),
  latestVersion,
  askToUpdate,
  askToDownloadManually,
  askToRetryUpdate,
  downloadUpdate,
  applyUpdate,
  setUpdateStatus,
  hostArch: currentArch,
  verifyAssetSignature: (manifest, selection) => verifyAssetSignature(manifest, selection),
  openLink,
  alert,
  quitApp,
};

/** `quiet`: say something only when a newer version is out (the launch check).
 *  Returns whether the check reached a decision (an offer, up-to-date, or
 *  paused): false when it never got an answer (offline with nothing cached),
 *  so the daily check can try again on the next launch instead of consuming
 *  the day (CC-m8).
 *  Overlapping checks share one in-flight run (BUG-133): the daily launch
 *  check and a manual check racing on `lastFetchError` and
 *  `Titer-update.zip` now join the same promise instead of fetching and
 *  downloading twice. Joining is not silent while a download runs: the
 *  status bar shows "Downloading Titer <version>…" (seq 692). */
let inFlightCheck: Promise<boolean> | null = null;

export async function checkForUpdates(quiet = false, deps: UpdateDeps = defaultDeps): Promise<boolean> {
  if (!deps.isNative) return false;
  if (inFlightCheck) return inFlightCheck;
  const run = runCheckForUpdates(quiet, deps);
  inFlightCheck = run;
  try {
    return await run;
  } finally {
    if (inFlightCheck === run) inFlightCheck = null;
  }
}

async function runCheckForUpdates(quiet: boolean, deps: UpdateDeps): Promise<boolean> {
  // The channel fetch's failure reason, captured while it is from this
  // check: the catch below shows it instead of only blaming the
  // connection (the P0's fetch failed while the network was fine).
  let channelError: string | null = null;
  try {
    const current = await deps.appVersion();
    const manifest = await deps.fetchChannelManifest();
    channelError = deps.lastChannelFetchError();
    if (manifest && (deps.lastChannelManifestWasCached?.() ?? false) && channelError) {
      // The live fetch failed and this manifest is the stale local
      // cache: it says nothing about the current version (BUG-133).
      // Surface the fetch error instead of a verdict from stale bytes
      // — never "up to date" — and record no decision, so the daily
      // check tries again on the next launch.
      if (!quiet) {
        await deps.alert(
          "Couldn't Check for Updates",
          `Could not reach the update channel (${channelError}). If your internet connection is fine, the update service may be down — try again later.`,
        );
      }
      deps.noteUpdateStage?.("check", "fail");
      return false;
    }
    if (manifest) {
      await checkAgainstManifest(current, manifest, quiet, deps);
      deps.noteUpdateStage?.("check", "ok");
      return true;
    }
    // No channel yet (or offline with nothing cached): the branch's
    // package.json, as before — an optional offer and a manual download.
    // This is the ONLY path that opens GitHub without an in-place
    // update to offer: the channel itself is unreachable, so there is
    // nothing to install in place, and the dialog says so.
    const latest = await deps.latestVersion();
    // Low#161: validate BEFORE comparing — isNewer reads a malformed core
    // segment as 0, so "3.0.x" compared newer than any 2.x and was offered
    // (and recorded) without ever reaching the malformed branch below.
    if (typeof latest === "string" && isValidVersion(latest) && isNewer(latest, current)) {
      const reason = channelError
        ? `The update channel couldn't be reached (${channelError}), so Titer can't check for an in-place update.`
        : "The update channel couldn't be reached, so Titer can't check for an in-place update.";
      const offered = latest.replace(/^v/i, "");
      // The fallback offer surfaces a version too: record it, so the
      // daily throttle treats it like any other offer.
      deps.noteOfferedVersion?.(offered);
      const releaseTurn = deps.launchTurn ? await deps.launchTurn(quiet) : () => {};
      try {
        if (await deps.askToUpdate(offered, false, false, reason)) deps.openLink("releases");
      } finally {
        releaseTurn();
      }
      // The offer came from the GitHub fallback because the channel
      // itself was unreachable: the check stage failed even though
      // the fallback produced a decision.
      deps.noteUpdateStage?.("check", "fail");
      return true;
    }
    if (channelError) {
      // The channel fetch failed and the fallback names nothing newer:
      // "up to date" here would be a verdict from a failed fetch — a
      // captive portal answering both hosts, a proxy error body, or a
      // malformed fallback (no string version) all land here, and the
      // channel may still hold a newer (or forced) release the fallback
      // cannot see. Never say up to date from a failed fetch: the manual
      // check says it couldn't check, the quiet launch check stays
      // silent, and returning false records no decision, so the daily
      // check tries again on the next launch instead of consuming the
      // day on a non-answer (the stale-cache guard above, same rule).
      if (!quiet) {
        await deps.alert(
          "Couldn't Check for Updates",
          `Could not reach the update channel (${channelError}). Check your internet connection and try again.`,
        );
      }
      deps.noteUpdateStage?.("check", "fail");
      return false;
    }
    if (typeof latest !== "string" || !isValidVersion(latest)) {
      // A malformed fallback version is not a verdict: saying "up to
      // date" here hid a broken read behind a false all-clear. Fail
      // loud and record no decision, so the next launch retries.
      if (!quiet) {
        const shown = typeof latest === "string" ? latest.slice(0, 60) : typeof latest;
        await deps.alert(
          "Couldn't Check for Updates",
          `The latest version read was malformed (${shown}), so Titer can't tell whether an update is out. Check your internet connection and try again.`,
        );
      }
      deps.noteUpdateStage?.("check", "fail");
      return false;
    } else if (!quiet) {
      await deps.alert("Titer is up to date", `Version ${current} is the latest.`, "info");
    }
    deps.noteUpdateStage?.("check", "ok");
    return true;
  } catch (err) {
    if (!quiet) {
      const detail = channelError
        ? `Could not reach the update channel (${channelError}) or GitHub (${String(err)}). If your internet connection is fine, the update service may be down — try again later.`
        : `${String(err)} Try again later. If this keeps failing, the update service or your connection may be down.`;
      await deps.alert("Couldn't Check for Updates", detail);
    }
    deps.noteUpdateStage?.("check", "fail");
    return false;
  }
}

/** The selections whose publisher signature must allow install
 *  before an installable offer (sweep 135). Normally just the
 *  selected asset. But a both-flat manifest with an unknown page
 *  arch selects nothing (or only the legacy asset) while the shell
 *  resolves its own arch and downloads that flat entry — either
 *  flat asset could be its pick, so BOTH must verify; the old gate
 *  ran only on a selection and skipped this installable offer
 *  entirely, leaving the shell's download-time refusal as the
 *  first word. */
function selectionsToVerify(manifest: ChannelManifest, selection: SelectedAsset | null): SelectedAsset[] {
  if (
    manifest.updateByArch === undefined &&
    manifest.updateArm64 !== undefined &&
    manifest.updateX64 !== undefined &&
    (selection === null || selection.archLabel === "legacy")
  ) {
    return [
      { asset: manifest.updateArm64, archLabel: "arm64" },
      { asset: manifest.updateX64, archLabel: "x64" },
    ];
  }
  return selection ? [selection] : [];
}

/** The first refusing signature verdict among `selections`, or null
 *  when every verdict allows install (sweep 135). */
async function refusingSignatureVerdict(
  manifest: ChannelManifest,
  selections: SelectedAsset[],
  deps: UpdateDeps,
): Promise<SignatureVerdict | null> {
  for (const selection of selections) {
    const verdict = await (deps.verifyAssetSignature?.(manifest, selection) ??
      verifyAssetSignature(manifest, selection));
    if (!signatureVerdictAllowsInstall(verdict)) return verdict;
  }
  return null;
}

async function checkAgainstManifest(current: string, manifest: ChannelManifest, quiet: boolean, deps: UpdateDeps) {
  const platform = deps.currentPlatform?.();
  const state = decideUpdate(current, manifest, deps.isMacOs(), platform);
  if (state.kind === "quiet") {
    // Up to date: the manifest's latest is the version this install
    // already has. Record it, so a newer release inside the 24 h window
    // still prompts instead of being throttled away unnoticed.
    deps.noteOfferedVersion?.(latestManifestVersion(manifest, deps.isMacOs(), platform));
    if (!quiet) await deps.alert("Titer is up to date", `Version ${current} is the latest.`, "info");
    return;
  }
  if (state.kind === "disabled") {
    // Paused: record the manifest's latest as offered, so the
    // version-aware daily throttle stops re-running the check on
    // every launch while the pause holds — and stay quiet on the
    // launch check, one paused alert per version per day, like an
    // offer. (Cycle 77: the version-aware bypass re-runs the check
    // whenever the channel names a newer version, and this branch
    // alerted unconditionally without ever advancing OFFERED_KEY,
    // so the alert fired on EVERY launch for the whole pause.)
    deps.noteOfferedVersion?.(latestManifestVersion(manifest, deps.isMacOs(), platform));
    if (!quiet)
      await deps.alert("Titer Updates Paused", `${state.message} You can run Check for Updates… again later to re-check.`, "info");
    return;
  }
  // The offer is made now, accepted or dismissed: record the version
  // first, so the daily throttle knows this version was already surfaced
  // and does not offer it again today — while a newer release still can.
  deps.noteOfferedVersion?.(state.version);
  // Present last in the launch dialog queue (seq 693), and hold the turn
  // through the install flow so its native dialogs don't stack over a
  // launch dialog either. A manual check takes no turn.
  const releaseTurn = deps.launchTurn ? await deps.launchTurn(quiet) : () => {};
  try {
    if (state.kind === "forced") {
      await presentForcedUpdate(state.version, manifest, deps);
      return;
    }
    // Lane B: select this Mac's asset and check its publisher signature
    // BEFORE offering an in-place install. A per-arch manifest offers
    // only this arch's entry (never the other arch's zip); a signature
    // verdict that refuses (bad, malformed, signed-but-no-key, absent-
    // but-required, unverifiable) is loud: no installable offer, the
    // manual download offered by name, nothing installed. Off macOS
    // there is no in-place path to gate — the offer already reads as
    // the manual download there. (The forced path runs the same gate
    // inside presentForcedUpdate, sweep 132's presentation loop.)
    const arch = (await deps.hostArch?.()) ?? "unknown";
    const selection = assetForArch(manifest, arch);
    if (deps.isMacOs()) {
      // Sweep 135: selectionsToVerify covers the both-flat /
      // unknown-arch offer the selection-only gate skipped.
      const verdict = await refusingSignatureVerdict(manifest, selectionsToVerify(manifest, selection), deps);
      if (verdict !== null) {
        const reason = signatureRefusalReason(verdict);
        await deps.alert(
          "Update Not Verified",
          `Titer ${state.version} can't be installed automatically: ${reason}. Nothing was installed.`,
          "warning",
        );
        if (await deps.askToDownloadManually(state.version, reason)) deps.openLink("releases");
        return;
      }
    }
    // Sweep 134: a flat-only manifest naming only the OTHER arch's
    // asset (no legacy `update`) selects nothing for this Mac, and
    // must not be offered as installable — the old flatInstallable
    // existence check offered it, skipped the signature gate
    // (selection null), and the shell then refused the download.
    // Selection is the installable test, flat and nested alike; an
    // unknown arch against a flat-only manifest likewise gets the
    // manual path, truthfully, instead of a guess.
    // Both flat fields present (the real channel): the shell picks
    // its own arch even when the page's arch probe failed, so the
    // offer stays installable. A single flat field with no selection
    // may be the other processor's — manual, truthfully.
    const flatBoth =
      manifest.updateByArch === undefined &&
      manifest.updateArm64 !== undefined &&
      manifest.updateX64 !== undefined;
    const archMissing =
      deps.isMacOs() &&
      !selection &&
      !flatBoth &&
      (manifest.updateByArch !== undefined || manifest.updateArm64 !== undefined || manifest.updateX64 !== undefined);
    const manualReason = archMissing
      ? `Titer ${state.version} has no installable app for this Mac's processor yet.`
      : undefined;
    if (!(await deps.askToUpdate(state.version, false, deps.isMacOs() && (selection !== null || flatBoth), manualReason))) {
      // An optional offer's Later keeps running, as before.
      return;
    }
    await installUpdate(state.version, manifest, selection, false, deps);
  } finally {
    releaseTurn();
  }
}

/** The forced floor's presentation loop (sweep 132). Declining — or
 *  closing the dialog with the window X, which resolves the same
 *  false (Dec 16 2026, XPS: a forced dialog on 2.0.23 closed via
 *  WM_CLOSE and Titer kept running) — quits, as bc8844f6 made it.
 *  But quitApp is the NORMAL quit flow: each dirty window asks
 *  Save/Don't Save/Cancel, and Cancel cleared the quit and left the
 *  must-not-run version usable for the whole session, one dialog
 *  later. quit_app returns at once and JS cannot observe the
 *  cancellation, so enforcement is by re-presentation: after asking
 *  for the quit, present the forced dialog again on a delay. If the
 *  quit completes, the process (or this window) is gone before the
 *  delay lands and nothing presents; if a save prompt is still up,
 *  the dialog gate queues the re-prompt behind it; if the user
 *  cancelled that prompt, the re-prompt is what they see next —
 *  update, or quit for real. The accept/install paths end in the
 *  same cancellable quit, so installUpdate schedules the same
 *  re-prompt after its forced quits. (Residual: if THIS window
 *  saved and closed and a LATER window cancels, the re-prompt died
 *  with this window; the next launch's floor bypass re-enforces.)
 *
 *  A dialog that fails to PRESENT (gate refusal, IPC failure) used
 *  to throw out of the check and, on the quiet launch check, defeat
 *  the floor silently for the session. Now: a window-gone refusal
 *  is benign (this window is closing; another window or the next
 *  launch re-checks) and stops; any other failure retries the
 *  presentation once, then alerts, quits, and schedules the
 *  re-prompt like a decline. */
let forcedRepromptPending = false;

function scheduleForcedReprompt(version: string, manifest: ChannelManifest, deps: UpdateDeps): void {
  if (forcedRepromptPending) return;
  forcedRepromptPending = true;
  const timer = setTimeout(() => {
    forcedRepromptPending = false;
    // Sweep 133: the re-prompt used to present directly, bypassing
    // both guards the first presentation ran under — a manual check
    // started in the delay duplicated the forced dialog (two
    // installs racing), and a launch dialog could stack under it.
    // Route through the same in-flight claim + launch turn: wait
    // out any running check, then claim the slot ourselves so a
    // check started during the re-prompt joins instead of doubling.
    void (async () => {
      if (inFlightCheck) await inFlightCheck.catch(() => {});
      if (forcedRepromptPending) return; // a newer schedule owns it
      const run = (async () => {
        const releaseTurn = deps.launchTurn ? await deps.launchTurn(true) : () => {};
        try {
          await presentForcedUpdate(version, manifest, deps);
        } finally {
          releaseTurn();
        }
        return true;
      })();
      inFlightCheck = run;
      try {
        await run;
      } catch {
        // presentForcedUpdate handles its own presentation failures;
        // anything escaping it must not become an unhandled
        // rejection from a timer.
      } finally {
        if (inFlightCheck === run) inFlightCheck = null;
      }
    })();
  }, deps.forcedRepromptDelayMs ?? 5000) as unknown as { unref?: () => void };
  // In the tests the timer must not hold the process open; in the
  // webview setTimeout returns a number and there is no unref.
  timer.unref?.();
}

async function presentForcedUpdate(version: string, manifest: ChannelManifest, deps: UpdateDeps): Promise<void> {
  // Lane B: the same select-and-verify gate as the optional path in
  // checkAgainstManifest, before any forced offer — a refusing
  // signature verdict is loud, offers only the manual download by
  // name, and ends in the same quit + re-prompt as a decline.
  const arch = (await deps.hostArch?.()) ?? "unknown";
  const selection = assetForArch(manifest, arch);
  if (deps.isMacOs()) {
    // Sweep 135: same both-flat / unknown-arch coverage as the
    // optional path (selectionsToVerify).
    const verdict = await refusingSignatureVerdict(manifest, selectionsToVerify(manifest, selection), deps);
    if (verdict !== null) {
      const reason = signatureRefusalReason(verdict);
      await deps.alert(
        "Update Not Verified",
        `Titer ${version} can't be installed automatically: ${reason}. Nothing was installed.`,
        "warning",
      );
      if (await deps.askToDownloadManually(version, reason)) deps.openLink("releases");
      await deps.quitApp().catch(() => {});
      scheduleForcedReprompt(version, manifest, deps);
      return;
    }
  }
  // Sweep 134: selection is the installable test (see the optional
  // path) — a flat-only manifest for the other arch is not an
  // in-place offer, forced included.
  const flatBoth =
    manifest.updateByArch === undefined &&
    manifest.updateArm64 !== undefined &&
    manifest.updateX64 !== undefined;
  const archMissing =
    deps.isMacOs() &&
    !selection &&
    !flatBoth &&
    (manifest.updateByArch !== undefined || manifest.updateArm64 !== undefined || manifest.updateX64 !== undefined);
  const manualReason = archMissing
    ? `Titer ${version} has no installable app for this Mac's processor yet.`
    : undefined;
  const installable = deps.isMacOs() && (selection !== null || flatBoth);
  let accepted: boolean;
  try {
    accepted = await deps.askToUpdate(version, true, installable, manualReason);
  } catch (firstErr) {
    if (isWindowGone(firstErr)) return;
    // One retry, after the re-prompt delay: a transient gate/IPC
    // failure may clear; an immediate retry would meet the same one.
    await new Promise((resolve) => setTimeout(resolve, deps.forcedRepromptDelayMs ?? 5000));
    try {
      accepted = await deps.askToUpdate(version, true, installable, manualReason);
    } catch (err) {
      if (isWindowGone(err)) return;
      // The floor cannot even be shown: say so (best effort — the
      // alert rides the same presentation path), quit, and
      // re-present on the delay if that quit is cancelled too.
      await deps
        .alert(
          "Update Required",
          `Titer ${version} is required, but the update dialog could not be shown (${String(err)}). Titer will quit; reopen it to try the update again.`,
          "error",
        )
        .catch(() => {});
      await deps.quitApp().catch(() => {});
      scheduleForcedReprompt(version, manifest, deps);
      return;
    }
  }
  if (accepted) {
    // Sweep 133: the forced install's own throws (quitApp, the
    // retry/manual asks, alerts) escaped here — on the quiet launch
    // check that defeated the floor silently for the session, with
    // no re-prompt. Catch, say so best-effort, quit, re-present.
    // (Branch: select+verify signature — selection rides along.)
    try {
      await installUpdate(version, manifest, selection, true, deps);
    } catch (err) {
      if (isWindowGone(err)) return;
      await deps
        .alert(
          "Update Required",
          `Titer ${version} is required, but installing it failed (${String(err)}). Titer will quit; reopen it to try the update again.`,
          "error",
        )
        .catch(() => {});
      await deps.quitApp().catch(() => {});
      scheduleForcedReprompt(version, manifest, deps);
    }
    return;
  }
  // Declined/closed: quit — and re-present if that quit is
  // cancelled at a save prompt (see the loop comment above).
  await deps.quitApp().catch(() => {});
  scheduleForcedReprompt(version, manifest, deps);
}

/** The dialog gate's refusal for a window destroyed while its
 *  dialog was queued (dialog-gate.ts / dialog_gate.rs, same words):
 *  the benign presentation failure — nothing to enforce from a
 *  window that no longer exists. */
function isWindowGone(err: unknown): boolean {
  const text = err instanceof Error ? err.message : String(err);
  return text.includes("closed while") && text.includes("was queued");
}

/** Truthful one-line reason for a refused signature verdict (Lane B):
 *  each verdict says exactly what is wrong with the bytes in front of
 *  the user, and that nothing was installed. */
function signatureRefusalReason(verdict: SignatureVerdict): string {
  switch (verdict) {
    case "bad":
      return "its signature doesn't match the publisher key this app trusts";
    case "malformed":
      return "its signature is malformed";
    case "present-no-key":
      return "it is signed, but this copy of Titer has no publisher key to check the signature with";
    case "absent-required":
      return "it carries no signature, and this copy of Titer requires one";
    case "unverifiable":
      return "this copy of Titer couldn't check its signature";
    default:
      return "its signature couldn't be verified";
  }
}

/** Downloads the release, checks it, and restarts into it. A failure
 *  offers the manual download on an optional update; on a forced one
 *  there is no usable app state without the update, so it offers another
 *  try, or quits. */
async function installUpdate(version: string, manifest: ChannelManifest, selection: SelectedAsset | null, forced: boolean, deps: UpdateDeps): Promise<void> {
  // In-place install is macOS-only, and the channel's asset is a macOS
  // .app.zip: redirect to the manual download before looking at the
  // asset at all. Checking `!asset` first downloaded the ~137 MB macOS
  // zip on Linux and crashed into the macOS-only apply_update
  // (BUG-REPORT #121). A forced update has no usable app state without
  // the update, so it quits after opening the releases page.
  if (!deps.isMacOs()) {
    deps.openLink("releases");
    if (forced) {
      // Sweep 133: a throwing quit must not skip the re-prompt.
      await deps.quitApp().catch(() => {});
      // Sweep 132: that quit is cancellable at a save prompt;
      // re-present the forced dialog if Titer is still running.
      scheduleForcedReprompt(version, manifest, deps);
    }
    return;
  }
  // The selected asset (Lane B): this arch's per-arch entry, or the
  // legacy single asset on a legacy manifest. The shell re-resolves
  // the same selection from the manifest at download/apply time.
  // Sweep 134: no flat-field existence fallback — picking
  // `updateArm64 ?? updateX64` when selection is null guarded on an
  // asset that may be the other processor's, which the shell then
  // refused after an installable offer. No selection, no install.
  const asset =
    selection?.asset ??
    (manifest.updateByArch === undefined &&
    manifest.updateArm64 !== undefined &&
    manifest.updateX64 !== undefined
      ? manifest.updateArm64
      : null);
  if (!asset) {
    // No installable asset for this Mac. On a per-arch manifest that
    // names the processor plainly (the channel has no build for this
    // arch yet); on a legacy manifest, the older wording. Either way
    // the user chooses the manual download — it is never opened alone.
    const perArch =
      manifest.updateByArch !== undefined || manifest.updateArm64 !== undefined || manifest.updateX64 !== undefined;
    await deps.alert(
      "No In-Place Update Available",
      perArch
        ? `Titer ${version} is out, but the update channel names no installable app for this Mac's processor yet.`
        : `Titer ${version} is out, but the update channel names no installable app for macOS yet.`,
      "warning",
    );
    if (await deps.askToDownloadManually(version, "the channel names no installable update for this version")) {
      deps.openLink("releases");
    }
    // A forced update has no usable app state without the update.
    if (forced) {
      await deps.quitApp().catch(() => {});
      scheduleForcedReprompt(version, manifest, deps);
    }
    return;
  }
  // Reliability telemetry (Round 10 Lane C): the stage currently in
  // flight, so the catch below attributes a failure to the stage that
  // actually failed. Successes are noted at each stage transition.
  let updatePhase: UpdateStage = "download";
  try {
    // The shell resolves the asset strictly from the channel manifest
    // itself (Round 2 Issue 46): the page passes no URL, hash, or size.
    // `asset` is still the guard that an installable asset exists at
    // all — without it, the manual download.
    // The download is ~137 MB under curl's 900 s cap: show a
    // non-modal status for its whole run (seq 692), so Update Now is
    // never followed by minutes of silence — and a second manual
    // check joining this in-flight run joins a visible download, not
    // a silent one. Cleared when the download settles, either way.
    deps.setUpdateStatus?.(`Downloading Titer ${version}…`);
    let path: string;
    try {
      path = await deps.downloadUpdate();
    } finally {
      deps.setUpdateStatus?.(null);
    }
    deps.noteUpdateStage?.("download", "ok");
    updatePhase = "install";
    await deps.applyUpdate(path, version);
    deps.noteUpdateStage?.("install", "ok");
    updatePhase = "relaunch";
    // The staged alert comes only after apply_update succeeds (the
    // stamp/hash guards may still refuse the bundle): promising
    // "ready, will restart" before staging tells the user the update
    // installed itself when it was refused. The text also carries the
    // quit's truth (L8): quitApp asks per window about unsaved work,
    // and cancelling that quit disarms the helper (cancel_quit), so
    // this version keeps running and the update is not installed.
    await deps.alert(
      "Update Downloaded",
      `Titer ${version} is downloaded, checked, and staged to install. Titer will now quit and reopen on the new version. If Titer asks you to save changes before it quits, choose Save or Don't Save to let the install finish — cancelling keeps this version running and the update will not install. Run Check for Updates… again to retry.`,
      "info",
    );
    // The helper swaps the bundle once this process exits; quit through
    // the normal flow, so unsaved work still gets its save prompt. The
    // helper waits unbounded, so a slow save dialog still installs
    // (2.0.32) — but a CANCELLED quit disarms it: cancel_quit removes
    // the helper's still-wanted marker (seq 692), so a later,
    // unrelated quit neither swaps the bundle nor relaunches Titer,
    // and a manual check can stage the update again. Nothing is
    // half-installed either way.
    await deps.quitApp();
    // quitApp resolved: the helper is armed (or the quit proceeded),
    // so the relaunch half of the swap is under way. A quit the user
    // CANCELS at the save prompt also resolves here while disarming
    // the helper — indistinguishable without new shell plumbing, so
    // this counts "quit requested", the closest observable proxy.
    deps.noteUpdateStage?.("relaunch", "ok");
    // Sweep 132: a forced install whose quit is cancelled at the
    // save prompt disarms the helper and leaves the must-not-run
    // version up; re-present the forced dialog (accepting again
    // re-stages the update). Optional installs keep the old
    // run-Check-for-Updates-again behaviour the alert describes.
    if (forced) scheduleForcedReprompt(version, manifest, deps);
  } catch (err) {
    const detail = String(err);
    // Another window is already on this update (lane L7): the shell
    // refuses a second download (`download_update`'s claim) and a
    // second apply while a swap helper is armed (`ARMED_UPDATE`).
    // Neither refusal is a failed install — the first window's flow
    // owns the download, the staging, and the quit. Say so and stop:
    // offering a manual download here would open the releases page
    // while the helper is about to swap the bundle, and a forced
    // Retry would re-download only to be refused again. The
    // downloading case must not quit either (forced included):
    // quitting now kills the other window's download with the
    // process. The staged case quits when forced, because the quit
    // is what installs it — but only once its helper has started; the
    // staging case (claimed, helper not yet spawned) must not quit.
    // The "already …" refusals below record NO stage outcome:
    // they are not failures of this window's attempt — the first
    // window owns the download/install and counts the real outcome.
    if (detail.includes("already downloading")) {
      await deps.alert(
        "Update Already Downloading",
        `Titer ${version} is already downloading in another window. It will restart to install when the download finishes.`,
        "info",
      );
      return;
    }
    if (detail.includes("rollback is already staging")) {
      // Sweep 135 (Medium): a rollback claimed the slot but its
      // helper has not started yet. Quitting now — forced included
      // — exits before the helper exists and the rollback is lost;
      // never quit, never re-prompt. That window quits itself once
      // its helper is armed. Matched before the generic staging
      // and under-way branches below.
      await deps.alert(
        "Rollback Already Staging",
        `Titer is still staging a rollback to the previous version in another window. It will restart into it when staging finishes — keep Titer open until then.`,
        "info",
      );
      return;
    }
    if (detail.includes("already staging")) {
      // Low#158: the other window claimed the armed slot but its swap
      // helper has NOT started yet (extraction/stamp checks still run).
      // Quitting now — forced included — exits the process mid-staging:
      // the helper never spawns and the update is lost entirely. Never
      // quit here; that window quits itself once its helper is armed.
      await deps.alert(
        "Update Already Staging",
        `Titer ${version} is still being staged in another window. It will restart to install when staging finishes — keep Titer open until then.`,
      );
      return;
    }
    if (detail.includes("rollback is already under way")) {
      // Sweep 134: a rollback helper owns the armed slot — quitting
      // installs the rollback, not this update. Say so (not a generic
      // install failure with a manual-download offer), and on a
      // forced floor quit + re-present like the staged case: the
      // rolled-back app re-checks the floor on its next launch.
      await deps.alert(
        "Rollback Already Under Way",
        `Titer is rolling back to the previous version. Restart into it before updating to ${version} again.`,
        "info",
      );
      if (forced) {
        await deps.quitApp().catch(() => {});
        scheduleForcedReprompt(version, manifest, deps);
      }
      return;
    }
    if (detail.includes("already staged")) {
      await deps.alert(
        "Update Already Staged",
        `Titer ${version} is already staged in another window. Titer will restart to install it when it quits.`,
        "info",
      );
      if (forced) {
        await deps.quitApp().catch(() => {});
        scheduleForcedReprompt(version, manifest, deps);
      }
      return;
    }
    deps.noteUpdateStage?.(updatePhase, "fail");
    if (forced) {
      if (await deps.askToRetryUpdate(version, detail)) {
        await installUpdate(version, manifest, selection, true, deps);
        return;
      }
      // No retry: the manual download is the last way in — offered,
      // not opened — and then the app quits, as a forced update must.
      if (await deps.askToDownloadManually(version, detail)) deps.openLink("releases");
      await deps.quitApp().catch(() => {});
      scheduleForcedReprompt(version, manifest, deps);
      return;
    }
    // A failed install no longer opens GitHub on its own (2.0.3: the
    // stamp guard refused a 2.0.1-stamped zip and the user landed on
    // the releases page with no explanation). Say what failed, and
    // open the manual download only if the user asks for it.
    await deps.alert("Couldn't Install the Update", detail, "warning");
    if (await deps.askToDownloadManually(version, detail)) deps.openLink("releases");
  }
}

/** The launch check, at most once a day per version. The key is written only after the
 *  check settles with a decision (CC-m8): writing it first suppressed the
 *  re-check for 24 h even when the check hung — and with the 10 s timeout
 *  a hung check now settles instead of hanging forever. A check that never
 *  reached a decision leaves the key alone, so the next launch tries again.
 *  `runCheck` is the seam the tests drive; production passes the real check.
 *  `fetchManifest` is the seam for the version-aware bypass below. */
/** The launch check, at most once a day per version, by the first window alone. In a window that
 *  isn't native (the tests, the web preview) there is no first window to ask, so the
 *  day's key alone decides. */
export async function checkForUpdatesDaily(
  runCheck: () => Promise<boolean> = () => checkForUpdates(true),
  fetchManifest: () => Promise<ChannelManifest | null> = fetchChannelManifest,
  currentVersion: () => Promise<string> = appVersion,
) {
  // Opt-out (Preferences ▸ General): no automatic check, no fetch at
  // all — not even the version-aware manifest probe below, and not
  // even to enforce a forced floor: Off promises no network request,
  // and a floor cannot be known without one. The floor still applies
  // the moment the user asks: a manual Check for Updates… calls
  // checkForUpdates directly, and a forced dialog closed there quits
  // (checkAgainstManifest). The Preferences copy says so.
  if (!loadAutoUpdateCheck()) return;
  // Declare pending in the launch dialog queue (seq 693) before any
  // await: the prompt presents last, and the queue knows from the start
  // that it may come. Withdrawn when the check settles without one.
  launchDialogQueue.declare("update");
  const shouldRun = await (async (): Promise<boolean> => {
    if (isNative && !(await firstLaunchCheck())) return false;
    const last = readStored(CHECKED_KEY, (at) => (typeof at === "number" ? at : undefined)) ?? 0;
    if (Date.now() - last < DAY) {
      // A check already ran today — but the throttle is version-aware, not
      // just time-based (Dec 3 2026: a dismissed 2.0.18 offer suppressed the
      // 2.0.19/2.0.20 prompts for the whole day). When the channel names a
      // version newer than the one already surfaced, run the check again so
      // it prompts; the same version stays throttled, no nagging. A manifest
      // fetch that fails, or answers nothing, decides nothing either — and a
      // stale cached manifest (BUG-133) can only trigger a re-check that
      // itself refuses to decide from stale bytes, so no prompt and no key
      // write result. This costs one small manifest GET per launch inside
      // the window; the check itself still runs at most once a day per
      // version — unless the floor below applies.
      let manifest: ChannelManifest | null = null;
      try {
        manifest = await fetchManifest();
      } catch {
        return false;
      }
      if (!manifest) return false;
      // The forced floor bypasses the throttle outright (Dec 16 2026):
      // when this platform's minVersion is above the running version,
      // the check runs on this launch, not ~24 h later — including the
      // relaunch after a forced dialog was closed this morning (same
      // version already offered) and a window where nothing was ever
      // recorded as offered. decideUpdate is the judge, so a paused
      // channel (enabled:false) still wins over the floor, and a
      // malformed manifest or unreadable current version decides
      // nothing here. Judge only this platform's block: the legacy
      // boolean form reads the linux block off macOS, which vetoed a
      // newer windows offer whenever linux.latest lagged it (sweep 127).
      try {
        const current = await currentVersion();
        if (decideUpdate(current, manifest, isMacOs(), currentPlatform()).kind === "forced") return true;
      } catch {
        // No floor verdict from this probe; the version-aware rule
        // below still applies.
      }
      const offered = readStored(OFFERED_KEY, (v) => (typeof v === "string" ? v : undefined));
      if (!offered) return false;
      // A malformed latestVersion for this platform decides nothing.
      try {
        if (!isNewer(latestManifestVersion(manifest, isMacOs(), currentPlatform()), offered)) return false;
      } catch {
        return false;
      }
      // A newer version than the one already offered: fall through and run
      // the check, which offers it.
    }
    return true;
  })();
  if (!shouldRun) {
    launchDialogQueue.withdraw("update");
    return;
  }
  void runCheck().then(
    (completed) => {
      launchDialogQueue.withdraw("update");
      if (!completed) return;
      writeStored(CHECKED_KEY, Date.now());
    },
    () => {
      launchDialogQueue.withdraw("update");
      // A check that threw instead of answering is no decision either.
    },
  );
}
