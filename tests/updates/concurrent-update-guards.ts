/// <reference types="node" />
// Lane L7 (concurrency): Update Now racing itself and the user.
//
// Run standalone: node --import tsx tests/updates/concurrent-update-guards.ts
//
// The in-flight join inside one window is per-webview JS state
// (src/updates.ts `inFlightCheck`), so it cannot see a second window.
// The shell state it can see is Rust's: a download already running
// (`download_update_sync` claim) and a swap helper already armed
// (`ARMED_UPDATE`, seq 692). Those refusals are loud in Rust — this
// harness pins that the frontend treats them as "the update is
// already under way", never as a failed install that offers a manual
// GitHub download while the helper is about to swap the bundle.
//
// Pre-fix FAIL: T2/T3/T4 — an "already staged"/"already downloading"
// refusal fell into the generic install-failure branch (warning
// alert + manual-download offer; on the forced path, a Retry prompt
// that re-downloads and is refused again).
import { ok, strictEqual } from "node:assert/strict";
import { checkForUpdates, type UpdateDeps } from "../../src/updates";
import type { ChannelManifest } from "../../src/lib/channel";

const MAC_ASSET = {
  url: "https://titer.smitpatel.net/downloads/Titer-2.0.10.zip",
  sha256: "0".repeat(64),
  size: 137190059,
};
const OPTIONAL: ChannelManifest = { version: "2.0.10", update: MAC_ASSET };
const FORCED: ChannelManifest = {
  version: "2.0.10",
  startup: { platforms: { mac: { latestVersion: "2.0.10", minVersion: "2.0.10" } } },
  update: MAC_ASSET,
};
// The exact refusal strings the shell raises (src-tauri/src/updater.rs).
const ALREADY_STAGED =
  "an update is already staged and waiting for Titer to quit; quit to install it, or cancel the quit and check again";
const ALREADY_DOWNLOADING =
  "an update is already downloading in another window; wait for it to finish";
const CALLED_OFF =
  "the update was called off while it was being staged; check for updates again to retry";

interface Harness {
  deps: UpdateDeps;
  calls: string[];
  alerts: { title: string; message: string; kind?: string }[];
  counts: Record<string, number>;
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeDeps(manifest: ChannelManifest, behaviour: Partial<UpdateDeps> = {}): Harness {
  const calls: string[] = [];
  const alerts: Harness["alerts"] = [];
  const counts: Record<string, number> = {};
  const bump = (name: string) => void (counts[name] = (counts[name] ?? 0) + 1);
  const deps: UpdateDeps = {
    isNative: true,
    isMacOs: () => true,
    appVersion: async () => "2.0.9",
    fetchChannelManifest: async () => manifest,
    lastChannelFetchError: () => null,
    latestVersion: async () => "2.0.10",
    askToUpdate: async () => (bump("askToUpdate"), calls.push("askToUpdate"), true),
    askToDownloadManually: async () => (bump("askToDownloadManually"), calls.push("askToDownloadManually"), false),
    askToRetryUpdate: async () => (bump("askToRetryUpdate"), calls.push("askToRetryUpdate"), false),
    downloadUpdate: async () => (bump("downloadUpdate"), calls.push("downloadUpdate"), "/tmp/Titer-update.zip"),
    applyUpdate: async () => (bump("applyUpdate"), calls.push("applyUpdate"), "restarting"),
    openLink: () => void bump("openLink"),
    alert: async (title, message, kind) => void alerts.push({ title, message, kind }),
    quitApp: async () => void bump("quitApp"),
    ...behaviour,
  };
  return { deps, calls, alerts, counts };
}

const results: { name: string; ok: boolean; detail: string }[] = [];
async function t(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    results.push({ name, ok: true, detail: "" });
  } catch (err) {
    results.push({ name, ok: false, detail: err instanceof Error ? err.message : String(err) });
  }
}

// (e) Double-click Update Now in one window: the two checks join one
// in-flight run — one dialog, one download, one apply, one quit.
await t("e: overlapping checks in one window join (one download/apply/quit)", async () => {
  const gate = deferred<string>();
  const h = makeDeps(OPTIONAL, {
    downloadUpdate: async () => {
      h.counts.downloadUpdate = (h.counts.downloadUpdate ?? 0) + 1;
      return gate.promise;
    },
  });
  const first = checkForUpdates(false, h.deps);
  const second = checkForUpdates(false, h.deps);
  await new Promise((r) => setTimeout(r, 20));
  gate.resolve("/tmp/Titer-update.zip");
  strictEqual(await first, true);
  strictEqual(await second, true);
  strictEqual(h.counts.askToUpdate, 1, "Update Now is asked once");
  strictEqual(h.counts.downloadUpdate, 1, "the zip downloads once");
  strictEqual(h.counts.applyUpdate, 1, "the update applies once");
  strictEqual(h.counts.quitApp, 1, "the app quits to install once");
});

// (a) Second window, optional update: its apply is refused because
// the first window's helper is already armed. That is not a failed
// install — no manual-download offer, no releases page, no quit from
// this window (the first flow owns the quit), and an info alert says
// the update is already staged.
await t("a: already-staged apply (optional) is info, not a failed install", async () => {
  const h = makeDeps(OPTIONAL, {
    applyUpdate: async () => {
      h.counts.applyUpdate = (h.counts.applyUpdate ?? 0) + 1;
      throw new Error(ALREADY_STAGED);
    },
  });
  strictEqual(await checkForUpdates(false, h.deps), true);
  strictEqual(h.counts.askToDownloadManually ?? 0, 0, "no manual-download offer for a staged update");
  strictEqual(h.counts.askToRetryUpdate ?? 0, 0, "no retry prompt");
  strictEqual(h.counts.openLink ?? 0, 0, "GitHub never opens");
  strictEqual(h.counts.quitApp ?? 0, 0, "the second window does not quit; the first flow owns the quit");
  const info = h.alerts.find((a) => /already staged/i.test(`${a.title} ${a.message}`));
  ok(info, `an info alert names the staged update (got ${JSON.stringify(h.alerts)})`);
  strictEqual(info!.kind, "info", "the staged notice is info, not a failure warning");
});

// (a) Second window, forced update: already-staged still installs on
// quit, so the forced flow quits — without a Retry loop that
// re-downloads and is refused again.
await t("a: already-staged apply (forced) quits to install, no retry loop", async () => {
  const h = makeDeps(FORCED, {
    applyUpdate: async () => {
      h.counts.applyUpdate = (h.counts.applyUpdate ?? 0) + 1;
      throw new Error(ALREADY_STAGED);
    },
  });
  strictEqual(await checkForUpdates(false, h.deps), true);
  strictEqual(h.counts.askToRetryUpdate ?? 0, 0, "no retry prompt for a staged update");
  strictEqual(h.counts.askToDownloadManually ?? 0, 0, "no manual-download offer for a staged update");
  strictEqual(h.counts.openLink ?? 0, 0, "GitHub never opens");
  strictEqual(h.counts.quitApp, 1, "a forced update quits so the staged helper installs it");
});

// (a/e) Second window while the first is still downloading: the
// shell refuses a second download. Not a failure either — and this
// window must NOT quit (forced or not): quitting now would kill the
// first window's download with the process.
await t("a: already-downloading (optional) is info, no quit, no manual offer", async () => {
  const h = makeDeps(OPTIONAL, {
    downloadUpdate: async () => {
      h.counts.downloadUpdate = (h.counts.downloadUpdate ?? 0) + 1;
      throw new Error(ALREADY_DOWNLOADING);
    },
  });
  strictEqual(await checkForUpdates(false, h.deps), true);
  strictEqual(h.counts.applyUpdate ?? 0, 0, "nothing applies");
  strictEqual(h.counts.askToDownloadManually ?? 0, 0, "no manual-download offer");
  strictEqual(h.counts.openLink ?? 0, 0, "GitHub never opens");
  strictEqual(h.counts.quitApp ?? 0, 0, "this window does not quit mid-download in the other window");
  const info = h.alerts.find((a) => /already downloading/i.test(`${a.title} ${a.message}`));
  ok(info, `an info alert names the in-progress download (got ${JSON.stringify(h.alerts)})`);
});

// (d) Seq 692 regression pin: a quit cancelled while the apply is
// staging aborts the arm. The refusal stays LOUD — a warning naming
// the call-off, with the manual download offered — never silent.
await t("d: called-off-during-staging stays a loud failure", async () => {
  const h = makeDeps(OPTIONAL, {
    applyUpdate: async () => {
      h.counts.applyUpdate = (h.counts.applyUpdate ?? 0) + 1;
      throw new Error(CALLED_OFF);
    },
  });
  strictEqual(await checkForUpdates(false, h.deps), true);
  strictEqual(h.counts.askToDownloadManually, 1, "the manual download is offered after a called-off apply");
  const loud = h.alerts.find((a) => /called off/i.test(`${a.title} ${a.message}`));
  ok(loud, `the failure alert names the call-off (got ${JSON.stringify(h.alerts)})`);
});

// (f) A download that dies (app quit mid-download, relaunch, check
// again): the next completed check downloads afresh — the previous
// failure does not wedge the flow.
await t("f: a failed download does not wedge the next check", async () => {
  let attempts = 0;
  const h = makeDeps(OPTIONAL, {
    downloadUpdate: async () => {
      attempts += 1;
      h.counts.downloadUpdate = attempts;
      if (attempts === 1) throw new Error("curl failed: connection reset");
      return "/tmp/Titer-update.zip";
    },
  });
  strictEqual(await checkForUpdates(false, h.deps), true);
  strictEqual(await checkForUpdates(false, h.deps), true);
  strictEqual(attempts, 2, "the retry downloads again");
  strictEqual(h.counts.applyUpdate, 1, "the retry applies");
  strictEqual(h.counts.quitApp, 1, "the retry quits to install");
});

let failed = 0;
for (const r of results) {
  console.log(`${r.ok ? "PASS" : "FAIL"} ${r.name}${r.ok ? "" : ` — ${r.detail}`}`);
  if (!r.ok) failed += 1;
}
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed === 0 ? 0 : 1);
