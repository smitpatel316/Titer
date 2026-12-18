/// <reference types="node" />
// Sweep-135 updater/Rust-lane pins: rollback-staging wording (the
// forced frontend must never quit before the rollback helper
// spawns), both-flat/unknown-arch signature gate, release-verify
// canonical signature + updateByArch completeness/arch naming,
// Windows console duplicate-failed restore, chat-tools lock
// copy-restore mtime, directory probation marker. Behaviour lives
// in Rust unit tests / the fakes below; source pins keep the guards
// from being refactored away silently.
// Standalone: node --import tsx tests/sweep135/updater-rust.ts
import { deepStrictEqual, ok } from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { ChannelManifest } from "../../src/lib/channel";
import { verifyChannelManifest } from "../../src/lib/release-verify";
import { checkForUpdates, type UpdateDeps } from "../../src/updates";

const store = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  },
});
console.error = () => {};

let passed = 0;
async function pin(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
}
const read = (rel: string): string => readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");
const updater = read("src-tauri/src/updater.rs");
const cli = read("src-tauri/src/cli.rs");
const aiChatTools = read("src-tauri/src/ai_chat_tools.rs");
const updates = read("src/updates.ts");
const releaseVerify = read("src/lib/release-verify.ts");

const asset = (name: string, signature?: string) => ({
  url: `https://titer.smitpatel.net/downloads/${name}`,
  sha256: "0".repeat(64),
  size: 147674078,
  ...(signature === undefined ? {} : { signature }),
});

await pin("rollback claim still staging is worded staging, never under way", () => {
  ok(updater.includes("rollback is already staging"), "shell staging wording");
  ok(updater.includes("armed_claim_refusal(false, true)"), "cargo pin covers (false, true)");
  const stagingAt = updates.indexOf('detail.includes("rollback is already staging")');
  const genericStagingAt = updates.indexOf('detail.includes("already staging")');
  const underWayAt = updates.indexOf('detail.includes("rollback is already under way")');
  ok(stagingAt >= 0 && stagingAt < genericStagingAt, "rollback staging matched before generic staging");
  ok(stagingAt < underWayAt, "rollback staging matched before under way");
  ok(updates.includes("Rollback Already Staging"));
});

await pin("forced install refused by a staging rollback alerts and never quits", async () => {
  const calls: string[] = [];
  const manifest = {
    version: "2.7.1",
    startup: { enabled: true, platforms: { mac: { latestVersion: "2.7.1", minVersion: "2.7.1" } } },
    updateArm64: asset("Titer-2.7.1.zip"),
    updateX64: asset("Titer-2.7.1-x64.zip"),
  } as unknown as ChannelManifest;
  const deps = {
    isNative: true,
    isMacOs: () => true,
    currentPlatform: () => "macos" as const,
    appVersion: async () => "2.7.0",
    fetchChannelManifest: async () => manifest,
    lastChannelFetchError: () => null,
    latestVersion: async () => "2.7.1",
    hostArch: async () => "arm64" as const,
    verifyAssetSignature: async () => "ok" as const,
    askToUpdate: async () => true,
    askToDownloadManually: async () => false,
    askToRetryUpdate: async () => false,
    downloadUpdate: async () => "/tmp/Titer-update.zip",
    applyUpdate: async () => {
      throw new Error(
        "a rollback is already staging in another window and its helper has not started yet; keep Titer open until staging finishes, then restart into the rolled-back version",
      );
    },
    openLink: () => calls.push("openLink"),
    alert: async (title: string) => void calls.push(`alert:${title}`),
    quitApp: async () => void calls.push("quit"),
    forcedRepromptDelayMs: 60000,
  } as unknown as UpdateDeps;
  deepStrictEqual(await checkForUpdates(true, deps), true, "check decided");
  deepStrictEqual(calls, ["alert:Rollback Already Staging"], "alert only — no quit, no re-prompt");
});

await pin("both-flat manifest with unknown arch verifies both flat assets", async () => {
  ok(updates.includes("selectionsToVerify"), "both-flat selection helper");
  ok(!updates.includes("deps.isMacOs() && selection"), "selection-only gate removed");
  for (const forced of [false, true]) {
    const calls: string[] = [];
    const manifest = {
      version: "2.7.1",
      startup: {
        enabled: true,
        platforms: { mac: { latestVersion: "2.7.1", minVersion: forced ? "2.7.1" : "2.7.0" } },
      },
      // No legacy `update`, no hostArch below: the page arch is
      // unknown, selection is null, yet both flat fields make the
      // offer installable — and the x64 asset's signature refuses.
      updateArm64: asset("Titer-2.7.1.zip"),
      updateX64: asset("Titer-2.7.1-x64.zip"),
    } as unknown as ChannelManifest;
    const deps = {
      isNative: true,
      isMacOs: () => true,
      currentPlatform: () => "macos" as const,
      appVersion: async () => "2.7.0",
      fetchChannelManifest: async () => manifest,
      lastChannelFetchError: () => null,
      latestVersion: async () => "2.7.1",
      verifyAssetSignature: async (_m: ChannelManifest, selection: { archLabel: string }) =>
        selection.archLabel === "x64" ? ("bad" as const) : ("ok" as const),
      askToUpdate: async () => {
        calls.push("ask");
        return true;
      },
      askToDownloadManually: async () => false,
      askToRetryUpdate: async () => false,
      downloadUpdate: async () => {
        calls.push("download");
        return "/tmp/Titer-update.zip";
      },
      applyUpdate: async () => "staged",
      openLink: () => calls.push("openLink"),
      alert: async (title: string) => void calls.push(`alert:${title}`),
      quitApp: async () => void calls.push("quit"),
      forcedRepromptDelayMs: 60000,
    } as unknown as UpdateDeps;
    deepStrictEqual(await checkForUpdates(true, deps), true, "check decided");
    deepStrictEqual(
      calls,
      forced ? ["alert:Update Not Verified", "quit"] : ["alert:Update Not Verified"],
      `forced=${forced}: loud verdict, no installable offer, no download`,
    );
  }
});

const verifyBase = (extra: Record<string, unknown>): ChannelManifest =>
  ({
    version: "2.7.1",
    build: 79,
    update: asset("Titer-2.7.1.zip"),
    full: asset("Titer-2.7.1-aarch64.dmg"),
    ...extra,
  }) as unknown as ChannelManifest;

await pin("release-verify signature shape requires canonical base64", () => {
  ok(releaseVerify.includes("[AQgw]"), "canonical 86th-char class");
  const nonCanonical = verifyBase({ update: asset("Titer-2.7.1.zip", `${"A".repeat(85)}B==`) });
  ok(
    verifyChannelManifest(nonCanonical, { version: "2.7.1" }).some((i) =>
      i.includes("signature is malformed"),
    ),
    "86th char B is reported",
  );
  for (const last of ["A", "Q", "g", "w"]) {
    const canonical = verifyBase({ update: asset("Titer-2.7.1.zip", `${"A".repeat(85)}${last}==`) });
    deepStrictEqual(
      verifyChannelManifest(canonical, { version: "2.7.1" }),
      [],
      `86th char ${last} passes`,
    );
  }
});

await pin("release-verify updateByArch requires both entries naming their arch", () => {
  ok(releaseVerify.includes("namesArchToken"), "arch-token naming check");
  const missingX64 = verifyBase({ updateByArch: { arm64: asset("Titer-2.7.1.zip") } });
  ok(
    verifyChannelManifest(missingX64, { version: "2.7.1" }).some((i) =>
      i.includes("updateByArch.x64"),
    ),
    "missing x64 entry is reported",
  );
  deepStrictEqual(
    verifyChannelManifest(missingX64, { version: "2.7.1", intelMacVersion: "2.7.0" }),
    [],
    "missing x64 excused only when Intel lags the cut",
  );
  const swapped = verifyBase({
    updateByArch: {
      arm64: asset("Titer-2.7.1-x64.zip"),
      x64: asset("Titer-2.7.1.zip"),
    },
  });
  const swappedIssues = verifyChannelManifest(swapped, { version: "2.7.1" });
  ok(
    swappedIssues.some((i) => i.includes("updateByArch.arm64") && i.includes("x64")),
    "arm64 entry naming the x64 asset is reported",
  );
  ok(
    swappedIssues.some((i) => i.includes("updateByArch.x64")),
    "x64 entry not naming an x64 asset is reported",
  );
  const correct = verifyBase({
    updateByArch: {
      arm64: asset("Titer-2.7.1.zip"),
      x64: asset("Titer-2.7.1-x64.zip"),
    },
  });
  deepStrictEqual(verifyChannelManifest(correct, { version: "2.7.1" }), [], "correct block passes");
});

await pin("windows console: duplicate-failed stream restores the original handle", () => {
  ok(cli.includes("StreamRepair::RestoreOriginal"), "restore-original decision");
  ok(cli.includes("stream_repair(false, true, true)"), "cargo matrix covers duplicate failure");
  ok(cli.includes("original[index].expect"), "restore loop uses the original handle");
  ok(cli.includes("inherited_valid[index]"), "restore loop consults inherited validity");
});

await pin("chat-tools lock copy restore preserves the claim mtime", () => {
  ok(aiChatTools.includes("restore_chat_tools_lock_claim_by_copy"), "copy fallback split out");
  ok(aiChatTools.includes("restored.set_modified(modified)"), "mtime restored on the copy");
  ok(
    aiChatTools.includes("chat_tools_lock_claim_copy_restore_preserves_mtime"),
    "cargo pin exists",
  );
});

await pin("directory probation marker reaches the loud removal, backup kept", () => {
  ok(updater.includes("symlink_metadata(&pending)"), "existence, not is_file, gates the no-op");
  ok(
    updater.includes("mark_clean_launch_directory_marker_is_loud_and_keeps_backup"),
    "cargo pin exists",
  );
});

console.log(`sweep135 updater-rust: ${passed} pins passed`);
