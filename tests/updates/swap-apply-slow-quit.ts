// Lane L2 (update/swap-apply-slow-quit) standalone pin — run with
// `node --import tsx tests/updates/swap-apply-slow-quit.ts`.
//
// The past-bug shape at the frontend layer: Update Now downloads and
// stages the swap, then quits through the normal flow so unsaved work
// gets its save dialog. That quit can take minutes. Nothing on this
// layer may race the quit with a timeout, treat a slow quit as a
// failure, or quit the app when staging failed (nothing is installed
// to restart into). The shell-side half — the detached helper waiting
// unbounded for the app PID and never deleting a good staged bundle
// because the quit was slow — is pinned behaviorally in
// src-tauri/src/updater.rs (`swap_helper_survives_a_slow_quit_then_swaps`).
import { checkForUpdates, type UpdateDeps } from "../../src/updates";
import type { ChannelManifest } from "../../src/lib/channel";

let failures = 0;
function ok(cond: boolean, label: string) {
  if (cond) {
    console.log(`ok - ${label}`);
  } else {
    failures += 1;
    console.error(`FAIL - ${label}`);
  }
}

const manifest: ChannelManifest = {
  version: "2.0.41",
  update: {
    url: "https://titer.smitpatel.net/downloads/Titer-2.0.41.zip",
    sha256: "0".repeat(64),
    size: 137190059,
  },
};

interface Harness {
  deps: UpdateDeps;
  calls: string[];
  alerts: string[];
}

function makeDeps(overrides: Partial<UpdateDeps> = {}): Harness {
  const calls: string[] = [];
  const alerts: string[] = [];
  const deps: UpdateDeps = {
    isNative: true,
    isMacOs: () => true,
    appVersion: async () => "2.0.40",
    fetchChannelManifest: async () => manifest,
    lastChannelFetchError: () => null,
    latestVersion: async () => "2.0.41",
    askToUpdate: async () => (calls.push("askToUpdate"), true),
    askToDownloadManually: async () => (calls.push("askToDownloadManually"), false),
    askToRetryUpdate: async () => false,
    downloadUpdate: async () => (calls.push("downloadUpdate"), "/tmp/Titer-update.zip"),
    applyUpdate: async () => (calls.push("applyUpdate"), "restarting"),
    openLink: () => void calls.push("openLink"),
    alert: async (title) => void alerts.push(title),
    quitApp: async () => void calls.push("quitApp"),
    ...overrides,
  };
  return { deps, calls, alerts };
}

async function slowQuitSurvives() {
  let releaseQuit: () => void = () => {};
  const quitGate = new Promise<void>((resolve) => {
    releaseQuit = resolve;
  });
  const callsOrder: string[] = [];
  const h = makeDeps({
    applyUpdate: async () => (callsOrder.push("apply"), "restarting"),
    quitApp: async () => {
      callsOrder.push("quit:start");
      await quitGate;
      callsOrder.push("quit:done");
    },
  });
  let settled = false;
  const run = checkForUpdates(false, h.deps).then((v) => {
    settled = true;
    return v;
  });
  // The save dialog is still open 600 ms later — far past any fixed
  // cap a timeout race might use at this layer. The flow must still be
  // parked in quitApp: no failure alert, no manual-download offer.
  await new Promise((r) => setTimeout(r, 600));
  ok(!settled, "slow quit: install flow still waits while the save dialog is open");
  ok(callsOrder.includes("apply"), "slow quit: swap was staged before the quit");
  ok(!h.alerts.includes("Couldn't Install the Update"), "slow quit: no failure alert while quit is pending");
  ok(!h.calls.includes("askToDownloadManually"), "slow quit: manual download not offered while quit is pending");
  releaseQuit();
  const reached = await run;
  ok(reached === true, "slow quit: check reaches a decision once the quit lands");
  ok(
    callsOrder.join(",") === "apply,quit:start,quit:done",
    `slow quit: staged first, then quit completed (got ${callsOrder.join(",")})`,
  );
  ok(h.alerts.includes("Update Downloaded"), "slow quit: user was told the update is ready to install");
}

async function applyFailureNeverQuits() {
  const h = makeDeps({
    applyUpdate: async () => {
      throw new Error("update is stamped 2.0.40, not 2.0.41");
    },
  });
  const reached = await checkForUpdates(false, h.deps);
  ok(reached === true, "apply failure: check settles with a decision");
  ok(h.alerts.includes("Couldn't Install the Update"), "apply failure: failure is loud, not silent");
  ok(!h.calls.includes("quitApp"), "apply failure: app does not quit into a half-installed state");
  ok(h.calls.includes("askToDownloadManually"), "apply failure: manual download offered as the recovery path");
  ok(!h.calls.includes("openLink"), "apply failure: GitHub does not open unasked");
}

async function downloadFailureNeverAppliesOrQuits() {
  const h = makeDeps({
    downloadUpdate: async () => {
      throw new Error("curl failed: disk full");
    },
  });
  const reached = await checkForUpdates(false, h.deps);
  ok(reached === true, "download failure: check settles with a decision");
  ok(h.alerts.includes("Couldn't Install the Update"), "download failure: failure is loud, not silent");
  ok(!h.calls.includes("applyUpdate"), "download failure: nothing unstaged is applied");
  ok(!h.calls.includes("quitApp"), "download failure: app does not quit");
}

async function nonMacNeverSwaps() {
  const h = makeDeps({ isMacOs: () => false });
  const reached = await checkForUpdates(false, h.deps);
  ok(reached === true, "non-mac: check settles with a decision");
  ok(!h.calls.includes("downloadUpdate"), "non-mac: the macOS asset is never downloaded (no locked-file swap path)");
  ok(!h.calls.includes("applyUpdate"), "non-mac: nothing is applied in place");
  ok(h.calls.includes("openLink"), "non-mac: releases page opens for the manual download");
}

await slowQuitSurvives();
await applyFailureNeverQuits();
await downloadFailureNeverAppliesOrQuits();
await nonMacNeverSwaps();

if (failures > 0) {
  console.error(`${failures} L2 swap/apply pin(s) failed`);
  process.exit(1);
}
console.log("L2 swap/apply pins passed");
