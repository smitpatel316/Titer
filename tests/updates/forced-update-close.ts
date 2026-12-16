/// <reference types="node" />
// P0 pins (Dec 16 2026, XPS evidence): the forced-update dialog could be
// dismissed with the window X / WM_CLOSE and Titer kept running. The
// dialog has a single [Update Now] / [Download from GitHub] button, but
// closing it resolves askToUpdate false, and checkAgainstManifest just
// returned — no quit, on every platform (Windows is the biggest base,
// and its forced path is manual-download-only, so the bypass was total).
//
// Fix pinned here:
// 1. Forced + declined/closed => quitApp (the same end state as the
//    accept path off macOS — open releases, then quit — and as the
//    Mac install-failure Retry/Quit path). Optional + Later stays.
// 2. Daily throttle: when the manifest floor (minVersion) is above the
//    running version, the forced check runs immediately on launch,
//    even inside the 24 h window and even when the same version was
//    already offered today (the X-close-then-relaunch loop) or nothing
//    was ever recorded as offered. A merely-optional same version
//    stays throttled (no nagging); a paused channel (enabled:false)
//    does not bypass — disabled still wins over the floor.
// 3. Auto-check opt-out: the launch check still makes no network
//    request when Off (the Preferences promise), but a manual
//    Check for Updates… enforces the floor — forced + closed quits.
// 4. Windows console window on launch: src-tauri/src/main.rs carries
//    the windows_subsystem attribute (release builds are GUI subsystem;
//    debug keeps the console for dev). Pre-fix it was absent, so every
//    Windows launch opened a console window beside Titer.
// 5. Forced copy says closing quits, and the non-installable forced
//    text names the floor (pre-fix it was only the manual-download
//    instructions; the Applications-folder wording was already
//    macOS-gated by lane L5/L8 — pinned in platform-install-paths.ts).
//
// Run: node --import tsx tests/updates/forced-update-close.ts
import { ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkForUpdates, checkForUpdatesDaily, type UpdateDeps } from "../../src/updates";
import type { ChannelManifest } from "../../src/lib/channel";

const read = (rel: string) => readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");

let passed = 0;
const t = async (name: string, fn: () => Promise<void> | void) => {
  await fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
};

interface Harness {
  deps: UpdateDeps;
  events: string[];
  asks: { version: string; forced: boolean; installable: boolean }[];
}

const forcedManifest = (platform: "windows" | "linux" | "mac"): ChannelManifest => ({
  version: "2.6.2",
  update: {
    url: "https://titer.smitpatel.net/downloads/Titer-2.6.2.zip",
    sha256: "0".repeat(64),
    size: 137190059,
  },
  startup: {
    schema: 1,
    enabled: true,
    platforms: { [platform]: { latestVersion: "2.6.2", minVersion: "2.6.0" } },
  },
});

function makeDeps(over: Partial<UpdateDeps> = {}): Harness {
  const events: string[] = [];
  const asks: Harness["asks"] = [];
  const deps: UpdateDeps = {
    isNative: true,
    isMacOs: () => false,
    currentPlatform: () => "windows",
    appVersion: async () => "2.0.23",
    fetchChannelManifest: async () => forcedManifest("windows"),
    lastChannelFetchError: () => null,
    latestVersion: async () => "2.6.2",
    // The X-close: the dialog resolves with no button chosen.
    askToUpdate: async (version, forced, installable) => (asks.push({ version, forced, installable }), events.push("askToUpdate"), false),
    askToDownloadManually: async () => (events.push("askToDownloadManually"), false),
    askToRetryUpdate: async () => (events.push("askToRetryUpdate"), false),
    downloadUpdate: async () => (events.push("downloadUpdate"), "/tmp/Titer-update.zip"),
    applyUpdate: async () => (events.push("applyUpdate"), "restarting"),
    openLink: () => void events.push("openLink"),
    alert: async () => void events.push("alert"),
    quitApp: async () => void events.push("quitApp"),
    ...over,
  };
  return { deps, events, asks };
}

// 1a. Windows (biggest base): forced dialog X-closed => quit, nothing else.
await t("windows forced + dialog closed quits (the Dec 16 XPS bypass)", async () => {
  const h = makeDeps();
  strictEqual(await checkForUpdates(true, h.deps), true);
  strictEqual(h.asks[0]?.forced, true, "the offer was forced");
  strictEqual(h.asks[0]?.installable, false, "windows has no in-place install");
  ok(h.events.includes("quitApp"), `forced + closed must quit, events: ${h.events.join(",")}`);
  ok(!h.events.includes("downloadUpdate"), "closing downloads nothing");
  ok(!h.events.includes("openLink"), "closing does not open the releases page");
});

// 1b. Linux forced + closed => quit.
await t("linux forced + dialog closed quits", async () => {
  const h = makeDeps({
    currentPlatform: () => "linux",
    fetchChannelManifest: async () => forcedManifest("linux"),
  });
  strictEqual(await checkForUpdates(true, h.deps), true);
  ok(h.events.includes("quitApp"), `forced + closed must quit, events: ${h.events.join(",")}`);
});

// 1c. macOS forced (installable) + closed => quit, no download staged.
await t("macos forced + dialog closed quits without downloading", async () => {
  const h = makeDeps({
    isMacOs: () => true,
    currentPlatform: () => "macos",
    fetchChannelManifest: async () => forcedManifest("mac"),
  });
  strictEqual(await checkForUpdates(true, h.deps), true);
  strictEqual(h.asks[0]?.installable, true, "mac offer is installable");
  ok(h.events.includes("quitApp"), `forced + closed must quit, events: ${h.events.join(",")}`);
  ok(!h.events.includes("downloadUpdate"), "closing downloads nothing");
});

// 1d. Manual check, forced + closed => quit (also the opt-out floor, §3).
await t("manual check forced + dialog closed quits", async () => {
  const h = makeDeps();
  strictEqual(await checkForUpdates(false, h.deps), true);
  ok(h.events.includes("quitApp"), "a manual forced check enforces the floor");
});

// 1e. Characterization: optional + Later keeps running (green pre/post).
await t("optional + Later keeps Titer running", async () => {
  const optional: ChannelManifest = {
    version: "2.6.2",
    startup: { enabled: true, platforms: { windows: { latestVersion: "2.6.2", minVersion: "0.0.0" } } },
  };
  const h = makeDeps({ fetchChannelManifest: async () => optional });
  strictEqual(await checkForUpdates(true, h.deps), true);
  strictEqual(h.asks[0]?.forced, false);
  ok(!h.events.includes("quitApp"), "declining an optional update never quits");
});

// 1f. Characterization: forced + accepted on Windows opens releases, quits.
await t("windows forced + accepted opens releases then quits", async () => {
  const h = makeDeps({ askToUpdate: async () => (h.events.push("askToUpdate"), true) });
  strictEqual(await checkForUpdates(true, h.deps), true);
  ok(h.events.indexOf("openLink") >= 0 && h.events.indexOf("openLink") < h.events.indexOf("quitApp"), "releases page first, then quit");
});

// 2/3. Daily throttle + opt-out, against a stubbed localStorage.
const stored: Record<string, string> = {};
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => stored[k] ?? null,
    setItem: (k: string, v: string) => void (stored[k] = v),
    removeItem: (k: string) => void delete stored[k],
  },
});
try {
  const daily = async (manifest: ChannelManifest, current = "2.0.23") => {
    let ran = false;
    let fetched = false;
    await checkForUpdatesDaily(
      () => ((ran = true), Promise.resolve(true)),
      async () => ((fetched = true), manifest),
      async () => current,
    );
    return { ran, fetched };
  };

  // 2a. Checked today, same version already offered (X-closed this
  // morning), floor above current: relaunch must re-run the check now,
  // not ~24 h later. (The probe judges this platform's block; in the
  // Node test env currentPlatform() is linux, so the floor is linux's.)
  await t("daily throttle: forced floor bypasses the 24h window for the same offered version", async () => {
    stored["titer.updatesCheckedAt"] = String(Date.now());
    stored["titer.updatesOfferedVersion"] = JSON.stringify("2.6.2");
    delete stored["titer.auto-update-check"];
    const { ran } = await daily(forcedManifest("linux"));
    strictEqual(ran, true, "minVersion > current runs the forced check immediately");
  });

  // 2b. Checked today, nothing ever recorded as offered, floor above
  // current: still bypasses (pre-fix: no offered version => throttled).
  await t("daily throttle: forced floor bypasses even with no offered version recorded", async () => {
    stored["titer.updatesCheckedAt"] = String(Date.now());
    delete stored["titer.updatesOfferedVersion"];
    const { ran } = await daily(forcedManifest("linux"));
    strictEqual(ran, true, "the floor does not wait for an offered-version record");
  });

  // 2c. Characterization: same version, merely optional => throttled.
  await t("daily throttle: optional same version stays throttled (no nagging)", async () => {
    stored["titer.updatesCheckedAt"] = String(Date.now());
    stored["titer.updatesOfferedVersion"] = JSON.stringify("2.6.2");
    const optional: ChannelManifest = {
      version: "2.6.2",
      startup: { enabled: true, platforms: { linux: { latestVersion: "2.6.2", minVersion: "0.0.0" } } },
    };
    const { ran } = await daily(optional);
    strictEqual(ran, false, "an optional offer already shown today does not re-prompt");
  });

  // 2d. Paused channel: disabled wins over the floor, no bypass.
  await t("daily throttle: a paused channel does not bypass on the floor", async () => {
    stored["titer.updatesCheckedAt"] = String(Date.now());
    stored["titer.updatesOfferedVersion"] = JSON.stringify("2.6.2");
    const paused: ChannelManifest = {
      version: "2.6.2",
      startup: {
        enabled: false,
        disabledMessage: "Updates are paused.",
        platforms: { linux: { latestVersion: "2.6.2", minVersion: "2.6.0" } },
      },
    };
    const { ran } = await daily(paused);
    strictEqual(ran, false, "enabled:false pauses even forced floors");
  });

  // 3a. Opt-out: launch check fetches nothing and runs nothing — the
  // Preferences "no network request" promise is kept even under a floor.
  await t("opt-out: launch check makes no fetch and runs no check", async () => {
    stored["titer.auto-update-check"] = "0";
    delete stored["titer.updatesCheckedAt"];
    const { ran, fetched } = await daily(forcedManifest("linux"));
    strictEqual(fetched, false, "Off means no automatic network request");
    strictEqual(ran, false, "Off means no automatic check");
    delete stored["titer.auto-update-check"];
  });
} finally {
  delete (globalThis as { localStorage?: unknown }).localStorage;
}

// 4. Windows GUI subsystem: no console window beside a release build.
await t("windows release build is GUI subsystem (no console window)", () => {
  const main = read("src-tauri/src/main.rs");
  ok(
    main.includes('#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]'),
    "main.rs carries the windows_subsystem attribute",
  );
  // Inner attribute: it must precede every item, so it sits in the
  // leading comment/attribute block, before the first `mod`.
  ok(main.indexOf("windows_subsystem") < main.indexOf("\nmod "), "the attribute is crate-level, before the first module");
});

// 5. Forced copy: closing quits, on installable and manual paths alike.
await t("forced dialog copy says this version cannot run and closing quits", () => {
  const native = read("src/native.ts");
  ok(native.includes("This version can no longer run"), "the floor is named");
  ok(native.includes("Closing this dialog will quit Titer"), "the X-close consequence is stated before it happens");
});

console.log(`forced-update-close: ${passed} checks passed`);
