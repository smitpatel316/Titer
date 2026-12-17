/// <reference types="node" />
// Sweep 136 lane pins (plugins):
//  M1. Offline verifier coverage: a missing updateByArch entry FAILs
//      even when a signed flat/legacy entry shadows it (all-mode and
//      --arch); a missing legacy entry FAILs all-mode unless
//      --allow-no-legacy (logic; ephemeral key, script spawned like
//      tests/plane21/f.ts).
//  L1. Verifier FAILs a paused channel (startup.enabled:false) unless
//      --allow-paused, which WARNs by name (logic).
//  L2. mac-gate Low#7 restore guard also requires the installed app
//      to have been absent before AND after the proof launch, not
//      just at restore (source — shell gate, not runnable headless).
//  L3. Panel recovery re-reads the installed record after its
//      download awaits: disable/uninstall mid-flight aborts with an
//      error, launches nothing, and does not resurrect/persist the
//      record (logic, deferred fetchBytes).
//  L4. plugin-host-view clears stale startingPanel on close/open/
//      plugin change and catches a rejected heal into a plugin-tagged
//      error message (source — React-bound).
//  L6. sbs harness verifies Xvfb liveness/socket/auth before
//      publishing DISPLAY, stops a prior display, checks
//      mkdir/manifest writes, lowercases the expected sha, and
//      refuses an empty actual sha (source — shell harness).
//  L7. Signing-ceremony doc references symbols, not line numbers,
//      and the plane21/f pin needles moved with it (source).
// Run: node --import tsx tests/sweep136/plugins.ts
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { generateKeyPairSync, sign } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MarketplaceStore, MARKETPLACE_INSTALLED_KEY } from "../../src/marketplace/store";
import { createMemoryStorage } from "../../src/marketplace/storage";
import type { PluginLoaderPort, PluginRecord as PortRecord } from "../../src/marketplace/loader-port";
import { getPluginWebview, teardownAllPluginWebviews } from "../../src/plugins/isolation";
import { clearPluginRegistry } from "../../src/plugins/registry";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");
let passed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  await fn();
  passed++;
  console.log(`ok   ${name}`);
}

// ── verifier fixtures (ephemeral key, discarded) ────────────────────
const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const EPHEMERAL_PUB_B64 = (publicKey.export({ format: "der", type: "spki" }) as Buffer)
  .subarray(-32)
  .toString("base64");
interface FixtureAsset {
  url: string;
  sha256: string;
  size: number;
  signature: string;
}
function signedAsset(label: "arm64" | "x64" | "legacy", name: string, shaChar: string, size: number): FixtureAsset {
  const asset = {
    url: `https://titer.smitpatel.net/downloads/${name}`,
    sha256: shaChar.repeat(64),
    size,
  };
  const payload = ["TiterUpdate1", "9.9.9", label, asset.url, asset.sha256, String(size)].join("\n");
  return { ...asset, signature: sign(null, Buffer.from(payload, "utf8"), privateKey).toString("base64") };
}
const ARM = signedAsset("arm64", "Titer-9.9.9-arm64.zip", "a", 111);
const X64 = signedAsset("x64", "Titer-9.9.9-x64.zip", "b", 222);
const LEGACY = signedAsset("legacy", "Titer-9.9.9.zip", "c", 333);
const tmp = mkdtempSync(join(tmpdir(), "titer-sweep136-plugins-"));
let fileSeq = 0;
function runVerifier(manifest: unknown, extra: string[] = []): { status: number; out: string } {
  const path = join(tmp, `m${fileSeq++}.json`);
  writeFileSync(path, JSON.stringify(manifest, null, 1) + "\n");
  const r = spawnSync(
    process.execPath,
    [join(root, "scripts", "verify-manifest-signature.mjs"), path, "--pubkey-b64", EPHEMERAL_PUB_B64, ...extra],
    { encoding: "utf8" },
  );
  return { status: r.status ?? -1, out: `${r.stdout ?? ""}${r.stderr ?? ""}` };
}
const fullManifest = (): Record<string, unknown> => ({
  version: "9.9.9",
  update: LEGACY,
  updateByArch: { arm64: ARM, x64: X64 },
  startup: { enabled: true },
});

// ── M1: shadowed flat entries do not mask a missing per-arch entry ──
await test("M1: missing updateByArch entry FAILs despite signed flat+legacy (all and --arch)", () => {
  assert.equal(runVerifier(fullManifest()).status, 0, "fully signed fixture passes");
  const noX64 = { version: "9.9.9", update: LEGACY, updateX64: X64, updateByArch: { arm64: ARM } };
  for (const extra of [[], ["--arch", "x64"], ["--arch", "arm64"]]) {
    const r = runVerifier(noX64, extra);
    assert.equal(r.status, 1, `shadowed x64 must fail (${extra.join(" ") || "all"}):\n${r.out}`);
    assert.ok(r.out.includes("updateByArch.x64 is missing"), `failure names the missing entry:\n${r.out}`);
  }
  const noArm = { version: "9.9.9", update: LEGACY, updateArm64: ARM, updateByArch: { x64: X64 } };
  const r = runVerifier(noArm, ["--arch", "arm64"]);
  assert.equal(r.status, 1, `shadowed arm64 must fail:\n${r.out}`);
  assert.ok(r.out.includes("updateByArch.arm64 is missing"), `failure names the missing entry:\n${r.out}`);
});

await test("M1: missing legacy entry FAILs all-mode; --allow-no-legacy waives it explicitly", () => {
  const noLegacy = { version: "9.9.9", updateByArch: { arm64: ARM, x64: X64 } };
  const strict = runVerifier(noLegacy);
  assert.equal(strict.status, 1, `legacy-missing must fail all-mode:\n${strict.out}`);
  assert.ok(strict.out.includes("legacy update entry is missing"), `failure names legacy:\n${strict.out}`);
  assert.equal(runVerifier(noLegacy, ["--allow-no-legacy"]).status, 0, "explicit waiver passes");
  assert.equal(runVerifier(noLegacy, ["--arch", "x64"]).status, 0, "legacy is required in all-mode only");
});

// ── L1: paused channel ───────────────────────────────────────────────
await test("L1: startup.enabled:false FAILs unless --allow-paused WARNs by name", () => {
  const paused = { ...fullManifest(), startup: { enabled: false, disabledMessage: "paused" } };
  const strict = runVerifier(paused);
  assert.equal(strict.status, 1, `paused channel must not PASS silently:\n${strict.out}`);
  assert.ok(strict.out.includes("startup.enabled: false"), `failure names the pause:\n${strict.out}`);
  const allowed = runVerifier(paused, ["--allow-paused"]);
  assert.equal(allowed.status, 0, `intentional pause passes with the flag:\n${allowed.out}`);
  assert.ok(allowed.out.includes("WARN") && allowed.out.includes("channel paused"), "warning names the pause");
});

// ── L2: mac-gate restore guard (source) ──────────────────────────────
await test("L2: mac-gate delete guard references SMIT_PID_BEFORE and SMIT_PID_AFTER (source)", () => {
  const sh = read("scripts/mac-gate.sh");
  const guard = sh
    .split("\n")
    .find((l) => l.includes('rm -f "$LIVE_DISCOVERY"') === false && l.includes("SMIT_PID_BEFORE") && l.includes("SMIT_PID_AFTER") && l.includes("discovery_mtime"));
  assert.ok(guard, "delete condition must consult before/after installed-app pids, not just at-restore");
  assert.ok(
    sh.indexOf(guard!) < sh.indexOf('rm -f "$LIVE_DISCOVERY"'),
    "pid guard precedes the discovery delete",
  );
});

// ── L3: recovery race (logic) ────────────────────────────────────────
const ENTRY = "window.titer = window.titer || {};\n";
function cleanup(): void {
  teardownAllPluginWebviews();
  clearPluginRegistry();
}
function portRecord(id: string): PortRecord {
  return {
    manifest: {
      id, name: id, version: "1.0.0", apiVersion: "3.0", author: "Pin",
      license: "MIT", permissions: ["read-table"], entry: "entry.js",
    },
    analyses: [],
    status: "enabled",
    installedAt: "2026-01-01T00:00:00.000Z",
    grantedPermissions: ["read-table"],
    source: { kind: "folder", name: "fx" },
  };
}
function stubPort(id: string): PluginLoaderPort {
  return {
    loadPluginFromZip: async () => ({
      package: {
        manifest: {
          id, name: id, version: "1.0.0", apiVersion: "3.0", author: "Pin",
          license: "MIT", permissions: ["read-table"], entry: "entry.js",
        },
        analyses: [], warnings: [], entrySource: ENTRY,
      },
    }),
    installPlugin: () => ({ errors: ["stub"] }),
    requestEnable: (r) => ({ ...r, status: "pending-review" as const }),
    confirmEnable: (r, granted) => ({ ...r, status: "enabled" as const, grantedPermissions: [...granted] }),
    disablePlugin: (r) => ({ ...r, status: "disabled" as const, grantedPermissions: [] }),
    rehydrateEnabledPlugin: (r) => r,
    pluginReviewLines: () => [],
  };
}
async function recoveryStore(id: string): Promise<{ store: MarketplaceStore; release: () => void }> {
  const bytes = new TextEncoder().encode("zip-bytes-pin");
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const sha = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  let resolveBytes!: (b: Uint8Array) => void;
  const store = new MarketplaceStore({
    loader: stubPort(id),
    storage: createMemoryStorage({ [MARKETPLACE_INSTALLED_KEY]: JSON.stringify([portRecord(id)]) }),
    fetchBytes: () => new Promise<Uint8Array>((res) => { resolveBytes = res; }),
    openProjectId: () => "projA",
  });
  const loaded = store.loadIndexFromText(JSON.stringify({
    formatVersion: 1,
    updatedAt: "2026-01-02T00:00:00.000Z",
    listings: [{
      id, name: id, version: "1.0.0", apiVersion: "3.0", author: "Pin", license: "MIT",
      downloadUrl: "https://example.com/panel.zip", sha256: sha,
      versions: [{
        version: "1.0.0", publishedAt: "2026-01-02T00:00:00.000Z", changelog: "x",
        downloadUrl: "https://example.com/panel.zip", sha256: sha,
      }],
    }],
  }));
  assert.ok("index" in loaded, `index loads: ${JSON.stringify(loaded)}`);
  return { store, release: () => resolveBytes(bytes) };
}

await test("L3: disable/uninstall during recovery download aborts — no launch, no resurrection", async () => {
  cleanup();
  {
    const { store, release } = await recoveryStore("example.race-disable");
    const pending = store.relaunchPanelFrame("example.race-disable");
    await new Promise((r) => setTimeout(r, 0)); // reach the deferred download
    store.disable("example.race-disable");
    release();
    const result = await pending;
    assert.ok("error" in result, `disable mid-flight must abort recovery: ${JSON.stringify(result)}`);
    assert.equal(getPluginWebview("example.race-disable"), undefined, "no session for a disabled plugin");
    const record = store.getInstalled("example.race-disable");
    assert.equal(record?.status, "disabled", "record stays disabled, not resurrected enabled");
    assert.equal(record?.entrySource, undefined, "recovered source is not persisted over the disable");
  }
  cleanup();
  {
    const { store, release } = await recoveryStore("example.race-uninstall");
    const pending = store.relaunchPanelFrame("example.race-uninstall");
    await new Promise((r) => setTimeout(r, 0));
    store.uninstall("example.race-uninstall");
    release();
    const result = await pending;
    assert.ok("error" in result, `uninstall mid-flight must abort recovery: ${JSON.stringify(result)}`);
    assert.equal(getPluginWebview("example.race-uninstall"), undefined, "no session for an uninstalled plugin");
    assert.equal(store.getInstalled("example.race-uninstall"), undefined, "record stays uninstalled");
  }
  cleanup();
});

// ── L4: host-view stale starting state + rejection (source) ─────────
await test("L4: startingPanel resets on close/open and heal rejection is caught (source)", () => {
  const src = read("src/plugins/plugin-host-view.tsx");
  const effectHead = src.slice(
    src.indexOf("healAttempted.current = null"),
    src.indexOf("healAttempted.current = pluginId"),
  );
  assert.ok(
    (effectHead.match(/setStartingPanel\(false\)/g) ?? []).length >= 2,
    "starting state is cleared both in the !open branch and before the heal early-returns",
  );
  assert.ok(src.includes(".catch((err: unknown)"), "heal promise rejection is caught, not unhandled");
  assert.ok(src.includes("setHealError({ pluginId: healPluginId,"), "heal error is tagged with its plugin");
  assert.ok(
    src.includes("healError.pluginId === pluginId"),
    "a stale heal error never renders for another plugin",
  );
  assert.ok(
    src.includes("if (getPluginWebview(pluginId) === undefined) setStartingPanel(true);"),
    "sweep135 guard: starting is set only with no live session",
  );
});

// ── L6: sbs harness (source) ─────────────────────────────────────────
await test("L6: sbs Xvfb liveness, prior-display stop, stage failure and sha case (source)", () => {
  const sh = read("qa/side-by-side-v1/harness/run-linux-side-by-side.sh");
  assert.ok(sh.includes('kill -0 "$SBS_XVFB_PID"'), "Xvfb pid liveness is checked after spawn");
  assert.ok(sh.includes("/tmp/.X11-unix/X$SBS_DISPLAY_NUM"), "display socket presence is checked");
  assert.ok(sh.includes("unset DISPLAY XAUTHORITY"), "failed display start unsets DISPLAY/XAUTHORITY (fail closed)");
  assert.ok(
    sh.indexOf('kill "$SBS_XVFB_PID"') < sh.indexOf('Xvfb ":$SBS_DISPLAY_NUM"'),
    "a prior display is stopped before starting a new one",
  );
  assert.ok(sh.includes("tr '[:upper:]' '[:lower:]'"), "expected sha256 is lowercased before comparison");
  assert.ok(sh.includes("empty sha256"), "empty actual sha256 refuses staging");
  assert.ok(sh.includes("could not create run/tmp dirs"), "mkdir failure refuses staging");
  assert.ok(sh.includes("could not write $SBS_RUN_DIR/manifest.txt"), "manifest write failure refuses staging");
  assert.ok(
    sh.indexOf('export DISPLAY="127.0.0.1:$SBS_DISPLAY_NUM"') > sh.indexOf('kill -0 "$SBS_XVFB_PID"'),
    "DISPLAY is published only after the liveness check",
  );
});

// ── L7: ceremony doc symbol refs (source) ────────────────────────────
await test("L7: ceremony doc and plane21/f pin use symbol refs, not line numbers (source)", () => {
  const doc = read("docs/signing-ceremony.md");
  assert.ok(doc.includes("`src/lib/channel.ts`: `PUBLISHER_PUBLIC_KEY_B64`"), "channel pin referenced by symbol");
  assert.ok(doc.includes("`src-tauri/src/updater.rs`: `PUBLISHER_PUBLIC_KEY_B64`"), "updater pin referenced by symbol");
  assert.ok(!/\blines? \d+/.test(doc), "doc carries no stale line-number references");
  const f = read("tests/plane21/f.ts");
  assert.ok(!f.includes("updater.rs` line"), "plane21/f no longer enshrines a stale updater.rs line ref");
  assert.ok(!f.includes("channel.ts` line"), "plane21/f no longer enshrines a stale channel.ts line ref");
});

rmSync(tmp, { recursive: true, force: true });
console.log(`\nsweep136 plugins: ${passed} passed`);
