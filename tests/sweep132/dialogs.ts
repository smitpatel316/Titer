/// <reference types="node" />
// Sweep 132 lane pins (dialogs/UI/updates; bugs #3-#9 of the lane
// report — #1/#2 are the Rust gate lane's):
//  3. Gate slot-id threading: a retried/watchdog release names its
//     own grant, so it cannot free a later same-label dialog.
//  4. Forced update: declining quits, and if that quit is cancelled
//     at a save prompt (quitApp resolves, Titer still running) the
//     forced dialog is presented again instead of the floor lapsing
//     for the session.
//  5. Forced dialog that fails to present: retry once, then alert +
//     quit + re-present; a window-gone refusal stays benign.
//  6. Fallback-menu predefined Copy/Cut/Paste actually carry a
//     payload (source pins — the helper is DOM-bound).
//  7. Drawing paste/copy do not wedge/stamp when the async
//     Clipboard API is absent (source pins — React-bound).
//  8. popupMenu onDismiss fires on rejection paths too.
//  9. Batch dialog sessions are per-tab (source pins — React-bound).
// Run: node --import tsx tests/sweep132/dialogs.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { UpdateDeps } from "../../src/updates";
import type { ChannelManifest } from "../../src/lib/channel";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");

let passed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  await fn();
  passed++;
  console.log(`ok   ${name}`);
}
const tick = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (cond: () => boolean) => {
  for (let i = 0; i < 200 && !cond(); i++) await sleep(5);
};

const { DialogGate, SharedProcessGate } = await import("../../src/lib/dialog-gate");

// ── 3. Slot-id release ──────────────────────────────────────────────
await test("3: a stale release by slot id cannot free a later same-label dialog", async () => {
  const shared = new SharedProcessGate(() => {});
  const firstId = await shared.acquireDialog("project-1", "alert");
  assert.equal(typeof firstId, "number", "acquire resolves with the grant's slot id");
  await shared.releaseDialog("project-1", "alert", firstId);
  assert.equal(shared.snapshot().showing, null);
  const secondId = await shared.acquireDialog("project-1", "alert");
  assert.notEqual(secondId, firstId, "each grant mints a fresh id");
  // The first grant's release, retried late (watchdog): by id it is
  // a no-op; by the old window+label match it freed this dialog.
  await shared.releaseDialog("project-1", "alert", firstId);
  assert.deepEqual(shared.snapshot().showing, { window: "project-1", label: "alert" }, "second dialog still holds the slot");
  await shared.releaseDialog("project-1", "alert", secondId);
  assert.equal(shared.snapshot().showing, null);
});

await test("3: watchdog release after an applied-but-failed release spares the next dialog", async () => {
  const shared = new SharedProcessGate(() => {});
  let releaseCalls = 0;
  let failReleases = true;
  const backend = {
    beginRender: (w: string, l: string, o?: { exempt?: boolean }) => shared.beginRender(w, l, o),
    endRender: (w: string, l: string) => shared.endRender(w, l),
    acquireDialog: (w: string, l: string) => shared.acquireDialog(w, l),
    releaseDialog: async (w: string, l: string, slotId?: number) => {
      releaseCalls++;
      // The release LANDS in the backend, then the invoke reports
      // failure — the exact shape that made the retry/watchdog
      // release fire again against whoever held the slot by then.
      await shared.releaseDialog(w, l, slotId);
      if (failReleases) throw new Error("ipc down after applying");
    },
  };
  const gate = new DialogGate(() => {}, backend, "project-1", {
    retryDelaysMs: [0],
    watchdogMs: 20,
    watchdogMaxAttempts: 5,
  });
  assert.equal(await gate.runDialog("alert", async () => "Ok"), "Ok");
  // Retries exhausted (2 calls); the watchdog release is pending.
  assert.equal(releaseCalls, 2);
  assert.equal(shared.snapshot().showing, null, "the first release did land");
  // A second same-label dialog takes the slot before the watchdog.
  failReleases = false;
  let secondShown = false;
  const second = gate.runDialog("alert", async () => {
    secondShown = true;
    await sleep(60);
    return "Ok";
  });
  await tick();
  assert.equal(secondShown, true);
  await sleep(40); // watchdog fires inside the second dialog
  assert.ok(releaseCalls >= 3, `watchdog retried the release (calls=${releaseCalls})`);
  assert.deepEqual(
    shared.snapshot().showing,
    { window: "project-1", label: "alert" },
    "watchdog release named the first grant and spared the second",
  );
  assert.equal(await second, "Ok");
  assert.equal(shared.snapshot().showing, null, "second dialog released its own slot");
});

await test("3: native backend threads the slot id to the Rust gate", () => {
  const src = read("src/native.ts");
  assert.ok(src.includes('invoke<number>("dialog_gate_acquire", { label })'), "acquire takes the id");
  assert.ok(src.includes('"dialog_gate_release", { label, id: slotId ?? null }'), "release names the id");
  const gate = read("src/lib/dialog-gate.ts");
  assert.ok(gate.includes("backend.releaseDialog(this.windowLabel, next.label, slotId)"), "retry/watchdog release by id");
});

// ── 4/5. Forced update re-prompt + present failure ─────────────────
const { checkForUpdates } = await import("../../src/updates");

const forcedManifest: ChannelManifest = {
  version: "2.6.2",
  update: {
    url: "https://titer.smitpatel.net/downloads/Titer-2.6.2.zip",
    sha256: "0".repeat(64),
    size: 137190059,
  },
  startup: {
    schema: 1,
    enabled: true,
    platforms: { windows: { latestVersion: "2.6.2", minVersion: "2.6.0" } },
  },
};

function makeDeps(over: Partial<UpdateDeps> = {}) {
  const events: string[] = [];
  const deps: UpdateDeps = {
    isNative: true,
    isMacOs: () => false,
    currentPlatform: () => "windows",
    appVersion: async () => "2.0.23",
    fetchChannelManifest: async () => forcedManifest,
    lastChannelFetchError: () => null,
    latestVersion: async () => "2.6.2",
    askToUpdate: async () => (events.push("ask"), false),
    askToDownloadManually: async () => (events.push("askManual"), false),
    askToRetryUpdate: async () => (events.push("askRetry"), false),
    downloadUpdate: async () => (events.push("download"), "/tmp/Titer-update.zip"),
    applyUpdate: async () => (events.push("apply"), "restarting"),
    openLink: () => void events.push("openLink"),
    alert: async () => void events.push("alert"),
    // Resolves while Titer keeps running: the user cancelled the
    // quit at the unsaved-changes prompt (cancel_quit).
    quitApp: async () => void events.push("quitApp"),
    forcedRepromptDelayMs: 1,
    ...over,
  };
  return { deps, events };
}
const windowGone = () => {
  throw new Error('window project-1 closed while "askToUpdate" was queued');
};

await test("4: forced decline + cancelled quit re-presents the forced dialog", async () => {
  let asks = 0;
  const { deps, events } = makeDeps({
    askToUpdate: async () => {
      events.push("ask");
      asks++;
      if (asks === 1) return false; // closed/declined -> quit -> cancelled at save prompt
      if (asks === 2) return true; // re-presented; accept (windows: releases + quit)
      return windowGone(); // stop the chain: this window is gone now
    },
  });
  assert.equal(await checkForUpdates(true, deps), true);
  await waitFor(() => asks >= 3);
  assert.equal(asks, 3, `forced dialog re-presented after the cancelled quit (asks=${asks})`);
  assert.ok(events.filter((e) => e === "quitApp").length >= 2, `each decline/accept quits (events: ${events.join(",")})`);
  assert.ok(events.includes("openLink"), "accepting the re-prompt opens the releases page");
});

await test("5: forced dialog failing to present retries, then alerts and quits", async () => {
  let asks = 0;
  const { deps, events } = makeDeps({
    askToUpdate: async () => {
      events.push("ask");
      asks++;
      if (asks <= 2) throw new Error("dialog_message IPC failure");
      return windowGone();
    },
  });
  assert.equal(await checkForUpdates(true, deps), true, "the check settles instead of throwing the floor away");
  await waitFor(() => asks >= 3);
  assert.ok(asks >= 3, `presented, retried, and re-presented after the quit (asks=${asks})`);
  assert.ok(events.includes("alert"), "the presentation failure is said out loud, not silent on launch");
  assert.ok(events.includes("quitApp"), "a floor that cannot be shown still quits");
});

await test("5: one transient present failure recovers on the retry", async () => {
  let asks = 0;
  const { deps, events } = makeDeps({
    askToUpdate: async () => {
      events.push("ask");
      asks++;
      if (asks === 1) throw new Error("gate refused");
      if (asks === 2) return false; // retry presents; declined -> quit (cancelled)
      return windowGone();
    },
  });
  assert.equal(await checkForUpdates(true, deps), true);
  await waitFor(() => asks >= 3);
  assert.equal(asks, 3);
  assert.ok(!events.includes("alert"), "no failure alert when the retry presents");
  assert.ok(events.includes("quitApp"), "declining the retried dialog quits");
});

await test("5: window-gone refusal is benign — no alert, no quit", async () => {
  const { deps, events } = makeDeps({
    askToUpdate: async () => {
      events.push("ask");
      return windowGone();
    },
  });
  assert.equal(await checkForUpdates(true, deps), true);
  await sleep(20);
  assert.deepEqual(events, ["ask"], `nothing enforced from a gone window (events: ${events.join(",")})`);
});

await test("4: forced copy discloses the save-cancel re-prompt", () => {
  const src = read("src/native.ts");
  assert.ok(src.includes("Closing this dialog will quit Titer"), "closing-quits copy kept");
  assert.ok(src.includes("cancelling that quit brings this dialog back"), "save-cancel truth stated");
});

// ── 8. popupMenu onDismiss ──────────────────────────────────────────
await test("8: popupMenu onDismiss fires when the fallback menu rejects", async () => {
  // In Node there is no document, so the fallback menu's executor
  // throws and openFallbackMenu rejects — pre-fix onDismiss never
  // fired and the rejection propagated to the caller.
  const { popupMenu } = await import("../../src/native");
  Object.assign(globalThis, { window: { innerWidth: 1024, innerHeight: 768 } });
  try {
    let dismissed = 0;
    await popupMenu([{ text: "Rename" }], { clientX: 0, clientY: 0 }, () => dismissed++);
    assert.equal(dismissed, 1, "onDismiss fired exactly once on the rejection path");
  } finally {
    delete (globalThis as { window?: unknown }).window;
  }
});

await test("8: popupMenu snapshot throw fires onDismiss; status-bar finally clears expanded", () => {
  const src = read("src/native.ts");
  assert.ok(src.includes("openFallbackMenu(items, at).then(fireDismissed, fireDismissed)"), "both settle branches fire");
  const snapshot = src.slice(src.indexOf("let snapshot: PopupItem[]"));
  assert.ok(snapshot.indexOf("fireDismissed()") < snapshot.indexOf("return inTurn"), "pre-fallback throw fires before propagating");
  const bar = read("src/components/status-bar.tsx");
  assert.ok(bar.includes("} finally {") && bar.includes("setLinkedOpen(false)"), "expanded state clears even on rejection");
});

// ── 6/7/9. Source pins (DOM/React-bound helpers) ───────────────────
await test("6: fallback Copy/Cut capture the handler payload; Paste inserts when unconsumed", () => {
  const src = read("src/native.ts");
  const clip = src.slice(src.indexOf("function runPredefinedClipboard"), src.indexOf("function openFallbackMenu"));
  assert.ok(clip.includes("const captured = new Map<string, string>()"), "copy/cut event carries a writable clipboardData");
  assert.ok(clip.includes("setData: (mime: string, data: string)"), "handler setData is captured, not null-throwing");
  assert.ok(clip.includes('if (!ev.defaultPrevented && captured.size === 0)'), "execCommand only when the target left the event alone");
  assert.ok(clip.includes("navigator.clipboard?.writeText(text)"), "captured payload reaches the real clipboard");
  assert.ok(clip.includes('document.execCommand("insertText", false, text)'), "unconsumed paste inserts into the plain field");
  assert.ok(clip.includes("if (!ev.defaultPrevented && text)"), "consumed paste is not double-inserted");
});

await test("7: drawing paste/copy guard the absent Clipboard API before flag/stamp", () => {
  const src = read("src/components/drawing-objects.tsx");
  const paste = src.slice(src.indexOf("const pasteFromClipboard"), src.indexOf("const pasteRef"));
  assert.ok(
    paste.indexOf("if (!clipboard?.readText) return;") >= 0 &&
      paste.indexOf("pasteInFlightRef.current = true;") >= 0 &&
      paste.indexOf("if (!clipboard?.readText) return;") < paste.indexOf("pasteInFlightRef.current = true;"),
    "absent clipboard returns before the in-flight flag is set",
  );
  assert.ok(paste.includes("Promise.resolve()"), "synchronous readText throw routes into catch/finally");
  const copy = src.slice(src.indexOf("const copySelectionToClipboard"), src.indexOf("const copyRef"));
  assert.ok(
    copy.indexOf("if (!clipboard?.writeText) return;") >= 0 &&
      copy.indexOf("stamp.current = now;") >= 0 &&
      copy.indexOf("if (!clipboard?.writeText) return;") < copy.indexOf("stamp.current = now;"),
    "absent clipboard returns before the dedup stamp",
  );
});

await test("9: batch sessions are keyed per tab with input snapshot/restore", () => {
  const src = read("src/components/batch-analyze-dialog.tsx");
  assert.ok(src.includes("new Map<string, BatchSession>()"), "sessions keyed by tabId, not a single slot");
  assert.ok(!src.includes("sessionRef"), "single-slot session gone");
  assert.ok(src.includes("sessionsRef.current.set(outgoing,"), "outgoing tab's input is snapshotted");
  assert.ok(src.includes("setName(saved.name)"), "returning tab's input is restored");
  assert.ok(src.includes("const originTabId = store.activeTabId"), "origin-tab routing (sweep 131) kept");
});

console.log(`\n${passed} passed`);
