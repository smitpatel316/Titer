/// <reference types="node" />
// Lane L8 pins: every user-facing update string tells the truth about
// what the code does (Update Now -> downloaded -> staged -> quit ->
// swapped -> reopened). Source-text pins follow the repo pattern
// (tests/checks.ts seq 692 reads status-bar.tsx source); flow pins
// drive checkForUpdates through the same UpdateDeps fakes checks.ts
// uses, so no shell, network, or Tauri dialog is involved.
//
// Run: node --import tsx tests/updates/update-ux-text.ts
import { ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkForUpdates, type UpdateDeps } from "../../src/updates";
import type { ChannelManifest } from "../../src/lib/channel";
import { WHAT_S_NEW } from "../../src/lib/whats-new";

const read = (rel: string) => readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");

interface Harness {
  deps: UpdateDeps;
  events: string[];
  alerts: { title: string; message: string }[];
  statuses: (string | null)[];
}

const macManifest: ChannelManifest = {
  version: "2.0.10",
  update: {
    url: "https://titer.smitpatel.net/downloads/Titer-2.0.10.zip",
    sha256: "0".repeat(64),
    size: 137190059,
  },
};

function makeDeps(over: Partial<UpdateDeps> = {}): Harness {
  const events: string[] = [];
  const alerts: Harness["alerts"] = [];
  const statuses: (string | null)[] = [];
  const deps: UpdateDeps = {
    isNative: true,
    isMacOs: () => true,
    appVersion: async () => "2.0.9",
    fetchChannelManifest: async () => macManifest,
    lastChannelFetchError: () => null,
    latestVersion: async () => "2.0.10",
    askToUpdate: async () => (events.push("askToUpdate"), true),
    askToDownloadManually: async () => (events.push("askToDownloadManually"), false),
    askToRetryUpdate: async () => (events.push("askToRetryUpdate"), false),
    downloadUpdate: async () => (events.push("downloadUpdate"), "/tmp/Titer-update.zip"),
    applyUpdate: async () => (events.push("applyUpdate"), "restarting"),
    openLink: () => void events.push("openLink"),
    alert: async (title, message) => void (events.push("alert"), alerts.push({ title, message })),
    quitApp: async () => void events.push("quitApp"),
    setUpdateStatus: (status) => void statuses.push(status),
    ...over,
  };
  return { deps, events, alerts, statuses };
}

// FM2: a failed apply must never be preceded by a "ready / will restart"
// promise. On base the Update Downloaded alert fires BEFORE applyUpdate
// resolves, so a stamp refusal still tells the user the update will
// install itself.
{
  const h = makeDeps({
    applyUpdate: async () => {
      h.events.push("applyUpdate");
      throw new Error("update is stamped 2.0.9, not 2.0.10");
    },
  });
  strictEqual(await checkForUpdates(false, h.deps), true);
  const ready = h.alerts.find((a) => a.title === "Update Downloaded");
  strictEqual(ready, undefined, "no ready/restart promise when applyUpdate refuses the bundle");
  const failure = h.alerts.find((a) => a.title === "Couldn't Install the Update");
  ok(failure?.message.includes("stamped 2.0.9"), "the failure alert names the cause");
  ok(h.events.includes("askToDownloadManually"), "the manual download is offered after the failure");
  ok(!h.events.includes("quitApp"), "a failed optional update does not quit");
}

// FM1/FM3/FM4: on success the ready alert comes AFTER staging succeeds,
// and its text says what the quit does with unsaved work: quit_app asks
// per window (Save / Don't Save / Cancel, src/native.ts askToSave), and
// Cancel calls cancel_quit, which disarms the swap helper
// (src-tauri/src/main.rs), so the old version keeps running.
{
  const h = makeDeps();
  strictEqual(await checkForUpdates(false, h.deps), true);
  const readyIdx = h.events.indexOf("alert");
  ok(h.events.indexOf("applyUpdate") < readyIdx, "the staged alert follows a successful apply");
  ok(h.events.indexOf("quitApp") > readyIdx, "the quit follows the staged alert");
  const ready = h.alerts.find((a) => a.title === "Update Downloaded");
  ok(ready, "the staged alert shows on success");
  const text = ready?.message.toLowerCase() ?? "";
  ok(text.includes("save"), "the staged alert mentions the save prompt before quitting");
  ok(text.includes("cancelling keeps this version"), "the staged alert says cancelling the quit keeps the current version");
  ok(text.includes("check for updates"), "the staged alert names the recovery (check again to retry)");
  ok(ready!.message.includes("2.0.10"), "the staged alert names the real incoming version");
}

// FM8: a paused channel alert must name a recovery, not just the pause.
{
  const paused: ChannelManifest = {
    version: "2.0.10",
    startup: { enabled: false, disabledMessage: "Updates are paused while we fix a bad build." },
  };
  const h = makeDeps({ fetchChannelManifest: async () => paused });
  strictEqual(await checkForUpdates(false, h.deps), true);
  const alert = h.alerts.find((a) => a.title === "Titer Updates Paused");
  ok(alert?.message.includes("paused while we fix a bad build"), "the pause reason is shown");
  ok(alert?.message.includes("Check for Updates…"), "the paused alert names the re-check recovery");
}

// FM7a: when GitHub (the package.json fallback) answers an error, the
// dialog must not blame the user's internet connection outright.
{
  const h = makeDeps({
    fetchChannelManifest: async () => null,
    latestVersion: async () => {
      throw new Error("GitHub answered 500");
    },
  });
  strictEqual(await checkForUpdates(false, h.deps), false);
  const alert = h.alerts.find((a) => a.title === "Couldn't Check for Updates");
  ok(alert?.message.includes("GitHub answered 500"), "the check-failure alert names the cause");
  ok(alert?.message.toLowerCase().includes("try again later"), "the check-failure alert gives a later-retry recovery");
  ok(!/connection and try again/i.test(alert?.message ?? ""), "a server error is not blamed on the connection");
}

// FM7b: a stale cached manifest with a failed live fetch (here an HTTP
// 404 — the channel answered) gets the same honest recovery wording.
{
  const h = makeDeps({
    lastChannelFetchError: () => "curl: returned error: 404",
    lastChannelManifestWasCached: () => true,
  });
  strictEqual(await checkForUpdates(false, h.deps), false);
  const alert = h.alerts.find((a) => a.title === "Couldn't Check for Updates");
  ok(alert?.message.includes("404"), "the stale-cache alert names the fetch failure");
  ok(alert?.message.includes("may be down"), "the stale-cache alert admits the service may be down");
  ok(!/connection and try again/i.test(alert?.message ?? ""), "an HTTP 404 is not blamed on the connection");
}

// FM10/FM12: numbers shown are real and progress claims are honest.
// The downloading status is indeterminate-labelled (ellipsis, no
// percent / size / time estimate) because curl reports no progress to
// the page; the up-to-date alert names the installed bundle version.
{
  const h = makeDeps();
  const during: (string | null)[] = [];
  h.deps.downloadUpdate = async () => {
    during.push(h.statuses[h.statuses.length - 1] ?? null);
    return "/tmp/Titer-update.zip";
  };
  strictEqual(await checkForUpdates(false, h.deps), true);
  strictEqual(during[0], "Downloading Titer 2.0.10…", "the status names the real incoming version, unadorned");
  ok(!/%|\d+\s*(MB|seconds|minutes)/.test(during[0] ?? ""), "no fake percent, size, or time estimate is shown");
}
{
  const h = makeDeps({ fetchChannelManifest: async () => ({ version: "2.0.9" }) });
  strictEqual(await checkForUpdates(false, h.deps), true);
  const alert = h.alerts.find((a) => a.title === "Titer is up to date");
  strictEqual(alert?.message, "Version 2.0.9 is the latest.", "the up-to-date alert names the installed version");
}

// FM11: "Later" works — declining the offer downloads, opens, applies,
// and quits nothing.
{
  const h = makeDeps({ askToUpdate: async () => (h.events.push("askToUpdate"), false) });
  strictEqual(await checkForUpdates(false, h.deps), true);
  ok(!h.events.includes("downloadUpdate"), "declining downloads nothing");
  ok(!h.events.includes("openLink"), "declining opens nothing");
  ok(!h.events.includes("quitApp"), "declining keeps Titer running");
}

// Source pins for the native dialogs (native.ts), which need a Tauri
// shell to run: the manual-download instructions must not name the
// macOS Applications folder off macOS, the manual button must not say
// "Update Now" when the click only opens the releases page, and the
// optional installable detail must carry the same save-prompt truth as
// the staged alert.
{
  const native = read("src/native.ts");
  const nativeLines = native.split("\n");
  for (let i = 0; i < nativeLines.length; i++) {
    const line = nativeLines[i] ?? "";
    // Sweep-int resolution (this suite was inert until wired into
    // npm test): skip block-comment lines too, and accept the
    // platform fallthrough in manualUpdateInstructions (windows/linux
    // return early; the macOS sentence is the macos fallthrough).
    const trimmed = line.trimStart();
    if (!line.includes("Applications folder") || trimmed.startsWith("//") || trimmed.startsWith("*")) continue;
    const context = `${nativeLines[i - 3] ?? ""} ${nativeLines[i - 2] ?? ""} ${nativeLines[i - 1] ?? ""} ${line}`;
    ok(
      context.includes("isMac") || context.includes('platform === "linux"'),
      "every 'Applications folder' instruction is gated on macOS",
    );
  }
  ok(
    /installable \? "Update Now" : "Download from GitHub"/.test(native),
    "the manual-download button is labelled Download from GitHub, not Update Now",
  );
  ok(
    native.includes("answer === okLabel"),
    "the dialog accepts its own ok label, so the manual button actually installs the flow",
  );
  ok(native.includes("cancelling that quit keeps this version"), "the offer detail carries the cancelled-quit truth");
  ok(
    native.includes('forced ? { ok: okLabel } : { ok: okLabel, cancel: "Later" }'),
    "forced offers have no Later; optional offers keep Later",
  );
}

// Preferences frequency claim vs code: checkForUpdatesDaily fetches the
// manifest on later same-day launches whenever a version was recorded —
// an up-to-date check records one too, with no offer outstanding
// (version-aware bypass) — so "once a day" alone understates the
// requests; the Off claim (no fetch at all) is exact from the early return.
{
  const prefs = read("src/components/preferences-dialog.tsx");
  ok(prefs.includes("launches later the same day"), "the preference admits the per-launch small check");
  ok(!prefs.includes("while an update offer is outstanding"), "the preference does not tie the small check to an outstanding offer");
  ok(prefs.includes("no network request"), "the Off claim stays: no automatic network request");
  ok(prefs.includes("Check for Updates… in the Titer menu still works"), "the manual-check recovery stays named");
  const updates = read("src/updates.ts");
  ok(updates.includes("if (!loadAutoUpdateCheck()) return;"), "Off returns before any fetch in code");
}

// What's New update entries vs code: 2.0.36 (cancelled quit disarms the
// helper; status bar shows downloads), 2.0.32 (helper waits out a slow
// quit), 2.0.6 (manual download is a choice, never opened on its own).
{
  const entry = (v: string) => WHAT_S_NEW.find((e) => e.version === v);
  ok(entry("2.0.36")?.items.some((i) => i.includes("cancelling a quit")), "2.0.36 entry exists with its claim");
  ok(entry("2.0.32")?.items.some((i) => i.includes("waits out a slow quit")), "2.0.32 entry exists with its claim");
  ok(entry("2.0.6")?.items.some((i) => i.includes("choose the manual download")), "2.0.6 entry exists with its claim");
  const main = read("src-tauri/src/main.rs");
  ok(main.includes("disarm_armed_update()"), "cancel_quit disarms the helper in code");
  const updater = read("src-tauri/src/updater.rs");
  ok(updater.includes("while kill -0"), "the helper waits for the PID with no timeout branch");
  const menus = read("src/menus.ts");
  ok(menus.includes('"Check for Updates…"'), "the menu item is present; manual checks always answer in native");
}

console.log("update-ux-text: all pins pass");
