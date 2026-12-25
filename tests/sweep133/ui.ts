/// <reference types="node" />
// Sweep 133 lane pins (UI/dialogs/updates/E2E):
//  1. Fallback menu leaf throw still resolves (source — DOM-bound).
//  2. Dataset removal identity / stale confirm (source — React-bound).
//  3. Forced install throws keep the floor (deps throw).
//  4. Forced re-prompt routes through in-flight + launch-turn guards.
//  5/6/13. Mock gate exempt/slot, unlisten identity, version, reset
//     (source + headless-dialogs/headless-app spec additions).
//  7. Coverage per-entry union, order-independent (synthetic raw).
//  8. Batch coverage without ratchet; CI empty-raw guard (source).
//  9. Universal-modal IME/hover Enter (source — React-bound).
// 10. Converter one busy flag (source — React-bound).
// 11/12. Menu Escape/Tab/IME; clipboard staleness/mime (source).
// 14/15/16. Telemetry exact POST (spec), gitattributes, mac-gate.
// 17. Host-fetch duplicate/control headers (logic).
// 18. Dialog-gate twin exempt parks cross-window like Rust (logic).
// Run: node --import tsx tests/sweep133/ui.ts
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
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
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (cond: () => boolean) => {
  for (let i = 0; i < 200 && !cond(); i++) await sleep(5);
};

// ── 18. Twin exempt semantics ───────────────────────────────────────
const { SharedProcessGate } = await import("../../src/lib/dialog-gate");

await test("18: exempt span parks under another window's dialog, grants under its own", async () => {
  const gate = new SharedProcessGate(() => {});
  const slot = await gate.acquireDialog("project-2", "alert");
  let settled = false;
  const span = gate.beginRender("project-1", "nested", { exempt: true }).then(() => {
    settled = true;
  });
  await sleep(20);
  assert.equal(settled, false, "cross-window exempt must park (Rust begin_wait)");
  assert.equal(gate.snapshot().busy, 0, "parked span is not busy");
  await gate.releaseDialog("project-2", "alert", slot);
  await span;
  assert.equal(settled, true, "span registers after the other dialog releases");
  await gate.endRender("project-1", "nested");

  const own = await gate.acquireDialog("project-1", "alert");
  await gate.beginRender("project-1", "nested", { exempt: true });
  assert.equal(gate.snapshot().busy, 1, "same-window exempt registers at once");
  await gate.endRender("project-1", "nested");
  await gate.releaseDialog("project-1", "alert", own);
});

// ── 3/4. Forced update throws + re-prompt guards ────────────────────
const { checkForUpdates } = await import("../../src/updates");

const forcedManifest: ChannelManifest = {
  version: "2.6.4",
  update: {
    url: "https://titer.smitpatel.net/downloads/Titer-2.6.4.zip",
    sha256: "0".repeat(64),
    size: 137190059,
  },
  startup: {
    schema: 1,
    enabled: true,
    platforms: {
      windows: { latestVersion: "2.6.4", minVersion: "2.6.0" },
      mac: { latestVersion: "2.6.4", minVersion: "2.6.0" },
    },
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
    latestVersion: async () => "2.6.4",
    askToUpdate: async () => (events.push("ask"), false),
    askToDownloadManually: async () => (events.push("askManual"), false),
    askToRetryUpdate: async () => (events.push("askRetry"), false),
    downloadUpdate: async () => (events.push("download"), "/tmp/Titer-update.zip"),
    applyUpdate: async () => (events.push("apply"), "restarting"),
    openLink: () => void events.push("openLink"),
    alert: async () => void events.push("alert"),
    quitApp: async () => void events.push("quitApp"),
    forcedRepromptDelayMs: 1,
    ...over,
  };
  return { deps, events };
}
const windowGone = () => {
  throw new Error('window project-1 closed while "askToUpdate" was queued');
};

await test("3: forced accept with throwing quit still re-prompts", async () => {
  let asks = 0;
  let quits = 0;
  const { deps, events } = makeDeps({
    askToUpdate: async () => {
      events.push("ask");
      asks++;
      if (asks === 1) return true;
      return windowGone();
    },
    quitApp: async () => {
      events.push("quitApp");
      quits++;
      if (quits === 1) throw new Error("quit IPC failure");
    },
  });
  assert.equal(await checkForUpdates(true, deps), true, "check settles, floor not thrown away");
  await waitFor(() => asks >= 2);
  assert.equal(asks, 2, `forced dialog re-presented after the throwing quit (asks=${asks})`);
  assert.ok(events.includes("openLink"), "accept opened the releases page");
});

await test("3: forced install retry-ask throw alerts, quits, re-prompts", async () => {
  let asks = 0;
  const { deps, events } = makeDeps({
    isMacOs: () => true,
    currentPlatform: () => "macos",
    askToUpdate: async () => {
      events.push("ask");
      asks++;
      if (asks === 1) return true;
      return windowGone();
    },
    downloadUpdate: async () => {
      events.push("download");
      throw new Error("network down");
    },
    askToRetryUpdate: async () => {
      events.push("askRetry");
      throw new Error("dialog gate refused");
    },
  });
  assert.equal(await checkForUpdates(true, deps), true);
  await waitFor(() => asks >= 2);
  assert.equal(asks, 2, "floor re-presented after the install throw");
  assert.ok(events.includes("alert"), "failure said out loud");
  assert.ok(events.includes("quitApp"), "forced floor still quits");
});

await test("4: re-prompt takes the launch turn and a concurrent check joins it", async () => {
  let asks = 0;
  let turns = 0;
  const { deps, events } = makeDeps({
    launchTurn: async () => {
      turns++;
      events.push("turn");
      return () => void events.push("releaseTurn");
    },
    askToUpdate: async () => {
      events.push("ask");
      asks++;
      if (asks === 1) return false; // decline -> quit (cancelled) -> re-prompt
      if (asks === 2) {
        // A manual check during the re-prompt must join, not duplicate.
        void checkForUpdates(false, deps);
        await sleep(20);
        return windowGone();
      }
      return windowGone();
    },
  });
  assert.equal(await checkForUpdates(true, deps), true);
  await waitFor(() => asks >= 2);
  await sleep(30);
  assert.equal(asks, 2, `no duplicate forced dialog from the concurrent check (asks=${asks})`);
  assert.ok(turns >= 2, `re-prompt took its own launch turn (turns=${turns})`);
});

// ── 17. Host-fetch headers ──────────────────────────────────────────
const { validateHostFetchArgs } = await import("../../src/plugins/host-fetch");

await test("17: case-variant duplicate and control-char headers reject", () => {
  assert.throws(
    () => validateHostFetchArgs({ url: "https://example.com", headers: { "X-A": "1", "x-a": "2" } }),
    /set twice/,
  );
  assert.throws(
    () => validateHostFetchArgs({ url: "https://example.com", headers: { "X-A": "a\u0000b" } }),
    /control characters/,
  );
  assert.throws(
    () => validateHostFetchArgs({ url: "https://example.com", headers: { "X-A": "a\u001bb" } }),
    /control characters/,
  );
  const ok = validateHostFetchArgs({ url: "https://example.com", headers: { "X-A": "a\tb" } });
  assert.equal(ok.headers["X-A"], "a\tb", "tab stays legal");
});

// ── 7. Coverage union order-independence (synthetic raw) ────────────
await test("7: coverage union is per-entry and order-independent", () => {
  const source = "const a = 1;\nconst b = 2;\nconst c = 3;\n";
  const entry = (innerCount: number) => ({
    url: "http://localhost/src/a.ts",
    source,
    functions: [
      {
        ranges: [
          { startOffset: 0, endOffset: source.length, count: 1 },
          { startOffset: 13, endOffset: 25, count: innerCount },
        ],
      },
    ],
  });
  const run = (entries: unknown[]) => {
    const dir = mkdtempSync(join(tmpdir(), "titer-cov-"));
    mkdirSync(join(dir, "src"), { recursive: true });
    mkdirSync(join(dir, "coverage", "raw"), { recursive: true });
    writeFileSync(join(dir, "src", "a.ts"), source);
    writeFileSync(join(dir, "coverage", "raw", "one.json"), JSON.stringify(entries));
    return execFileSync(process.execPath, [resolve(root, "scripts/coverage-report.mjs")], {
      cwd: dir,
      encoding: "utf8",
    });
  };
  const coveredFirst = run([entry(1), entry(0)]);
  const uncoveredFirst = run([entry(0), entry(1)]);
  assert.match(coveredFirst, /line coverage 100\.00%/);
  assert.match(uncoveredFirst, /line coverage 100\.00%/, "raw order must not change coverage");
});

// ── Source pins (DOM/React-bound surfaces) ──────────────────────────
await test("1/11/12: fallback menu resolve, Escape/Tab/IME, clipboard", () => {
  const src = read("src/native.ts");
  assert.ok(src.includes("if (!submenu) resolve();"), "leaf throw still resolves via finally");
  assert.ok(src.includes("e.isComposing || e.keyCode === 229"), "IME guard in menu keys");
  assert.ok((src.match(/e\.stopPropagation\(\);/g) ?? []).length >= 4, "Escape/Tab stop propagation");
  assert.ok(src.includes("target.isConnected"), "paste rechecks target liveness");
  assert.ok(src.includes("normalizeMime"), "copy mime normalization");
  assert.ok(src.includes("first custom payload as text"), "custom-format copy is not silent");
});

await test("2: dataset removal identity + stale confirm + disabled actions", () => {
  const src = read("src/components/dataset-manager-dialog.tsx");
  assert.ok(src.includes("removalIndexForSet"), "identity relocation, not first-name-match");
  assert.ok(src.includes("capturedNodeId"), "table identity captured");
  assert.ok(src.includes("before.nodeId !== capturedNodeId"), "table switch aborts");
  assert.ok(src.includes("confirmedDependents"), "dependents recomputed, re-confirm if grew");
  assert.ok(src.includes("disabled={frozen || removing}"), "actions disabled while removing");
});

await test("5/6/13: mock fidelity", () => {
  const src = read("tests/ui/tauri-internals-mock.ts");
  assert.ok(src.includes("exempt: a.exempt === true"), "exempt passed through");
  assert.ok(src.includes("typeof a.id === \"number\" ? a.id : undefined"), "slot id passed through");
  assert.ok(src.includes("eventIds = new Map<number, { event: string; handlerId: number }>"), "unlisten identity map");
  assert.ok(src.includes('from "../../package.json" with { type: "json" }'), "mock version derives from package.json");
  assert.ok(!src.includes('return "2.6.2"'), "no stale hardcoded version");
  assert.ok(src.includes("KNOWN_PLUGIN_COMMANDS"), "exact plugin whitelist");
  assert.ok(!src.includes('command.startsWith("plugin:window|")'), "no prefix whitelist");
  assert.ok(src.includes("state.files.clear()"), "reset clears files");
  const pkg = JSON.parse(read("package.json")) as { version: string };
  assert.ok(pkg.version.length > 0);
});

await test("8: batch coverage no ratchet, CI empty-raw guard", () => {
  const runner = read("scripts/run-headless-e2e.mjs");
  assert.ok(runner.includes('wholeSuite\n    ? ["scripts/coverage-report.mjs", "--check", "--raw-dir", rawDir]'), "ratchet only whole-suite");
  const ci = read(".github/workflows/ui-smoke.yml");
  assert.ok(ci.includes("hashFiles('coverage/raw/*.json')"), "CI ratchet guarded on raw data");
  assert.ok(read("docs/headless-e2e.md").includes("no ratchet: baseline is whole-suite"));
});

await test("9/10: universal-modal Enter/hover, converter busy", () => {
  const modal = read("src/components/universal-modal.tsx");
  assert.ok(modal.includes("selectorEnterTarget"), "filter-Enter first-match helper");
  assert.ok(modal.includes("e.nativeEvent.isComposing"), "IME Enter guard");
  assert.ok(modal.includes("e.movementX !== 0"), "hover only on pointer movement");
  const conv = read("src/components/converter-dialog.tsx");
  assert.ok(conv.includes("beginBusy"), "one busy flag");
  assert.ok(conv.includes("onClose={progress || busy ? undefined : closeSelector}"), "close gated while busy");
  assert.ok(conv.includes("disabled={busy}"), "save/open legs gated");
});

await test("14/15/16: telemetry spec, gitattributes, mac-gate", () => {
  const spec = read("tests/ui/headless-telemetry.spec.ts");
  assert.ok(spec.includes("expect(result.posts).toBe(1)"), "exactly one POST");
  assert.ok(!spec.includes("toBeLessThanOrEqual(1)"), "no vacuous bound");
  assert.ok(read(".gitattributes").includes("qa/prism-11/seq701/*.log eol=lf"));
  const gate = read("scripts/mac-gate.sh");
  assert.ok(gate.includes("-$$-$RANDOM"), "unique preserved-backup suffix");
  assert.ok(gate.includes("DMG_PROOF_BACKUP_NOT_REGULAR"), "non-regular backup refused");
  assert.ok(gate.includes("LIVE_PROFILE_SNAPSHOT_SKIPPED"), "absent log tells the truth");
  assert.ok(!gate.includes('ls -td "$PROOF_BACKUP".prev-*'), "no ls|read prune");
});

console.log(`\nsweep133 ui: ${passed} passed`);
